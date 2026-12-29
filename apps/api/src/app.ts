import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import { isAllowedOrigin, type Environment } from './config.js';
import { AppError, errorHandler, notFound } from './lib/errors.js';
import { createLogger } from './lib/logger.js';
import { healthRouter } from './modules/health/router.js';
import type { AuthService } from './modules/auth/service.js';
import { accountRouter } from './modules/auth/router.js';
import type { CivicService } from './modules/civic/service.js';
import { civicRouter } from './modules/civic/router.js';

interface AppDependencies {
  config: Environment;
  isDatabaseReady: () => Promise<boolean>;
  logger?: Logger;
  auth?: AuthService;
  civic?: CivicService;
}

export function createApp({
  config,
  isDatabaseReady,
  logger = createLogger(config),
  auth,
  civic,
}: AppDependencies) {
  const app = express();
  app.disable('x-powered-by');
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      // Omit URLs, queries, headers, IP addresses and bodies from all request logs.
      serializers: {
        req: (req: { id: unknown; method: unknown }) => ({
          id: req.id,
          method: req.method,
        }),
        res: (res: { statusCode: unknown }) => ({ statusCode: res.statusCode }),
        err: () => ({ type: 'RequestError' }),
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (!requestOrigin || isAllowedOrigin(config, requestOrigin))
          return callback(null, true);
        callback(
          new AppError(
            403,
            'ORIGIN_NOT_ALLOWED',
            'This origin is not allowed.',
          ),
        );
      },
      credentials: true,
      exposedHeaders: ['X-Request-Id'],
    }),
  );
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: config.API_RATE_LIMIT,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(
          new AppError(
            429,
            'RATE_LIMITED',
            'Too many requests. Please try again later.',
          ),
        ),
    }),
  );
  app.use(express.json({ limit: '64kb' }));
  app.use('/api/v1/health', healthRouter(isDatabaseReady));
  if (auth) app.use('/api/v1', accountRouter(auth, config, logger));
  else
    app.use(
      ['/api/v1/auth', '/api/v1/admin', '/api/v1/authority'],
      (_req, _res, next) =>
        next(
          new AppError(
            503,
            'SERVICE_UNAVAILABLE',
            'Accounts are unavailable until the database is connected.',
          ),
        ),
    );
  if (civic) app.use('/api/v1', civicRouter(civic, config));
  else
    app.use(
      [
        '/api/v1/issues',
        '/api/v1/me',
        '/api/v1/media',
        '/api/v1/guest-sessions',
        '/api/v1/geo',
      ],
      (_req, _res, next) =>
        next(
          new AppError(
            503,
            'SERVICE_UNAVAILABLE',
            'Reporting is unavailable until the database is connected.',
          ),
        ),
    );
  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
