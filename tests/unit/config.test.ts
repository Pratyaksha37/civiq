import { describe, expect, it } from 'vitest';
import {
  isAllowedOrigin,
  parseEnvironment,
} from '../../apps/api/src/config.js';

describe('environment validation', () => {
  it('permits local startup without a database', () => {
    expect(parseEnvironment({})).toMatchObject({
      PORT: 4000,
      MONGODB_URI: '',
      HOST: '127.0.0.1',
    });
  });
  it.each(['0', '-1', '65536', 'abc', '1.5'])(
    'rejects invalid port %s',
    (PORT) => {
      expect(() => parseEnvironment({ PORT })).toThrow('PORT');
    },
  );
  it.each([
    '*',
    'https://example.com/path',
    'https://example.com/',
    'file:///private',
    'https://user:secret@example.com',
  ])('rejects non-origin CORS configuration', (WEB_ORIGIN) => {
    expect(() => parseEnvironment({ WEB_ORIGIN })).toThrow('WEB_ORIGIN');
  });
  it('requires a database and HTTPS origin in production', () => {
    expect(() => parseEnvironment({ NODE_ENV: 'production' })).toThrow(
      'MONGODB_URI',
    );
    expect(() =>
      parseEnvironment({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1/civiq',
      }),
    ).toThrow('HTTPS');
    expect(
      parseEnvironment({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://db.example.com/civiq',
        WEB_ORIGIN: 'https://civiq.example.com',
        MAIL_MODE: 'smtp',
        SMTP_HOST: 'smtp.example.test',
        SMTP_USER: 'test',
        SMTP_PASSWORD: 'test-only',
        STORAGE_MODE: 's3',
        AWS_REGION: 'test-region',
        AWS_S3_BUCKET: 'test-bucket',
        MAIL_FROM: 'noreply@example.test',
      }).NODE_ENV,
    ).toBe('production');
  });
  it('does not reveal secret configuration values in errors', () => {
    try {
      parseEnvironment({ MONGODB_URI: 'invalid-secret-password' });
      expect.fail('Expected rejection');
    } catch (error) {
      expect(String(error)).toContain('MONGODB_URI');
      expect(String(error)).not.toContain('invalid-secret-password');
    }
  });
});

describe('isAllowedOrigin', () => {
  const dev = {
    NODE_ENV: 'development',
    WEB_ORIGIN: 'http://127.0.0.1:3000',
  } as const;
  const prod = {
    NODE_ENV: 'production',
    WEB_ORIGIN: 'https://civiq.example',
  } as const;

  it('accepts the configured origin', () => {
    expect(isAllowedOrigin(dev, 'http://127.0.0.1:3000')).toBe(true);
    expect(isAllowedOrigin(prod, 'https://civiq.example')).toBe(true);
  });
  it('accepts the other loopback name on the same port in development', () => {
    expect(isAllowedOrigin(dev, 'http://localhost:3000')).toBe(true);
  });
  it('rejects other ports, hosts, schemes and missing origins', () => {
    expect(isAllowedOrigin(dev, 'http://localhost:3001')).toBe(false);
    expect(isAllowedOrigin(dev, 'https://localhost:3000')).toBe(false);
    expect(isAllowedOrigin(dev, 'http://evil.example')).toBe(false);
    expect(isAllowedOrigin(dev, 'http://localhost:3000/path')).toBe(false);
    expect(isAllowedOrigin(dev, undefined)).toBe(false);
  });
  it('never accepts aliases in production', () => {
    const local = {
      NODE_ENV: 'production',
      WEB_ORIGIN: 'http://127.0.0.1:3000',
    } as const;
    expect(isAllowedOrigin(local, 'http://localhost:3000')).toBe(false);
  });
});
