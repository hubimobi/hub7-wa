'use strict';
// Simulation only: preloaded with `node -r` so every call the connector makes to graph.facebook.com
// is answered locally, the way Meta answers, and recorded in CLOUD_API_SIM_LOG. Nothing leaves the box.
const fs = require('fs');
const realFetch = globalThis.fetch;
const log = process.env.CLOUD_API_SIM_LOG;

globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('https://graph.facebook.com/')) return realFetch(input, init);
  const entry = {
    url,
    method: init.method || 'GET',
    auth: (init.headers && (init.headers.Authorization || init.headers.authorization)) || null,
  };
  if (init.body) entry.body = JSON.parse(init.body);
  if (log) fs.appendFileSync(log, JSON.stringify(entry) + '\n');
  const json = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (entry.auth !== 'Bearer sim-token') {
    return json(401, { error: { message: 'Invalid OAuth access token', type: 'OAuthException', code: 190 } });
  }
  if (url.includes('/messages') && entry.method === 'POST') {
    if (entry.body.to === '5500000000000') {
      return json(400, { error: { message: '(#131030) Recipient phone number not in allowed list', code: 131030 } });
    }
    return json(200, {
      messaging_product: 'whatsapp',
      contacts: [{ input: entry.body.to, wa_id: entry.body.to }],
      messages: [{ id: 'wamid.SIM' + Date.now() }],
    });
  }
  if (url.includes('/message_templates')) {
    return json(200, {
      data: [{ name: 'hello_world', language: 'en_US', status: 'APPROVED', category: 'UTILITY', id: '1' }],
    });
  }
  return json(404, { error: { message: 'unknown path in simulation' } });
};
