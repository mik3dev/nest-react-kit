import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import { buildApiTestEnv, type ApiTestEnv } from '../../helpers/build-api-test-env.js';

describe('AuthController — email flows', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv();
    await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'miguel@example.com',
        password: 'correct-horse',
        name: 'Miguel',
      })
      .expect(201);
  });

  afterAll(async () => {
    await env.teardown();
  });

  it('magic-link/request returns 202 and does not leak existence on unknown emails', async () => {
    const known = await request(env.app.getHttpServer())
      .post('/auth/magic-link/request')
      .send({ email: 'miguel@example.com' });
    expect(known.status).toBe(202);
    expect(known.body).toEqual({ ok: true });

    const unknown = await request(env.app.getHttpServer())
      .post('/auth/magic-link/request')
      .send({ email: 'nobody@example.com' });
    expect(unknown.status).toBe(202);
    expect(unknown.body).toEqual({ ok: true });
  });

  it('magic-link/consume rejects unknown tokens with 410 token_not_found', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/magic-link/consume')
      .send({ token: 'does-not-exist' });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('token_not_found');
  });

  it('verify-email/confirm rejects unknown tokens with 410 token_not_found', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/verify-email/confirm')
      .send({ token: 'does-not-exist' });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('token_not_found');
  });

  it('forgot-password succeeds silently for unknown emails', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/forgot-password')
      .send({ email: 'nobody@example.com' });
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ ok: true });
  });

  it('reset-password rejects unknown tokens with 410 token_not_found', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: 'does-not-exist', newPassword: 'brand-new-pw' });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('token_not_found');
  });

  it('reset-password rejects weak new passwords with 400 validation_failed', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: 'does-not-exist', newPassword: 'short' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('validation_failed');
  });
});
