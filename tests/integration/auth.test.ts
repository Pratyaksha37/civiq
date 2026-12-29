import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { Database } from '../../apps/api/src/lib/database.js';
import { AuthService } from '../../apps/api/src/modules/auth/service.js';
import {
  hashToken,
  verifyPassword,
} from '../../apps/api/src/modules/auth/crypto.js';
import type { ResetMail } from '../../apps/api/src/modules/auth/mailer.js';
import { createApp } from '../../apps/api/src/app.js';
import { parseEnvironment } from '../../apps/api/src/config.js';
import { registerSchema } from '@civiq/shared';

const password = 'test-only long passphrase 823';
const origin = 'http://127.0.0.1:3000';
const headers = { Origin: origin, 'X-Civiq-Request': '1' };

describe('identity and access against real MongoDB', () => {
  let replica: MongoMemoryReplSet;
  const database = new Database();
  let auth: AuthService;
  let app: ReturnType<typeof createApp>;
  const sent: ResetMail[] = [];
  let mailFails = false;
  let serial = 0;
  const identity = () =>
    registerSchema.parse({
      name: 'Test Citizen',
      email: `citizen${++serial}@example.test`,
      password,
    });
  const post = (path: string, body: object) =>
    request(app).post(`/api/v1/${path}`).set(headers).send(body);
  const cookie = (response: request.Response) => {
    const values = response.headers['set-cookie'] as string[] | undefined;
    return values?.[0]?.split(';')[0] ?? '';
  };
  async function citizen() {
    const input = identity();
    await auth.register(input);
    const result = await post('auth/login', inputWithoutName(input));
    return {
      input,
      response: result,
      cookie: cookie(result),
      csrf: String(result.body.data.csrfToken),
    };
  }
  beforeAll(async () => {
    replica = await MongoMemoryReplSet.create({
      binary: {
        downloadDir: fileURLToPath(
          new URL('../../.cache/mongodb', import.meta.url),
        ),
      },
      replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
    });
    await database.connect(replica.getUri('auth_test'));
    auth = new AuthService(
      database.connection,
      {
        async sendReset(mail) {
          if (mailFails) throw new Error('private recipient/provider failure');
          sent.push(mail);
        },
      },
      origin,
    );
    await auth.initialize();
  });
  beforeEach(() => {
    app = createApp({
      config: parseEnvironment({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        WEB_ORIGIN: origin,
      }),
      auth,
      isDatabaseReady: () => database.isReady(),
    });
  });
  afterAll(async () => {
    await database.disconnect();
    await replica?.stop();
  });

  it('normalizes email, hashes the password, creates an audit event and exposes an allowlisted citizen DTO', async () => {
    const input = identity();
    const response = await post('auth/register', {
      ...input,
      email: `  ${input.email.toUpperCase()}  `,
    });
    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe('CITIZEN');
    expect(response.body.data.user.email).toBe(input.email);
    expect(Object.keys(response.body.data.user).sort()).toEqual(
      [
        'departmentId',
        'email',
        'id',
        'isActive',
        'name',
        'role',
        'wardIds',
      ].sort(),
    );
    const user = await auth.models.User.findOne({ email: input.email });
    expect(user?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(user!.passwordHash, password)).toBe(true);
    expect(
      await auth.models.AuditEvent.countDocuments({
        action: 'ACCOUNT_REGISTERED',
        resourceId: user!._id,
      }),
    ).toBe(1);
  });
  it('rejects role injection and duplicate accounts', async () => {
    const input = identity();
    expect(
      (await post('auth/register', { ...input, role: 'ADMIN' })).status,
    ).toBe(400);
    expect(await auth.models.User.exists({ email: input.email })).toBeNull();
    await post('auth/register', input).expect(201);
    await post('auth/register', input).expect(409);
  });
  it('rejects weak passwords and NoSQL operator inputs', async () => {
    await post('auth/register', { ...identity(), password: 'short' }).expect(
      400,
    );
    await post('auth/login', { email: { $ne: null }, password }).expect(400);
  });
  it('uses generic errors for unknown accounts and wrong passwords', async () => {
    const input = identity();
    await auth.register(input);
    const unknown = await post('auth/login', {
      email: 'missing@example.test',
      password,
    });
    const wrong = await post('auth/login', {
      email: input.email,
      password: 'incorrect passphrase',
    });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error).toEqual(wrong.body.error);
    expect(unknown.headers['set-cookie']).toBeUndefined();
  });
  it('sets an httpOnly cookie, stores only its hash, and returns the current session', async () => {
    const result = await citizen();
    expect(result.response.status).toBe(200);
    const setCookie = String(result.response.headers['set-cookie']);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    const token = result.cookie.split('=')[1]!;
    const stored = await auth.models.Session.findOne({
      tokenHash: hashToken(token),
    });
    expect(stored).not.toBeNull();
    expect(JSON.stringify(stored)).not.toContain(token);
    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', result.cookie);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(result.input.email);
    expect(me.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
  });
  it('sets Secure and __Host cookie protection in production', async () => {
    const input = identity();
    await auth.register(input);
    const productionConfig = parseEnvironment({
      NODE_ENV: 'production',
      LOG_LEVEL: 'silent',
      WEB_ORIGIN: 'https://civiq.example.test',
      MONGODB_URI: 'mongodb://127.0.0.1/civiq',
      MAIL_MODE: 'smtp',
      SMTP_HOST: 'smtp.example.test',
      SMTP_USER: 'test',
      SMTP_PASSWORD: 'test-only',
      STORAGE_MODE: 's3',
      AWS_REGION: 'test-region',
      AWS_S3_BUCKET: 'test-bucket',
    });
    const productionApp = createApp({
      config: productionConfig,
      auth,
      isDatabaseReady: () => database.isReady(),
    });
    const response = await request(productionApp)
      .post('/api/v1/auth/login')
      .set('Origin', productionConfig.WEB_ORIGIN)
      .set('X-Civiq-Request', '1')
      .send(inputWithoutName(input))
      .expect(200);
    expect(String(response.headers['set-cookie'])).toMatch(
      /__Host-civiq_session=.*; Path=\/; HttpOnly; Secure; SameSite=Lax/,
    );
    expect(String(response.headers['set-cookie'])).not.toContain('Domain=');
  });
  it('rotates an existing session on successful login', async () => {
    const result = await citizen();
    const login = await post('auth/login', inputWithoutName(result.input)).set(
      'Cookie',
      result.cookie,
    );
    expect(cookie(login)).not.toBe(result.cookie);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', result.cookie)
      .expect(401);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', cookie(login))
      .expect(200);
  });
  it('requires authentication and rejects forged or expired session tokens', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `civiq_session=${'a'.repeat(64)}`)
      .expect(401);
    const result = await citizen();
    await auth.models.Session.updateOne(
      { tokenHash: hashToken(result.cookie.split('=')[1]!) },
      { $set: { expiresAt: new Date(0) } },
    );
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', result.cookie)
      .expect(401);
  });
  it('requires Origin, JSON custom header and a per-session CSRF token on logout', async () => {
    const result = await citizen();
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', result.cookie)
      .send({})
      .expect(403);
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', result.cookie)
      .send({})
      .expect(403);
    await post('auth/logout', {}).set('Cookie', result.cookie).expect(403);
    await post('auth/logout', {})
      .set('Cookie', result.cookie)
      .set('X-CSRF-Token', 'forged')
      .expect(403);
    const logout = await post('auth/logout', {})
      .set('Cookie', result.cookie)
      .set('X-CSRF-Token', result.csrf)
      .expect(200);
    expect(String(logout.headers['set-cookie'])).toContain('Max-Age=0');
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', result.cookie)
      .expect(401);
  });
  it('blocks cross-origin login and form submissions', async () => {
    await post('auth/login', { email: 'missing@example.test', password })
      .set('Origin', 'https://attacker.example')
      .expect(403);
    await request(app)
      .post('/api/v1/auth/login')
      .set(headers)
      .type('form')
      .send({ email: 'missing@example.test', password })
      .expect(415);
  });
  it('returns the same recovery response for known and unknown email', async () => {
    const input = identity();
    await auth.register(input);
    const known = await post('auth/forgot-password', {
      email: input.email,
    }).expect(200);
    const unknown = await post('auth/forgot-password', {
      email: 'unknown@example.test',
    }).expect(200);
    expect(known.body).toEqual(unknown.body);
    expect(sent.at(-1)?.to).toBe(input.email);
    const raw = new URL(sent.at(-1)!.resetUrl).hash.split('=')[1]!;
    const stored = await auth.models.User.findOne({ email: input.email });
    expect(stored?.resetTokenHash).toBe(hashToken(raw));
    expect(JSON.stringify(known.body)).not.toContain(raw);
    expect(new URL(sent.at(-1)!.resetUrl).search).toBe('');
  });
  it('makes reset links single-use, revokes all sessions and accepts only the new password', async () => {
    const result = await citizen();
    await auth.forgotPassword(result.input.email);
    const token = new URL(sent.at(-1)!.resetUrl).hash.split('=')[1]!;
    const newPassword = 'a different long passphrase';
    await post('auth/reset-password', { token, password: newPassword }).expect(
      200,
    );
    await post('auth/reset-password', { token, password: newPassword }).expect(
      400,
    );
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', result.cookie)
      .expect(401);
    await expect(
      auth.login(result.input.email, password),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(
      auth.login(result.input.email, newPassword),
    ).resolves.toHaveProperty('token');
  });
  it('rejects expired reset links and concurrent attempts to reuse the same link', async () => {
    const expired = await citizen();
    await auth.forgotPassword(expired.input.email);
    const stale = new URL(sent.at(-1)!.resetUrl).hash.split('=')[1]!;
    await auth.models.User.updateOne(
      { email: expired.input.email },
      { $set: { resetExpiresAt: new Date(0) } },
    );
    await expect(auth.resetPassword(stale, password)).rejects.toMatchObject({
      code: 'INVALID_RESET_TOKEN',
    });
    const input = identity();
    await auth.register(input);
    await auth.forgotPassword(input.email);
    const token = new URL(sent.at(-1)!.resetUrl).hash.split('=')[1]!;
    const attempts = await Promise.allSettled([
      auth.resetPassword(token, 'new concurrent password one'),
      auth.resetPassword(token, 'new concurrent password two'),
    ]);
    expect(
      attempts.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
  });
  it('does not flood a single account with reset emails', async () => {
    const input = identity();
    await auth.register(input);
    const count = sent.length;
    await auth.forgotPassword(input.email);
    await auth.forgotPassword(input.email);
    expect(sent.length).toBe(count + 1);
  });
  it('clears a reset token on mail failure without revealing account existence', async () => {
    const input = identity();
    await auth.register(input);
    mailFails = true;
    try {
      expect(await auth.forgotPassword(input.email)).toBe('failed');
    } finally {
      mailFails = false;
    }
    const user = await auth.models.User.findOne({ email: input.email });
    expect(user?.resetTokenHash).toBeNull();
  });
  it('allows one admin bootstrap, enforces admin permissions, and creates unscoped authority accounts', async () => {
    const adminInput = {
      name: 'Test Administrator',
      email: 'admin@example.test',
      password,
    };
    const admin = await auth.bootstrapAdmin(adminInput);
    await expect(
      auth.bootstrapAdmin({
        ...adminInput,
        email: 'second-admin@example.test',
      }),
    ).rejects.toMatchObject({ code: 'ADMIN_EXISTS' });
    const loggedIn = await auth.login(adminInput.email, password);
    const adminCookie = `civiq_session=${loggedIn.token}`;
    const normal = await citizen();
    await request(app)
      .get('/api/v1/admin/users')
      .set('Cookie', normal.cookie)
      .expect(403);
    await post('admin/users', identity())
      .set('Cookie', normal.cookie)
      .set('X-CSRF-Token', normal.csrf)
      .expect(403);
    const authorityInput = identity();
    const created = await post('admin/users', authorityInput)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', loggedIn.csrfToken)
      .expect(201);
    expect(created.body.data.user).toMatchObject({
      role: 'AUTHORITY',
      departmentId: null,
      wardIds: [],
    });
    const staff = await auth.login(authorityInput.email, password);
    await request(app)
      .get('/api/v1/admin/users')
      .set('Cookie', `civiq_session=${staff.token}`)
      .expect(403);
    const access = await request(app)
      .get('/api/v1/authority/access')
      .set('Cookie', `civiq_session=${staff.token}`)
      .expect(200);
    expect(access.body.data.hasAssignedScope).toBe(false);
    await request(app)
      .get('/api/v1/authority/access')
      .set('Cookie', normal.cookie)
      .expect(403);
    const list = await request(app)
      .get('/api/v1/admin/users?limit=2&page=1')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.meta.total).toBeGreaterThan(2);
    expect(JSON.stringify(list.body)).not.toMatch(
      /passwordHash|resetTokenHash|csrfToken|authVersion/,
    );
    await request(app)
      .patch(`/api/v1/admin/users/${admin.id}`)
      .set(headers)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', loggedIn.csrfToken)
      .send({ isActive: false })
      .expect(409);
    await request(app)
      .patch(`/api/v1/admin/users/${created.body.data.user.id}`)
      .set(headers)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', loggedIn.csrfToken)
      .send({ isActive: false })
      .expect(200);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `civiq_session=${staff.token}`)
      .expect(401);
    await expect(
      auth.login(authorityInput.email, password),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await request(app)
      .patch(`/api/v1/admin/users/${created.body.data.user.id}`)
      .set(headers)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', loggedIn.csrfToken)
      .send({ isActive: true })
      .expect(200);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `civiq_session=${staff.token}`)
      .expect(401);
  });
  it('rate limits repeated login attempts', async () => {
    const limited = createApp({
      config: parseEnvironment({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
      auth,
      isDatabaseReady: () => database.isReady(),
    });
    for (let i = 0; i < 10; i++)
      await request(limited)
        .post('/api/v1/auth/login')
        .set(headers)
        .send({ email: 'missing@example.test', password })
        .expect(401);
    await request(limited)
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ email: 'missing@example.test', password })
      .expect(429);
  });
});

function inputWithoutName(input: { email: string; password: string }) {
  return { email: input.email, password: input.password };
}
