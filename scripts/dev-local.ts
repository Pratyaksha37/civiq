import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const directory = fileURLToPath(
  new URL('../.cache/local-database', import.meta.url),
);
await mkdir(directory, { recursive: true, mode: 0o700 });
const database = await MongoMemoryReplSet.create({
  binary: {
    downloadDir: fileURLToPath(new URL('../.cache/mongodb', import.meta.url)),
  },
  instanceOpts: [{ dbPath: directory, port: 27017 }],
  replSet: {
    count: 1,
    name: 'civiq_local',
    storageEngine: 'wiredTiger',
    ip: '127.0.0.1',
  },
});
const uri = database.getUri('civiq_local');
await writeFile(
  fileURLToPath(new URL('../.cache/local.env', import.meta.url)),
  `MONGODB_URI=${uri}\nSTORAGE_MODE=local\nMAIL_MODE=outbox\nNODE_ENV=development\n`,
  { mode: 0o600 },
);
console.log(
  'Civiq local development: database files persist under .cache/local-database.',
);
console.log(
  'Images and recovery mail remain private under .cache. No cloud credentials are required.',
);
console.log(
  'Create the first administrator in another terminal with: pnpm admin:local',
);
// A shared PORT (often set by editors and preview tools) would be read by
// both Next.js and the API, so the API would collide with the web server.
// Each process keeps its own default: web 3000, API 4000.
const inheritedEnv = { ...process.env };
delete inheritedEnv.PORT;
const child = spawn('pnpm', ['dev'], {
  stdio: 'inherit',
  detached: process.platform !== 'win32',
  env: {
    ...inheritedEnv,
    NODE_ENV: 'development',
    MONGODB_URI: uri,
    STORAGE_MODE: 'local',
    MAIL_MODE: 'outbox',
  },
});
let stopping = false;
let childExited = false;
const exited = new Promise<void>((resolve) =>
  child.once('exit', () => {
    childExited = true;
    resolve();
  }),
);
async function stop() {
  if (stopping) return;
  stopping = true;
  if (child.pid && process.platform !== 'win32') {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      /* Group already exited. */
    }
  } else if (!childExited) child.kill('SIGTERM');
  if (!childExited) {
    const deadline = setTimeout(() => {
      if (child.pid && process.platform !== 'win32') {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          /* Already exited. */
        }
      }
    }, 5000);
    await exited;
    clearTimeout(deadline);
  }
  if (child.pid && process.platform !== 'win32') {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* No remaining descendants. */
    }
  }
  await database.stop({ doCleanup: false });
}
child.on('exit', () => {
  void stop();
});
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
