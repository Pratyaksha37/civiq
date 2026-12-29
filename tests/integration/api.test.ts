import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../../apps/api/src/app.js';
import { parseEnvironment } from '../../apps/api/src/config.js';
import { createLogger } from '../../apps/api/src/lib/logger.js';
import { errorHandler } from '../../apps/api/src/lib/errors.js';
import { validateBody } from '../../apps/api/src/lib/validate.js';

const config = parseEnvironment({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
const makeApp = (isDatabaseReady = async () => false) =>
  createApp({ config, isDatabaseReady });

describe('API foundation', () => {
  it('reports liveness independently of MongoDB', async () => {
    const response = await request(makeApp()).get('/api/v1/health/live');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { status: 'alive' } });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-request-id']).toMatch(/^[\da-f-]{36}$/);
  });
  it('reports readiness only when a database check succeeds', async () => {
    const response = await request(makeApp(async () => true)).get(
      '/api/v1/health/ready',
    );
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { status: 'ready' } });
  });
  it('returns a safe, uncached readiness failure', async () => {
    const response = await request(makeApp()).get('/api/v1/health/ready');
    expect(response.status).toBe(503);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Service is not ready.' },
      requestId: response.headers['x-request-id'],
    });
  });
  it('returns a consistent 404 without echoing private query parameters', async () => {
    const response = await request(makeApp()).get(
      '/api/v1/missing?token=private',
    );
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(JSON.stringify(response.body)).not.toContain('private');
  });
  it('accepts only the configured browser origin', async () => {
    const app = makeApp();
    const allowed = await request(app)
      .get('/api/v1/health/live')
      .set('Origin', config.WEB_ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(
      config.WEB_ORIGIN,
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const denied = await request(app)
      .get('/api/v1/health/live')
      .set('Origin', 'https://attacker.example');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('handles browser preflight without bypassing the allowlist', async () => {
    const response = await request(makeApp())
      .options('/api/v1/issues')
      .set('Origin', config.WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');
    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      config.WEB_ORIGIN,
    );
  });
  it('adds security headers and hides the framework header', async () => {
    const response = await request(makeApp()).get('/api/v1/health/live');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
  it('rejects malformed JSON without echoing its contents', async () => {
    const response = await request(makeApp())
      .post('/api/v1/issues')
      .set('Content-Type', 'application/json')
      .send('{"secret": bad');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(response.body)).not.toContain('secret');
  });
  it('enforces request body limits', async () => {
    const response = await request(makeApp())
      .post('/api/v1/issues')
      .send({ description: 'x'.repeat(70_000) });
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
  it('rate limits repeated API requests', async () => {
    const app = makeApp();
    for (let i = 0; i < 120; i++)
      await request(app).get('/api/v1/health/live').expect(200);
    const response = await request(app).get('/api/v1/health/live');
    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
    expect(response.headers['retry-after']).toBeDefined();
  });
  it('does not trust a client-provided request ID', async () => {
    const response = await request(makeApp())
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'attacker-controlled');
    expect(response.headers['x-request-id']).not.toBe('attacker-controlled');
  });
  it('keeps request secrets and internal exception details out of logs and responses', async () => {
    const lines: string[] = [];
    const logger = createLogger(
      { LOG_LEVEL: 'info' },
      { write: (line) => lines.push(line) },
    );
    const app = createApp({
      config,
      logger,
      isDatabaseReady: async () => {
        throw new Error('mongodb://user:db-secret@private-host');
      },
    });
    const response = await request(app)
      .get('/api/v1/health/ready?token=query-secret')
      .set('Authorization', 'Bearer header-secret')
      .set('Cookie', 'session=cookie-secret');
    await request(app)
      .post('/api/v1/missing')
      .send({ password: 'body-secret' });
    logger.info(
      {
        password: 'direct-secret',
        req: {
          headers: { cookie: 'nested-secret' },
          body: { token: 'nested-token' },
        },
      },
      'Redaction check',
    );
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    const output = lines.join('') + JSON.stringify(response.body);
    for (const secret of [
      'db-secret',
      'private-host',
      'query-secret',
      'header-secret',
      'cookie-secret',
      'body-secret',
      'direct-secret',
      'nested-secret',
      'nested-token',
    ])
      expect(output).not.toContain(secret);
    expect(lines.join('')).toContain('Request failed');
    expect(lines.join('')).toContain('[REDACTED]');
  });
});

describe('reusable body validation', () => {
  function validationApp() {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.id = 'validation-test';
      next();
    });
    app.post(
      '/',
      validateBody(z.object({ count: z.number().int().min(1) }).strict()),
      (req, res) => {
        res.json({ data: req.body });
      },
    );
    app.use(errorHandler(createLogger(config)));
    return app;
  }
  it('returns field errors and rejects unknown fields', async () => {
    const response = await request(validationApp())
      .post('/')
      .send({ count: 0, role: 'ADMIN' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toContainEqual(
      expect.objectContaining({ path: 'count' }),
    );
  });
  it('passes validated input to the handler', async () => {
    const response = await request(validationApp())
      .post('/')
      .send({ count: 2 });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { count: 2 } });
  });
});
