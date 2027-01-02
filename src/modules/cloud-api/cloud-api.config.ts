/**
 * Configuration for the official WhatsApp Cloud API connector (Meta).
 *
 * The connector is OFF unless CLOUD_API_ENABLED=true (see app.module.ts). Every value comes from the
 * environment so no credential ever lands in the repository. One deployment serves one client's
 * official number: the app, the system-user token and the number all live in THAT client's own
 * business portfolio, so no Tech Provider review is needed.
 */
export interface CloudApiConfig {
  /** Permanent system-user token from the client's portfolio. */
  token: string;
  /** Phone number ID (not the phone number) shown in WhatsApp Manager / the app's API setup page. */
  phoneNumberId: string;
  /** WhatsApp Business Account ID, used to list the approved message templates. */
  wabaId?: string;
  /** App secret (App settings > Basic). Required: inbound webhooks are refused without a valid signature. */
  appSecret: string;
  /** Any string; typed again in the Meta app's webhook setup. */
  webhookVerifyToken: string;
  /** Graph API version, pinned so a Meta default change never alters behaviour silently. */
  graphVersion: `v${number}.${number}`;
  /** Optional URL that receives every inbound message/status as JSON (n8n, Chatwoot bridge…). */
  forwardUrl?: string;
  /** How many inbound events are kept in memory for GET /cloud-api/inbox. */
  inboxSize: number;
}

export const DEFAULT_GRAPH_VERSION = 'v23.0';

const REQUIRED = [
  'CLOUD_API_TOKEN',
  'CLOUD_API_PHONE_NUMBER_ID',
  'CLOUD_API_APP_SECRET',
  'CLOUD_API_WEBHOOK_VERIFY_TOKEN',
] as const;

export function isCloudApiEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CLOUD_API_ENABLED === 'true';
}

/** Reads and validates the connector's environment. Throws a message naming every missing variable. */
export function loadCloudApiConfig(env: NodeJS.ProcessEnv = process.env): CloudApiConfig {
  const missing = REQUIRED.filter(name => !env[name]?.trim());
  if (missing.length) {
    throw new Error(`Cloud API connector enabled but missing: ${missing.join(', ')}`);
  }
  const graphVersion = (env.CLOUD_API_GRAPH_VERSION?.trim() || DEFAULT_GRAPH_VERSION) as CloudApiConfig['graphVersion'];
  if (!/^v\d+\.\d+$/.test(graphVersion)) {
    throw new Error(`CLOUD_API_GRAPH_VERSION must look like v23.0, got "${graphVersion}"`);
  }
  const forwardUrl = env.CLOUD_API_FORWARD_URL?.trim() || undefined;
  if (forwardUrl && !/^https?:\/\//.test(forwardUrl)) {
    throw new Error('CLOUD_API_FORWARD_URL must start with http:// or https://');
  }
  const inboxSize = Number(env.CLOUD_API_INBOX_SIZE ?? 200);
  return {
    token: env.CLOUD_API_TOKEN!.trim(),
    phoneNumberId: env.CLOUD_API_PHONE_NUMBER_ID!.trim(),
    wabaId: env.CLOUD_API_WABA_ID?.trim() || undefined,
    appSecret: env.CLOUD_API_APP_SECRET!.trim(),
    webhookVerifyToken: env.CLOUD_API_WEBHOOK_VERIFY_TOKEN!.trim(),
    graphVersion,
    forwardUrl,
    inboxSize: Number.isInteger(inboxSize) && inboxSize > 0 && inboxSize <= 5000 ? inboxSize : 200,
  };
}
