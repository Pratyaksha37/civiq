import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnvironment } from '../../apps/api/src/config.js';
import {
  createStorage,
  localStorage,
} from '../../apps/api/src/modules/civic/storage.js';

afterEach(() => vi.unstubAllEnvs());
describe('storage boundary', () => {
  it('signs a scoped encrypted S3 PUT for ten minutes using synthetic credentials', async () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'synthetic-test-access');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'synthetic-test-secret');
    const storage = createStorage(
      parseEnvironment({
        STORAGE_MODE: 's3',
        AWS_REGION: 'us-east-1',
        AWS_S3_BUCKET: 'synthetic-evidence-bucket',
      }),
    );
    const url = new URL(
      await storage.uploadUrl(
        'pending/00000000-0000-0000-0000-000000000000',
        'image/png',
        1024,
      ),
    );
    expect(url.protocol).toBe('https:');
    expect(url.hostname).toBe(
      'synthetic-evidence-bucket.s3.us-east-1.amazonaws.com',
    );
    expect(url.pathname).toBe('/pending/00000000-0000-0000-0000-000000000000');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.has('x-amz-checksum-crc32')).toBe(false);
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-length',
    );
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'x-amz-server-side-encryption',
    );
  });
  it('keeps local bytes private and rejects arbitrary filesystem keys', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'civiq-storage-'));
    const storage = localStorage(directory);
    try {
      const key = 'pending/00000000-0000-0000-0000-000000000000';
      await storage.put(key, Buffer.from('synthetic fixture'), 'image/png');
      expect((await stat(path.join(directory, key))).mode & 0o777).toBe(0o600);
      expect((await storage.get(key)).toString()).toBe('synthetic fixture');
      expect(() => storage.get('../private')).toThrow('Invalid storage key');
      await storage.delete(key);
      await storage.delete(key);
      await expect(storage.get(key)).rejects.toThrow();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
