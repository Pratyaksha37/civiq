import { afterEach, describe, expect, it, vi } from 'vitest';
import { readHealth } from '../../apps/web/src/lib/health';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('frontend service checks', () => {
  it('accepts the documented health contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ data: { status: 'alive' } })),
    );
    expect(await readHealth('live')).toBe('available');
  });
  it('distinguishes an unready database from an unreachable API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({}, { status: 503 })),
    );
    expect(await readHealth('ready')).toBe('not-ready');
    expect(await readHealth('live')).toBe('unavailable');
  });
  it('does not accept unexpected or invalid responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ data: { status: 'ready' } })),
    );
    expect(await readHealth('live')).toBe('unavailable');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ success: true })),
    );
    expect(await readHealth('ready')).toBe('unavailable');
  });
  it('handles timeouts and network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    expect(await readHealth('live')).toBe('unavailable');
  });
  it('does not silently use a development API in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_BASE_URL', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await readHealth('ready')).toBe('unavailable');
    expect(fetch).not.toHaveBeenCalled();
  });
});
