import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { fileURLToPath } from 'node:url';

const database = await MongoMemoryReplSet.create({
  binary: {
    downloadDir: fileURLToPath(new URL('../.cache/mongodb', import.meta.url)),
  },
  instanceOpts: [{ port: 27017 }],
  replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
});

console.log(
  'Disposable development database running. All data is lost when stopped.',
);
console.log('Set MONGODB_URI in your root .env to:');
console.log(database.getUri('civiq'));

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await database.stop();
}
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
