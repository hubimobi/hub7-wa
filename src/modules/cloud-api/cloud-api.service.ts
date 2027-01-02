import { HttpException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createLogger } from '../../common/services/logger.service';
import type { CloudApiConfig } from './cloud-api.config';
import {
  createClient,
  loadLibrary,
  type CloudApiClient,
  type CloudApiLibrary,
  type FetchLike,
} from './cloud-api.client';

export const CLOUD_API_CONFIG = Symbol('CLOUD_API_CONFIG');
export const CLOUD_API_FETCH = Symbol('CLOUD_API_FETCH');
export const CLOUD_API_LIBRARY = Symbol('CLOUD_API_LIBRARY');

export type CloudInboundEvent =
  | {
      kind: 'message';
      receivedAt: string;
      phoneNumberId: string;
      from: string | undefined;
      name: string | undefined;
      messageId: string;
      type: string;
      text?: string;
      raw: unknown;
    }
  | {
      kind: 'status';
      receivedAt: string;
      phoneNumberId: string;
      to: string | undefined;
      messageId: string;
      status: string;
      error?: { code?: number; title?: string };
      raw: unknown;
    };

export interface CloudSendResult {
  messageId: string | undefined;
  to: string;
}

/**
 * Official WhatsApp Cloud API (Meta) connector: send text and approved templates, list templates,
 * and receive messages/statuses through the signed webhook.
 */
@Injectable()
export class CloudApiService {
  private readonly logger = createLogger('CloudApiService');
  private readonly client: CloudApiClient;
  private readonly inbox: CloudInboundEvent[] = [];

  constructor(
    @Inject(CLOUD_API_CONFIG) private readonly config: CloudApiConfig,
    @Inject(CLOUD_API_FETCH) private readonly fetchImpl: FetchLike,
    @Inject(CLOUD_API_LIBRARY) private readonly lib: CloudApiLibrary,
  ) {
    this.client = createClient(config, fetchImpl, lib);
    this.client.on.message = args => {
      const msg = args.message as { id: string; type: string; text?: { body?: string } };
      this.record({
        kind: 'message',
        receivedAt: new Date().toISOString(),
        phoneNumberId: args.phoneID,
        from: args.from,
        name: args.name,
        messageId: msg.id,
        type: msg.type,
        text: msg.text?.body,
        raw: args.raw,
      });
    };
    this.client.on.status = args => {
      const err = args.error as { code?: number; title?: string } | undefined;
      this.record({
        kind: 'status',
        receivedAt: new Date().toISOString(),
        phoneNumberId: args.phoneID,
        to: args.phone,
        messageId: args.id,
        status: args.status,
        error: err ? { code: err.code, title: err.title } : undefined,
        raw: args.raw,
      });
    };
  }

  status() {
    return {
      enabled: true,
      phoneNumberId: this.config.phoneNumberId,
      wabaId: this.config.wabaId ?? null,
      graphVersion: this.config.graphVersion,
      forwarding: Boolean(this.config.forwardUrl),
      inboxCount: this.inbox.length,
    };
  }

  async sendText(to: string, body: string, previewUrl = false): Promise<CloudSendResult> {
    const { Text } = this.lib.messages;
    return this.send(to, new Text(body, previewUrl));
  }

  async sendTemplate(to: string, name: string, language: string, bodyParams: string[] = []): Promise<CloudSendResult> {
    const { Template, BodyComponent, BodyParameter } = this.lib.messages;
    const components = bodyParams.length
      ? [new BodyComponent(...(bodyParams.map(p => new BodyParameter(p)) as [InstanceType<typeof BodyParameter>]))]
      : [];
    return this.send(to, new Template(name, language, ...components));
  }

  /** Approved (and pending) templates of the WABA, straight from Graph. */
  async listTemplates(): Promise<Array<{ name: string; language: string; status: string; category: string }>> {
    if (!this.config.wabaId) {
      throw new ServiceUnavailableException('CLOUD_API_WABA_ID is not set, so templates cannot be listed');
    }
    const url =
      `https://graph.facebook.com/${this.config.graphVersion}/${encodeURIComponent(this.config.wabaId)}` +
      '/message_templates?fields=name,language,status,category&limit=100';
    const res = await this.fetchImpl(url, { headers: { Authorization: `Bearer ${this.config.token}` } });
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ name: string; language: string; status: string; category: string }>;
      error?: { message?: string; code?: number };
    };
    if (!res.ok || json.error) {
      throw new HttpException(
        { message: 'Meta refused the template list', meta: json.error ?? null },
        res.status >= 400 ? res.status : 502,
      );
    }
    return (json.data ?? []).map(t => ({ name: t.name, language: t.language, status: t.status, category: t.category }));
  }

  recentInbox(limit = 50): CloudInboundEvent[] {
    return this.inbox.slice(-Math.max(1, Math.min(limit, this.inbox.length || 1))).reverse();
  }

  /** GET webhook verification. Returns the challenge or throws the library's 4xx/5xx. */
  verifyWebhook(query: Record<string, unknown>): string {
    try {
      return String(this.client.get(query as never));
    } catch (e) {
      throw this.toHttp(e);
    }
  }

  /** POST webhook. The signature is checked against the exact raw bytes before anything is parsed. */
  async receiveWebhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<void> {
    const raw = rawBody?.toString('utf8') ?? '';
    let data: unknown;
    try {
      data = JSON.parse(raw || '{}');
    } catch {
      throw new HttpException('Body is not JSON', 400);
    }
    try {
      await this.client.post(data as never, raw, signature ?? '');
    } catch (e) {
      const status = (e as { httpStatus?: number }).httpStatus;
      // Fields the library does not handle yet (e.g. account updates) are acknowledged, never retried.
      if (status === 200) return;
      throw this.toHttp(e);
    }
  }

  private async send(to: string, message: unknown): Promise<CloudSendResult> {
    const res = (await this.client.sendMessage(
      this.config.phoneNumberId,
      { phone: to } as never,
      message as never,
    )) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string; code?: number; error_subcode?: number };
    };
    if (res?.error) {
      throw new HttpException({ message: 'Meta refused the message', meta: res.error }, 502);
    }
    return { messageId: res?.messages?.[0]?.id, to };
  }

  private record(event: CloudInboundEvent): void {
    this.inbox.push(event);
    if (this.inbox.length > this.config.inboxSize) this.inbox.splice(0, this.inbox.length - this.config.inboxSize);
    if (this.config.forwardUrl) void this.forward(event);
  }

  private async forward(event: CloudInboundEvent): Promise<void> {
    try {
      const res = await this.fetchImpl(this.config.forwardUrl!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'whatsapp-cloud-api', ...event }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) this.logger.warn(`Forward of ${event.kind} ${event.messageId} got HTTP ${res.status}`);
    } catch (e) {
      this.logger.warn(`Forward of ${event.kind} ${event.messageId} failed: ${(e as Error).message}`);
    }
  }

  private toHttp(e: unknown): HttpException {
    const status = (e as { httpStatus?: number }).httpStatus;
    const message = (e as Error).message ?? 'Cloud API error';
    return new HttpException(message, typeof status === 'number' && status >= 400 ? status : 500);
  }
}

export function cloudApiProviders(config: CloudApiConfig) {
  return [
    { provide: CLOUD_API_CONFIG, useValue: config },
    { provide: CLOUD_API_FETCH, useValue: fetch },
    { provide: CLOUD_API_LIBRARY, useFactory: loadLibrary },
    CloudApiService,
  ];
}
