import { createApp } from './app.js';
import { parseEnvironment } from './config.js';
import { Database } from './lib/database.js';
import { createLogger } from './lib/logger.js';
import { AuthService } from './modules/auth/service.js';
import { createMailer } from './modules/auth/mailer.js';
import { CivicService } from './modules/civic/service.js';
import { createStorage } from './modules/civic/storage.js';

async function main() {
  const config = parseEnvironment(process.env);
  const logger = createLogger(config);
  const database = new Database();
  let auth: AuthService | undefined;
  let civic: CivicService | undefined;
  if (config.MONGODB_URI) {
    try {
      await database.connect(config.MONGODB_URI);
      auth = new AuthService(
        database.connection,
        createMailer(config),
        config.WEB_ORIGIN,
      );
      await auth.initialize();
      civic = new CivicService(
        database.connection,
        auth,
        createStorage(config),
      );
      await civic.initialize();
      logger.info('Database connected');
    } catch {
      logger.fatal(
        'Database or account initialization failed. Check credentials, network access and replica-set configuration.',
      );
      await database.disconnect();
      process.exitCode = 1;
      return;
    }
  } else {
    logger.warn('MongoDB is not configured. Readiness will return 503.');
  }
  const app = createApp({
    config,
    logger,
    isDatabaseReady: () => database.isReady(),
    ...(auth ? { auth } : {}),
    ...(civic ? { civic } : {}),
  });
  const server = app.listen(config.PORT, config.HOST, () => {
    logger.info({ port: config.PORT }, 'Civiq API listening');
  });
  server.on('error', async () => {
    logger.fatal('API could not start. Check the listen host and port.');
    await database.disconnect();
    process.exitCode = 1;
  });
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down');
    const deadline = setTimeout(() => process.exit(1), 10_000);
    deadline.unref();
    server.close(() => {
      void database
        .disconnect()
        .then(() => {
          clearTimeout(deadline);
        })
        .catch(() => {
          process.exitCode = 1;
        });
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch(() => {
  console.error('API startup failed. Check environment configuration.');
  process.exitCode = 1;
});
