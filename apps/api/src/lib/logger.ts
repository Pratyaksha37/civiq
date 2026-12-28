import { pino, type DestinationStream, type LoggerOptions } from 'pino';
import type { Environment } from '../config.js';

export function createLogger(
  config: Pick<Environment, 'LOG_LEVEL'>,
  destination?: DestinationStream,
) {
  const options: LoggerOptions = {
    level: config.LOG_LEVEL,
    base: null,
    redact: {
      paths: [
        'password',
        'passwordHash',
        'token',
        'secret',
        'authorization',
        'cookie',
        'mongodbUri',
        'req.headers',
        'req.body',
        'res.headers',
      ],
      censor: '[REDACTED]',
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
