import { z } from 'zod';

const origin = z.url().refine((value) => {
  try {
    const parsed = new URL(value);
    return (
      ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === value
    );
  } catch {
    return false;
  }
}, 'Use an HTTP(S) origin without a path or trailing slash');

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_ORIGIN: origin.default('http://127.0.0.1:3000'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    MONGODB_URI: z
      .string()
      .default('')
      .refine(
        (value) => value === '' || /^mongodb(?:\+srv)?:\/\//.test(value),
        'Use a MongoDB connection URI',
      ),
    TRUST_PROXY: z.string().optional(),
    MAIL_MODE: z.enum(['outbox', 'smtp']).default('outbox'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.email().default('noreply@civiq.local'),
    API_RATE_LIMIT: z.coerce.number().int().min(100).max(10000).default(120),
    AUTH_LOGIN_LIMIT: z.coerce.number().int().min(3).max(1000).default(10),
    STORAGE_MODE: z.enum(['local', 's3']).default('local'),
    AWS_REGION: z.string().default(''),
    AWS_S3_BUCKET: z.string().default(''),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production') {
      if (value.STORAGE_MODE !== 's3')
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_MODE'],
          message: 'Private S3 storage is required in production',
        });
      if (value.MAIL_MODE !== 'smtp')
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_MODE'],
          message: 'SMTP is required in production',
        });
      if (!value.MONGODB_URI)
        ctx.addIssue({
          code: 'custom',
          path: ['MONGODB_URI'],
          message: 'Required in production',
        });
      if (!value.WEB_ORIGIN.startsWith('https://'))
        ctx.addIssue({
          code: 'custom',
          path: ['WEB_ORIGIN'],
          message: 'HTTPS is required in production',
        });
    }
    if (
      value.STORAGE_MODE === 's3' &&
      (!value.AWS_REGION || !value.AWS_S3_BUCKET)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['AWS_S3_BUCKET'],
        message: 'Region and private bucket are required for S3 storage',
      });
    if (
      value.MAIL_MODE === 'smtp' &&
      (!value.SMTP_HOST || !value.SMTP_USER || !value.SMTP_PASSWORD)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'SMTP host, user and password are required for SMTP delivery',
      });
  });

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(input: NodeJS.ProcessEnv): Environment {
  const parsed = environmentSchema.safeParse(input);
  if (!parsed.success) {
    // Never include supplied values, which may contain credentials.
    throw new Error(
      `Invalid configuration: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    );
  }
  return parsed.data;
}

const loopbackHosts = new Set(['127.0.0.1', 'localhost']);

/**
 * Whether a browser Origin may call the API. Production accepts exactly
 * WEB_ORIGIN. In development and tests, the other loopback name for the same
 * port is accepted too, because tools open the site as either
 * http://localhost:3000 or http://127.0.0.1:3000, and both are this machine.
 */
export function isAllowedOrigin(
  config: Pick<Environment, 'NODE_ENV' | 'WEB_ORIGIN'>,
  requestOrigin: string | undefined,
) {
  if (!requestOrigin) return false;
  if (requestOrigin === config.WEB_ORIGIN) return true;
  if (config.NODE_ENV === 'production') return false;
  try {
    const expected = new URL(config.WEB_ORIGIN);
    const actual = new URL(requestOrigin);
    return (
      actual.origin === requestOrigin &&
      actual.protocol === expected.protocol &&
      actual.port === expected.port &&
      loopbackHosts.has(expected.hostname) &&
      loopbackHosts.has(actual.hostname)
    );
  } catch {
    return false;
  }
}
