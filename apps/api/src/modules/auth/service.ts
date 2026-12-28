import type { Connection, ClientSession, InferSchemaType } from 'mongoose';
import type { z } from 'zod';
import { registerSchema, userSchema, type UserDTO } from '@civiq/shared';
import { AppError } from '../../lib/errors.js';
import { createAuthModels } from './models.js';
import {
  createToken,
  hashToken,
  hashPassword,
  verifyPassword,
} from './crypto.js';
import type { Mailer } from './mailer.js';

type Registration = z.infer<typeof registerSchema>;
export const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
export interface AuthContext {
  user: UserDTO;
  sessionId: string;
  csrfToken: string;
  expiresAt: Date;
}

export class AuthService {
  readonly models;
  private dummyPasswordHash = '';

  constructor(
    private readonly connection: Connection,
    private readonly mailer: Mailer,
    private readonly webOrigin: string,
  ) {
    this.models = createAuthModels(connection);
  }

  async initialize() {
    const topology = await this.connection.db?.admin().command({ hello: 1 });
    if (!topology?.setName && topology?.msg !== 'isdbgrid')
      throw new Error('Accounts require a MongoDB replica set or Atlas');
    for (const model of Object.values(this.models)) await model.createIndexes();
    this.dummyPasswordHash = await hashPassword(createToken());
  }

  private async audit(
    action: string,
    resourceId: string,
    actor: UserDTO | null,
    session: ClientSession,
  ) {
    await this.models.AuditEvent.create(
      [
        {
          action,
          resourceId,
          actorUserId: actor?.id ?? null,
          actorType: actor?.role ?? 'SYSTEM',
        },
      ],
      { session },
    );
  }

  async register(input: Registration) {
    const passwordHash = await hashPassword(input.password);
    try {
      return await this.connection.transaction(async (session) => {
        const [user] = await this.models.User.create(
          [
            {
              name: input.name,
              email: input.email,
              passwordHash,
              role: 'CITIZEN',
            },
          ],
          { session },
        );
        if (!user) throw new Error('User insert failed');
        const dto = toUserDTO(user);
        await this.audit('ACCOUNT_REGISTERED', dto.id, dto, session);
        return dto;
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new AppError(
          409,
          'ACCOUNT_UNAVAILABLE',
          'An account could not be created with these details. Try signing in or resetting your password.',
        );
      throw error;
    }
  }

  async login(email: string, password: string, oldToken?: string) {
    const user = await this.models.User.findOne({ email });
    const valid = await verifyPassword(
      user?.passwordHash ?? this.dummyPasswordHash,
      password,
    );
    if (!user || !valid || !user.isActive)
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect.',
      );
    const token = createToken();
    const csrfToken = createToken();
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
    const dto = toUserDTO(user);
    await this.connection.transaction(async (session) => {
      if (oldToken)
        await this.models.Session.deleteOne(
          { tokenHash: hashToken(oldToken) },
          { session },
        );
      await this.models.Session.create(
        [
          {
            userId: user._id,
            tokenHash: hashToken(token),
            csrfToken,
            authVersion: user.authVersion,
            expiresAt,
          },
        ],
        { session },
      );
      await this.models.User.updateOne(
        { _id: user._id },
        { $set: { lastLoginAt: new Date() } },
        { session },
      );
      await this.audit('ACCOUNT_LOGIN', dto.id, dto, session);
    });
    return { token, user: dto, csrfToken, expiresAt };
  }

  async authenticate(token: string): Promise<AuthContext> {
    if (!/^[a-f0-9]{64}$/.test(token)) throw unauthorized();
    const session = await this.models.Session.findOne({
      tokenHash: hashToken(token),
      expiresAt: { $gt: new Date() },
    });
    if (!session) throw unauthorized();
    const user = await this.models.User.findOne({
      _id: session.userId,
      isActive: true,
      authVersion: session.authVersion,
    });
    if (!user) throw unauthorized();
    return {
      user: toUserDTO(user),
      sessionId: session.id,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    };
  }

  async logout(context: AuthContext) {
    await this.connection.transaction(async (session) => {
      await this.models.Session.deleteOne(
        { _id: context.sessionId },
        { session },
      );
      await this.audit(
        'ACCOUNT_LOGOUT',
        context.user.id,
        context.user,
        session,
      );
    });
  }

  async forgotPassword(email: string): Promise<'sent' | 'ignored' | 'failed'> {
    const token = createToken();
    // A per-account cooldown prevents repeated requests from flooding email or invalidating links.
    const user = await this.models.User.findOneAndUpdate(
      {
        email,
        isActive: true,
        $or: [
          { lastResetRequestAt: null },
          { lastResetRequestAt: { $lt: new Date(Date.now() - 60_000) } },
        ],
      },
      {
        $set: {
          resetTokenHash: hashToken(token),
          resetExpiresAt: new Date(Date.now() + 30 * 60_000),
          lastResetRequestAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!user) return 'ignored';
    try {
      // Fragments are not sent in HTTP requests, referrers or server access logs.
      await this.mailer.sendReset({
        to: user.email,
        resetUrl: `${this.webOrigin}/reset-password#token=${token}`,
      });
      return 'sent';
    } catch {
      await this.models.User.updateOne(
        { _id: user._id, resetTokenHash: hashToken(token) },
        {
          $set: {
            resetTokenHash: null,
            resetExpiresAt: null,
            lastResetRequestAt: null,
          },
        },
      );
      // Same public response for known/unknown accounts and mail failures.
      // Delivery health is recorded without recipient details.
      return 'failed';
    }
  }

  async resetPassword(token: string, password: string) {
    const passwordHash = await hashPassword(password);
    await this.connection.transaction(async (session) => {
      const user = await this.models.User.findOneAndUpdate(
        {
          resetTokenHash: hashToken(token),
          resetExpiresAt: { $gt: new Date() },
          isActive: true,
        },
        {
          $set: { passwordHash, resetTokenHash: null, resetExpiresAt: null },
          $inc: { authVersion: 1 },
        },
        { returnDocument: 'after', session },
      );
      if (!user)
        throw new AppError(
          400,
          'INVALID_RESET_TOKEN',
          'This reset link is invalid or expired. Request a new one.',
        );
      await this.models.Session.deleteMany({ userId: user._id }, { session });
      await this.audit('PASSWORD_RESET', user.id, toUserDTO(user), session);
    });
  }

  async bootstrapAdmin(input: Registration) {
    const passwordHash = await hashPassword(input.password);
    try {
      return await this.connection.transaction(async (session) => {
        if (await this.models.User.exists({ role: 'ADMIN' }).session(session))
          throw new AppError(
            409,
            'ADMIN_EXISTS',
            'An administrator already exists.',
          );
        // A unique lock makes concurrent bootstrap attempts mutually exclusive.
        await this.models.Bootstrap.create([{ _id: 'first-admin' }], {
          session,
        });
        const [user] = await this.models.User.create(
          [
            {
              name: input.name,
              email: input.email,
              passwordHash,
              role: 'ADMIN',
            },
          ],
          { session },
        );
        if (!user) throw new Error('User insert failed');
        const dto = toUserDTO(user);
        await this.audit('ADMIN_BOOTSTRAPPED', dto.id, dto, session);
        return dto;
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new AppError(
          409,
          'BOOTSTRAP_UNAVAILABLE',
          'Administrator setup could not complete. Check for an existing account.',
        );
      throw error;
    }
  }

  async createAuthority(input: Registration, actor: UserDTO) {
    const passwordHash = await hashPassword(input.password);
    try {
      return await this.connection.transaction(async (session) => {
        const [user] = await this.models.User.create(
          [
            {
              name: input.name,
              email: input.email,
              passwordHash,
              role: 'AUTHORITY',
            },
          ],
          { session },
        );
        if (!user) throw new Error('User insert failed');
        await this.audit('AUTHORITY_CREATED', user.id, actor, session);
        return toUserDTO(user);
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new AppError(
          409,
          'ACCOUNT_UNAVAILABLE',
          'An account could not be created with these details.',
        );
      throw error;
    }
  }

  async setActive(id: string, isActive: boolean, actor: UserDTO) {
    if (id === actor.id)
      throw new AppError(
        409,
        'SELF_CHANGE_FORBIDDEN',
        'You cannot deactivate your own administrator account.',
      );
    return this.connection.transaction(async (session) => {
      const user = await this.models.User.findOneAndUpdate(
        { _id: id, role: { $ne: 'ADMIN' } },
        {
          $set: { isActive },
          $inc: { authVersion: 1 },
        },
        { returnDocument: 'after', session },
      );
      if (!user) throw new AppError(404, 'NOT_FOUND', 'Account not found.');
      await this.models.Session.deleteMany({ userId: user._id }, { session });
      await this.audit(
        isActive ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
        id,
        actor,
        session,
      );
      return toUserDTO(user);
    });
  }

  async listUsers(page: number, limit: number) {
    const [users, total] = await Promise.all([
      this.models.User.find()
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      this.models.User.countDocuments(),
    ]);
    return { data: users.map(toUserDTO), meta: { page, limit, total } };
  }
}

type UserRecord = InferSchemaType<
  ReturnType<typeof createAuthModels>['User']['schema']
> & { _id: { toString(): string } };
export function toUserDTO(user: UserRecord): UserDTO {
  return userSchema.parse({
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    departmentId: user.departmentId?.toString() ?? null,
    wardIds: user.wardIds.map((id) => id.toString()),
  });
}
export const unauthorized = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
function isDuplicate(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}
