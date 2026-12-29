import { parseEnvironment } from './config.js';
import { Database } from './lib/database.js';
import { AuthService } from './modules/auth/service.js';
import { createMailer } from './modules/auth/mailer.js';
import { CivicService } from './modules/civic/service.js';
import { createStorage } from './modules/civic/storage.js';
import { cleanupMedia } from './modules/civic/cleanup.js';
const database = new Database();
try {
  const config = parseEnvironment(process.env);
  if (!config.MONGODB_URI) throw new Error('Database required');
  await database.connect(config.MONGODB_URI);
  const auth = new AuthService(
    database.connection,
    createMailer(config),
    config.WEB_ORIGIN,
  );
  const civic = new CivicService(
    database.connection,
    auth,
    createStorage(config),
  );
  console.log(
    JSON.stringify(await cleanupMedia(civic, process.argv.includes('--apply'))),
  );
} catch {
  console.error(
    'Media cleanup failed. Check database and storage configuration. No credentials were logged.',
  );
  process.exitCode = 1;
} finally {
  await database.disconnect();
}
