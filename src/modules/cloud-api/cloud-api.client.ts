import type { CloudApiConfig } from './cloud-api.config';

/**
 * Thin seam over whatsapp-api-js (MIT, zero dependencies). The library is ESM-only; Node >= 22.12
 * loads it through require(esm), which is what Nest's CommonJS build emits. Keeping the load here
 * lets unit tests replace the whole client without touching the ESM package.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
type Lib = typeof import('whatsapp-api-js');
type Messages = typeof import('whatsapp-api-js/messages');

export interface CloudApiLibrary {
  WhatsAppAPI: Lib['WhatsAppAPI'];
  messages: Messages;
}

export function loadLibrary(): CloudApiLibrary {
  const lib = require('whatsapp-api-js') as Lib;
  const messages = require('whatsapp-api-js/messages') as Messages;
  return { WhatsAppAPI: lib.WhatsAppAPI, messages };
}

export type FetchLike = typeof fetch;

export function createClient(
  config: CloudApiConfig,
  fetchImpl: FetchLike = fetch,
  lib: CloudApiLibrary = loadLibrary(),
) {
  return new lib.WhatsAppAPI({
    token: config.token,
    appSecret: config.appSecret,
    webhookVerifyToken: config.webhookVerifyToken,
    v: config.graphVersion,
    secure: true,
    ponyfill: { fetch: fetchImpl },
  });
}

export type CloudApiClient = ReturnType<typeof createClient>;
