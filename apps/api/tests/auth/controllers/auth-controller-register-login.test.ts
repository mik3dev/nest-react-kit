import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import { buildApiTestEnv, type ApiTestEnv } from '../../helpers/build-api-test-env.js';

describe('AuthController — register + login + logout', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv();
  }, 30_000);

  afterAll(async () => {
    await env.teardown();
  });

  it('registers a new user and returns its id + email', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'miguel@example.com',
        password: 'correct-horse',
        name: 'Miguel',
      });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      email: 'miguel@example.com',
      userId: expect.any(String),
    });
  });

  it('rejects a duplicate email registration with 409', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'miguel@example.com',
        password: 'other-password',
        name: 'Another',
      });
    expect(response.status).toBe(409);
    expect(response.body.error).toBe('email_already_registered');
  });

  it('rejects invalid register payload with 400 validation_failed', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'not-email', password: 'x', name: '' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('validation_failed');
    expect(Array.isArray(response.body.details)).toBe(true);
  });

  it('logs in and sets cookies', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'miguel@example.com',
        password: 'correct-horse',
      });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    const setCookie = response.headers['set-cookie'] as unknown as string[];
    expect(Array.isArray(setCookie)).toBe(true);
    expect(setCookie.some((c) => c.startsWith('access_token='))).toBe(true);
    expect(setCookie.some((c) => c.startsWith('refresh_token='))).toBe(true);
  });

  it('rejects login with wrong password (401 invalid_credentials)', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'miguel@example.com', password: 'wrong' });
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('invalid_credentials');
  });

  it('logs out (clears cookies) idempotently', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/logout')
      .send({});
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    const setCookie = response.headers['set-cookie'] as unknown as string[];
    expect(Array.isArray(setCookie)).toBe(true);
    // Clear cookies set maxAge=0 → the cookie header contains Max-Age=0
    expect(setCookie.some((c) => /access_token=/.test(c))).toBe(true);
    expect(setCookie.some((c) => /refresh_token=/.test(c))).toBe(true);
  });
});
