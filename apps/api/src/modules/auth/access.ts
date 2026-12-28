import type { RequestHandler } from 'express';
import { parseCookie } from 'cookie';
import type { Role, UserDTO } from '@civiq/shared';
import { AppError } from '../../lib/errors.js';
import { equalToken } from './crypto.js';
import { unauthorized, type AuthContext, type AuthService } from './service.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

export const sessionCookieName = (production: boolean) =>
  production ? '__Host-civiq_session' : 'civiq_session';
export const readSessionToken = (
  cookie: string | undefined,
  production: boolean,
) => parseCookie(cookie ?? '')[sessionCookieName(production)];

export function requireAuth(
  auth: AuthService,
  production: boolean,
): RequestHandler {
  return async (req, _res, next) => {
    const token = readSessionToken(req.headers.cookie, production);
    if (!token) throw unauthorized();
    req.auth = await auth.authenticate(token);
    next();
  };
}
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw unauthorized();
    if (!roles.includes(req.auth.user.role))
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission for this action.',
      );
    next();
  };
}
export const requireCsrf: RequestHandler = (req, _res, next) => {
  if (!req.auth) throw unauthorized();
  if (!equalToken(req.get('X-CSRF-Token') ?? '', req.auth.csrfToken))
    throw new AppError(
      403,
      'CSRF_REJECTED',
      'This request could not be verified. Reload the page and try again.',
    );
  next();
};
export function authorityScope(user: UserDTO) {
  if (
    user.role !== 'AUTHORITY' ||
    !user.isActive ||
    !user.departmentId ||
    user.wardIds.length === 0
  )
    throw new AppError(
      403,
      'SCOPE_REQUIRED',
      'A department and ward must be assigned before accessing reports.',
    );
  return { departmentId: user.departmentId, wardId: { $in: user.wardIds } };
}
export function requireOwner(user: UserDTO, ownerId: string | null) {
  if (!user.isActive || user.role !== 'CITIZEN' || user.id !== ownerId)
    throw new AppError(404, 'NOT_FOUND', 'Report not found.');
}
