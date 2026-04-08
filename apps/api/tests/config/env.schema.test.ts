import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.schema.js';

const BASE = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  API_URL: 'http://localhost:3000',
  APP_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  DB_DRIVER: 'prisma',
  DATABASE_URL: 'file:./dev.db',
  DB_PROVIDER: 'sqlite',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
  JWT_ACCESS_TTL_SECONDS: '900',
  SESSION_REFRESH_TTL_DAYS: '30',
  PASSWORD_MIN_LENGTH: '8',
  MAX_FAILED_LOGIN_ATTEMPTS: '5',
  LOCKOUT_MINUTES: '15',
  MAGIC_LINK_TTL_MINUTES: '15',
  PASSWORD_RESET_TTL_MINUTES: '30',
  EMAIL_VERIFICATION_TTL_HOURS: '24',
  INVITATION_TTL_DAYS: '7',
  EMAIL_DRIVER: 'console',
  EMAIL_FROM: 'nest-react-kit <no-reply@localhost>',
  EMAIL_APP_NAME: 'nest-react-kit',
};

describe('parseEnv', () => {
  it('parses a complete Prisma env', () => {
    const env = parseEnv(BASE);
    expect(env.DB_DRIVER).toBe('prisma');
    expect(env.DATABASE_URL).toBe('file:./dev.db');
    expect(env.API_PORT).toBe(3000);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
  });

  it('coerces numeric strings to numbers', () => {
    const env = parseEnv(BASE);
    expect(typeof env.API_PORT).toBe('number');
    expect(typeof env.SESSION_REFRESH_TTL_DAYS).toBe('number');
    expect(typeof env.MAX_FAILED_LOGIN_ATTEMPTS).toBe('number');
  });

  it('splits comma-separated CORS_ORIGINS and trims whitespace', () => {
    const env = parseEnv({
      ...BASE,
      CORS_ORIGINS: 'http://a.test, http://b.test ,http://c.test',
    });
    expect(env.CORS_ORIGINS).toEqual([
      'http://a.test',
      'http://b.test',
      'http://c.test',
    ]);
  });

  it('requires DATABASE_URL when DB_DRIVER is prisma', () => {
    const { DATABASE_URL: _omit, ...rest } = BASE;
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('requires MONGO_URL when DB_DRIVER is mongoose', () => {
    const { DATABASE_URL: _omit, ...rest } = BASE;
    expect(() =>
      parseEnv({ ...rest, DB_DRIVER: 'mongoose' }),
    ).toThrow(/MONGO_URL/);
  });

  it('accepts a complete Mongoose env', () => {
    const { DATABASE_URL: _omit, DB_PROVIDER: _omit2, ...rest } = BASE;
    const env = parseEnv({
      ...rest,
      DB_DRIVER: 'mongoose',
      MONGO_URL: 'mongodb://localhost:27017/nrk?replicaSet=rs0',
    });
    expect(env.DB_DRIVER).toBe('mongoose');
    expect(env.MONGO_URL).toBe('mongodb://localhost:27017/nrk?replicaSet=rs0');
  });

  it('requires SMTP_HOST when EMAIL_DRIVER is smtp', () => {
    expect(() =>
      parseEnv({ ...BASE, EMAIL_DRIVER: 'smtp' }),
    ).toThrow(/SMTP_HOST/);
  });

  it('accepts a complete smtp email env', () => {
    const env = parseEnv({
      ...BASE,
      EMAIL_DRIVER: 'smtp',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
    });
    expect(env.EMAIL_DRIVER).toBe('smtp');
    expect(env.SMTP_HOST).toBe('smtp.example.com');
    expect(env.SMTP_PORT).toBe(587);
    expect(env.SMTP_SECURE).toBe(false);
  });

  it('rejects a too-short JWT secret', () => {
    expect(() =>
      parseEnv({ ...BASE, JWT_ACCESS_SECRET: 'short' }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects invalid URLs', () => {
    expect(() =>
      parseEnv({ ...BASE, API_URL: 'not-a-url' }),
    ).toThrow(/API_URL/);
  });

  it('accepts EMAIL_FILE_DIR for file driver', () => {
    const env = parseEnv({
      ...BASE,
      EMAIL_DRIVER: 'file',
      EMAIL_FILE_DIR: '/tmp/nrk-e2e-emails',
    });
    expect(env.EMAIL_DRIVER).toBe('file');
    expect(env.EMAIL_FILE_DIR).toBe('/tmp/nrk-e2e-emails');
  });
});
