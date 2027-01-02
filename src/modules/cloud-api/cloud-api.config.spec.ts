import { isCloudApiEnabled, loadCloudApiConfig } from './cloud-api.config';

const base = {
  CLOUD_API_TOKEN: 'tok',
  CLOUD_API_PHONE_NUMBER_ID: '123',
  CLOUD_API_APP_SECRET: 'secret',
  CLOUD_API_WEBHOOK_VERIFY_TOKEN: 'verify',
};

describe('cloud api config', () => {
  it('is off unless CLOUD_API_ENABLED is exactly true', () => {
    expect(isCloudApiEnabled({})).toBe(false);
    expect(isCloudApiEnabled({ CLOUD_API_ENABLED: '1' })).toBe(false);
    expect(isCloudApiEnabled({ CLOUD_API_ENABLED: 'true' })).toBe(true);
  });

  it('names every missing credential', () => {
    expect(() => loadCloudApiConfig({ CLOUD_API_TOKEN: 'x' })).toThrow(
      'missing: CLOUD_API_PHONE_NUMBER_ID, CLOUD_API_APP_SECRET, CLOUD_API_WEBHOOK_VERIFY_TOKEN',
    );
  });

  it('pins the Graph version and defaults the optional values', () => {
    const cfg = loadCloudApiConfig(base);
    expect(cfg.graphVersion).toBe('v23.0');
    expect(cfg.wabaId).toBeUndefined();
    expect(cfg.forwardUrl).toBeUndefined();
    expect(cfg.inboxSize).toBe(200);
  });

  it('refuses a malformed Graph version or forward URL', () => {
    expect(() => loadCloudApiConfig({ ...base, CLOUD_API_GRAPH_VERSION: 'latest' })).toThrow('v23.0');
    expect(() => loadCloudApiConfig({ ...base, CLOUD_API_FORWARD_URL: 'ftp://x' })).toThrow('http');
  });

  it('falls back to 200 for an out-of-range inbox size', () => {
    expect(loadCloudApiConfig({ ...base, CLOUD_API_INBOX_SIZE: '0' }).inboxSize).toBe(200);
    expect(loadCloudApiConfig({ ...base, CLOUD_API_INBOX_SIZE: '50' }).inboxSize).toBe(50);
  });
});
