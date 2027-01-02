// End-to-end simulation of the official WhatsApp Cloud API connector.
// Boots the BUILT app (npm run build first) with CLOUD_API_ENABLED=true and the real whatsapp-api-js,
// with graph.facebook.com answered by scripts/cloud-api-fake-meta.cjs. No request reaches Meta.
// Run: npm run build && node --test test/cloud-api-simulation.spec.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'cloud-api-sim-'));
const simLog = join(dir, 'graph.log');
const PORT = 29785;
const KEY = 'sim-master-key-0123456789abcdef0123456789';
const SECRET = 'sim-app-secret';
const base = `http://127.0.0.1:${PORT}/api`;
let app;
let forwardServer;
const forwarded = [];

const graphCalls = () =>
  existsSync(simLog)
    ? readFileSync(simLog, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map(l => JSON.parse(l))
    : [];
const api = (path, init = {}) =>
  fetch(`${base}${path}`, {
    ...init,
    headers: { 'X-API-Key': KEY, 'Content-Type': 'application/json', ...init.headers },
  });
const sign = raw => 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const inboundMessage = {
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'WABA',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '551100000000', phone_number_id: 'SIM_PHONE_ID' },
            contacts: [{ profile: { name: 'Lead Teste' }, wa_id: '5511900000001' }],
            messages: [
              {
                from: '5511900000001',
                id: 'wamid.IN1',
                timestamp: '1767300000',
                type: 'text',
                text: { body: 'Quero saber do apartamento' },
              },
            ],
          },
        },
      ],
    },
  ],
};
const inboundStatus = {
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'WABA',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '551100000000', phone_number_id: 'SIM_PHONE_ID' },
            statuses: [
              { id: 'wamid.OUT1', status: 'delivered', timestamp: '1767300001', recipient_id: '5511900000001' },
            ],
          },
        },
      ],
    },
  ],
};

before(async () => {
  forwardServer = createServer((req, res) => {
    let b = '';
    req.on('data', c => (b += c));
    req.on('end', () => {
      forwarded.push(JSON.parse(b));
      res.end('ok');
    });
  }).listen(29786);
  app = spawn(process.execPath, ['-r', join(root, 'scripts/cloud-api-fake-meta.cjs'), join(root, 'dist/main.js')], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      HOME: dir,
      NODE_ENV: 'development',
      PORT: String(PORT),
      API_MASTER_KEY: KEY,
      AUTO_START_SESSIONS: 'false',
      SERVE_DASHBOARD: 'false',
      DATABASE_TYPE: 'sqlite',
      DATABASE_NAME: join(dir, 'db.sqlite'),
      DATABASE_SYNCHRONIZE: 'true',
      SESSION_DATA_PATH: join(dir, 'sessions'),
      STORAGE_TYPE: 'local',
      STORAGE_LOCAL_PATH: join(dir, 'media'),
      REDIS_ENABLED: 'false',
      QUEUE_ENABLED: 'false',
      CACHE_ENABLED: 'false',
      MCP_ENABLED: 'false',
      CLOUD_API_ENABLED: 'true',
      CLOUD_API_TOKEN: 'sim-token',
      CLOUD_API_PHONE_NUMBER_ID: 'SIM_PHONE_ID',
      CLOUD_API_WABA_ID: 'SIM_WABA',
      CLOUD_API_APP_SECRET: SECRET,
      CLOUD_API_WEBHOOK_VERIFY_TOKEN: 'sim-verify',
      CLOUD_API_FORWARD_URL: 'http://127.0.0.1:29786/hook',
      CLOUD_API_SIM_LOG: simLog,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  app.stdout.on('data', d => (out += d));
  app.stderr.on('data', d => (out += d));
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${base}/health`)).status < 500) return;
    } catch {}
    if (app.exitCode !== null) break;
    await sleep(500);
  }
  throw new Error('app did not boot:\n' + out.slice(-3000));
});

after(() => {
  app?.kill('SIGTERM');
  forwardServer?.close();
});

test('status shows the number and no secret', async () => {
  const r = await api('/cloud-api/status');
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.phoneNumberId, 'SIM_PHONE_ID');
  assert.ok(!JSON.stringify(body).includes('sim-token') && !JSON.stringify(body).includes(SECRET));
});

test('routes refuse a call without the API key', async () => {
  const r = await fetch(`${base}/cloud-api/status`);
  assert.equal(r.status, 401);
});

test('sends a text through Graph with the pinned version and bearer token', async () => {
  const r = await api('/cloud-api/messages/text', {
    method: 'POST',
    body: JSON.stringify({ to: '5511900000001', body: 'Olá!' }),
  });
  assert.equal(r.status, 201);
  assert.match((await r.json()).messageId, /^wamid\.SIM/);
  const call = graphCalls().at(-1);
  assert.equal(call.url, 'https://graph.facebook.com/v23.0/SIM_PHONE_ID/messages');
  assert.equal(call.auth, 'Bearer sim-token');
  assert.deepEqual(
    { to: call.body.to, type: call.body.type, text: call.body.text.body },
    { to: '5511900000001', type: 'text', text: 'Olá!' },
  );
});

test('sends a template with body parameters in order', async () => {
  const r = await api('/cloud-api/messages/template', {
    method: 'POST',
    body: JSON.stringify({
      to: '5511900000001',
      name: 'boas_vindas',
      language: 'pt_BR',
      bodyParams: ['Luciano', 'Central Park'],
    }),
  });
  assert.equal(r.status, 201);
  const t = graphCalls().at(-1).body.template;
  assert.equal(t.name, 'boas_vindas');
  assert.equal(t.language.code, 'pt_BR');
  assert.deepEqual(
    t.components[0].parameters.map(p => p.text),
    ['Luciano', 'Central Park'],
  );
});

test('passes on Meta refusing a message as 502 with Meta error', async () => {
  const r = await api('/cloud-api/messages/text', {
    method: 'POST',
    body: JSON.stringify({ to: '5500000000000', body: 'x' }),
  });
  assert.equal(r.status, 502);
  assert.equal((await r.json()).meta.code, 131030);
});

test('validates the recipient before calling Meta', async () => {
  const before = graphCalls().length;
  const r = await api('/cloud-api/messages/text', {
    method: 'POST',
    body: JSON.stringify({ to: '+55 47 9999', body: 'x' }),
  });
  assert.equal(r.status, 400);
  assert.equal(graphCalls().length, before);
});

test('lists the WABA templates', async () => {
  const r = await api('/cloud-api/templates');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), [
    { name: 'hello_world', language: 'en_US', status: 'APPROVED', category: 'UTILITY' },
  ]);
});

test('webhook verification answers the challenge only with the right token', async () => {
  const ok = await fetch(`${base}/cloud-api/webhook?hub.mode=subscribe&hub.verify_token=sim-verify&hub.challenge=4242`);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '4242');
  const bad = await fetch(`${base}/cloud-api/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=4242`);
  assert.equal(bad.status, 403);
});

test('webhook refuses an unsigned or wrongly signed delivery', async () => {
  const raw = JSON.stringify(inboundMessage);
  const none = await fetch(`${base}/cloud-api/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw,
  });
  assert.equal(none.status, 401);
  const wrong = await fetch(`${base}/cloud-api/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) },
    body: raw,
  });
  assert.equal(wrong.status, 401);
  const inbox = await (await api('/cloud-api/inbox')).json();
  assert.equal(inbox.length, 0);
});

test('webhook receives a signed message and a status, keeps them and forwards them', async () => {
  for (const payload of [inboundMessage, inboundStatus]) {
    const raw = JSON.stringify(payload);
    const r = await fetch(`${base}/cloud-api/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sign(raw) },
      body: raw,
    });
    assert.equal(r.status, 200);
  }
  const inbox = await (await api('/cloud-api/inbox?limit=10')).json();
  assert.equal(inbox.length, 2);
  const msg = inbox.find(e => e.kind === 'message');
  assert.deepEqual(
    { from: msg.from, name: msg.name, text: msg.text },
    { from: '5511900000001', name: 'Lead Teste', text: 'Quero saber do apartamento' },
  );
  assert.equal(inbox.find(e => e.kind === 'status').status, 'delivered');
  for (let i = 0; i < 20 && forwarded.length < 2; i++) await sleep(100);
  assert.deepEqual(
    forwarded.map(f => [f.source, f.kind]),
    [
      ['whatsapp-cloud-api', 'message'],
      ['whatsapp-cloud-api', 'status'],
    ],
  );
});
