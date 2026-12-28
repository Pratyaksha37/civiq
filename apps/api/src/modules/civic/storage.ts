import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Environment } from '../../config.js';

export interface Storage {
  mode: 'local' | 's3';
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  uploadUrl(key: string, mime: string, size: number): Promise<string>;
}
export function localStorage(
  directory = fileURLToPath(
    new URL('../../../../../.cache/uploads', import.meta.url),
  ),
): Storage {
  const resolve = (key: string) => {
    if (!/^(pending|ready)\/[a-f0-9-]+(?:\.jpg)?$/.test(key))
      throw new Error('Invalid storage key');
    return path.join(directory, key);
  };
  return {
    mode: 'local',
    async put(key, data) {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(file, data, { mode: 0o600 });
    },
    get: (key) => readFile(resolve(key)),
    async delete(key) {
      try {
        await unlink(resolve(key));
      } catch (error) {
        if (!(
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT'
        ))
          throw error;
      }
    },
    async uploadUrl() {
      throw new Error('Local upload URLs are issued by the media service');
    },
  };
}
export function createStorage(config: Environment): Storage {
  if (config.STORAGE_MODE === 'local') {
    if (config.NODE_ENV === 'production')
      throw new Error('Local uploads are disabled in production');
    return localStorage();
  }
  // The presigner has no browser bytes. Avoid signing an empty-body checksum
  // that S3 would reject when the real file is uploaded.
  const client = new S3Client({
    region: config.AWS_REGION,
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  const bucket = config.AWS_S3_BUCKET;
  return {
    mode: 's3',
    async put(key, data, mime) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: data,
          ContentType: mime,
          ServerSideEncryption: 'AES256',
        }),
      );
    },
    async get(key) {
      const result = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key }),
      );
      if ((result.ContentLength ?? 0) > 10 * 1024 * 1024)
        throw new Error('Oversized upload');
      if (!result.Body) throw new Error('Missing object');
      return Buffer.from(await result.Body.transformToByteArray());
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    uploadUrl: (key, mime, size) =>
      getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: mime,
          ContentLength: size,
          ServerSideEncryption: 'AES256',
        }),
        { expiresIn: 600 },
      ),
  };
}
