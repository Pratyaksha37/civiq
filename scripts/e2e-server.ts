import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { Database } from '../apps/api/src/lib/database.js';
import { AuthService } from '../apps/api/src/modules/auth/service.js';
import { hashToken } from '../apps/api/src/modules/auth/crypto.js';
import { createApp } from '../apps/api/src/app.js';
import { parseEnvironment } from '../apps/api/src/config.js';
import { CivicService } from '../apps/api/src/modules/civic/service.js';
import { localStorage } from '../apps/api/src/modules/civic/storage.js';

const replica = await MongoMemoryReplSet.create({
  binary: {
    downloadDir: fileURLToPath(new URL('../.cache/mongodb', import.meta.url)),
  },
  replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
});
const database = new Database();
await database.connect(replica.getUri('civiq_browser_test'));
const auth = new AuthService(
  database.connection,
  {
    async sendReset(mail) {
      const directory = fileURLToPath(
        new URL('../.cache/e2e-mail', import.meta.url),
      );
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(
        `${directory}/${hashToken(mail.to)}.json`,
        JSON.stringify(mail),
        { mode: 0o600 },
      );
    },
  },
  'http://127.0.0.1:3100',
);
await auth.initialize();
// Synthetic fixtures for isolated browser tests only. Never used by application startup.
await auth.bootstrapAdmin({
  name: 'Test Administrator',
  email: 'admin@example.test',
  password: 'test-only administrator passphrase',
});
const config = parseEnvironment({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  WEB_ORIGIN: 'http://127.0.0.1:3100',
  API_RATE_LIMIT: '2000',
  AUTH_LOGIN_LIMIT: '200',
});
const civic = new CivicService(
  database.connection,
  auth,
  localStorage(
    fileURLToPath(new URL('../.cache/e2e-uploads', import.meta.url)),
  ),
);
await civic.initialize();
const server = createApp({
  config,
  auth,
  civic,
  isDatabaseReady: () => database.isReady(),
}).listen(4100, '127.0.0.1');
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  await database.disconnect();
  await replica.stop();
}
process.once('SIGTERM', () => void stop());
process.once('SIGINT', () => void stop());
