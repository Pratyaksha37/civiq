import { Router } from 'express';
import { stringifySetCookie } from 'cookie';
import { rateLimit } from 'express-rate-limit';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  createAuthoritySchema,
  updateUserSchema,
  objectIdSchema,
  paginationSchema,
} from '@civiq/shared';
import { validateBody } from '../../lib/validate.js';
import { AppError } from '../../lib/errors.js';
import { isAllowedOrigin, type Environment } from '../../config.js';
import type { Logger } from 'pino';
import { type AuthService, SESSION_LIFETIME_MS } from './service.js';
import {
  readSessionToken,
  sessionCookieName,
  requireAuth,
  requireRole,
  requireCsrf,
} from './access.js';

const limiter = (limit: number) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Too many attempts. Please try again later.',
        ),
      ),
  });

export function accountRouter(
  auth: AuthService,
  config: Environment,
  logger: Logger,
) {
  const router = Router();
  const production = config.NODE_ENV === 'production';
  const authenticated = requireAuth(auth, production);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // Origin + custom-header checks also protect pre-auth requests against login CSRF.
  router.use((req, _res, next) => {
    if (
      !/^\/(auth(?:\/|$)|admin\/users(?:\/|$)|authority\/access$)/.test(
        req.path,
      )
    )
      return next();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (
        !isAllowedOrigin(config, req.get('Origin')) ||
        req.get('X-Civiq-Request') !== '1'
      )
        throw new AppError(
          403,
          'CSRF_REJECTED',
          'This request could not be verified.',
        );
      if (!req.is('application/json'))
        throw new AppError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          'Send a JSON request.',
        );
    }
    next();
  });
  const cookie = (value: string, maxAge: number) =>
    stringifySetCookie({
      name: sessionCookieName(production),
      value,
      maxAge,
      path: '/',
      httpOnly: true,
      secure: production,
      sameSite: 'lax',
    });

  router.post(
    '/auth/register',
    limiter(10),
    validateBody(registerSchema),
    async (req, res) => {
      const user = await auth.register(registerSchema.parse(req.body));
      res.status(201).json({ data: { user } });
    },
  );
  router.post(
    '/auth/login',
    limiter(config.AUTH_LOGIN_LIMIT),
    validateBody(loginSchema),
    async (req, res) => {
      const input = loginSchema.parse(req.body);
      const result = await auth.login(
        input.email,
        input.password,
        readSessionToken(req.headers.cookie, production),
      );
      res.setHeader(
        'Set-Cookie',
        cookie(result.token, SESSION_LIFETIME_MS / 1000),
      );
      res.json({
        data: {
          user: result.user,
          csrfToken: result.csrfToken,
          expiresAt: result.expiresAt.toISOString(),
        },
      });
    },
  );
  router.get('/auth/me', authenticated, (req, res) => {
    res.json({
      data: {
        user: req.auth!.user,
        csrfToken: req.auth!.csrfToken,
        expiresAt: req.auth!.expiresAt.toISOString(),
      },
    });
  });
  router.post('/auth/logout', authenticated, requireCsrf, async (req, res) => {
    await auth.logout(req.auth!);
    res.setHeader('Set-Cookie', cookie('', 0));
    res.json({ data: { message: 'Signed out.' } });
  });
  router.post(
    '/auth/forgot-password',
    limiter(5),
    validateBody(forgotPasswordSchema),
    async (req, res) => {
      const started = performance.now();
      const delivery = await auth.forgotPassword(
        forgotPasswordSchema.parse(req.body).email,
      );
      if (delivery === 'failed')
        logger.error('Password recovery email delivery failed');
      // Minimum response window reduces account-enumeration timing differences.
      await delay(Math.max(0, 1000 - (performance.now() - started)));
      res.json({
        data: {
          message:
            'If an active account matches that email, a password reset link will be sent.',
        },
      });
    },
  );
  router.post(
    '/auth/reset-password',
    limiter(10),
    validateBody(resetPasswordSchema),
    async (req, res) => {
      const input = resetPasswordSchema.parse(req.body);
      await auth.resetPassword(input.token, input.password);
      res.setHeader('Set-Cookie', cookie('', 0));
      res.json({
        data: { message: 'Password updated. Sign in with your new password.' },
      });
    },
  );
  router.get(
    '/admin/users',
    authenticated,
    requireRole('ADMIN'),
    async (req, res) => {
      const { page, limit } = paginationSchema.parse(req.query);
      res.json(await auth.listUsers(page, limit));
    },
  );
  router.post(
    '/admin/users',
    limiter(20),
    authenticated,
    requireRole('ADMIN'),
    requireCsrf,
    validateBody(createAuthoritySchema),
    async (req, res) => {
      const user = await auth.createAuthority(
        createAuthoritySchema.parse(req.body),
        req.auth!.user,
      );
      res.status(201).json({ data: { user } });
    },
  );
  router.patch(
    '/admin/users/:id',
    authenticated,
    requireRole('ADMIN'),
    requireCsrf,
    validateBody(updateUserSchema),
    async (req, res) => {
      const user = await auth.setActive(
        objectIdSchema.parse(req.params.id),
        updateUserSchema.parse(req.body).isActive,
        req.auth!.user,
      );
      res.json({ data: { user } });
    },
  );
  router.get(
    '/authority/access',
    authenticated,
    requireRole('AUTHORITY'),
    (req, res) => {
      const { departmentId, wardIds } = req.auth!.user;
      res.json({
        data: {
          departmentId,
          wardIds,
          hasAssignedScope: !!departmentId && wardIds.length > 0,
        },
      });
    },
  );
  return router;
}
