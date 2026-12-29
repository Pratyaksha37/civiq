import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { Database } from '../../apps/api/src/lib/database.js';
import { createApp } from '../../apps/api/src/app.js';
import { parseEnvironment } from '../../apps/api/src/config.js';

describe('real MongoDB readiness', () => {
  let replica: MongoMemoryReplSet;
  const database = new Database();

  beforeAll(async () => {
    replica = await MongoMemoryReplSet.create({
      binary: {
        downloadDir: fileURLToPath(
          new URL('../../.cache/mongodb', import.meta.url),
        ),
      },
      replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
    });
  });
  afterAll(async () => {
    await database.disconnect();
    await replica?.stop();
  });
  it('pings a real replica set and stops being ready after disconnect', async () => {
    expect(await database.isReady()).toBe(false);
    await database.connect(replica.getUri('civiq_test'));
    expect(await database.isReady()).toBe(true);
    const app = createApp({
      config: parseEnvironment({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
      isDatabaseReady: () => database.isReady(),
    });
    await request(app).get('/api/v1/health/ready').expect(200);
    await database.disconnect();
    expect(await database.isReady()).toBe(false);
    await request(app).get('/api/v1/health/ready').expect(503);
  });
});
