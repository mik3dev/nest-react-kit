import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import {
  buildApiTestEnv,
  type ApiTestEnv,
} from '../../helpers/build-api-test-env.js';
import { extractTokenFromEmail, waitForEmail } from '../../helpers/read-email.js';

interface AuthCookies {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  rawCookie: string;
  raw: string[];
}

function extractCookies(setCookie: string[]): AuthCookies {
  const accessToken =
    setCookie.find((c) => c.startsWith('access_token='))?.split(';')[0] ?? '';
  const refreshToken =
    setCookie.find((c) => c.startsWith('refresh_token='))?.split(';')[0] ?? '';
  const csrfCookie =
    setCookie.find((c) => c.startsWith('csrf_token='))?.split(';')[0] ?? '';
  const csrfToken = csrfCookie.replace(/^csrf_token=/, '');
  const rawCookie = [accessToken, refreshToken, csrfCookie]
    .filter(Boolean)
    .join('; ');
  return { accessToken, refreshToken, csrfToken, rawCookie, raw: setCookie };
}

async function loginMiguel(env: ApiTestEnv): Promise<AuthCookies> {
  await request(env.app.getHttpServer())
    .post('/auth/register')
    .send({
      email: 'miguel@example.com',
      password: 'correct-horse',
      name: 'Miguel',
    })
    .expect(201);

  const response = await request(env.app.getHttpServer())
    .post('/auth/login')
    .send({
      email: 'miguel@example.com',
      password: 'correct-horse',
    })
    .expect(200);

  return extractCookies(response.headers['set-cookie'] as unknown as string[]);
}

describe('MeController', () => {
  let env: ApiTestEnv;
  let cookies: AuthCookies;

  beforeAll(async () => {
    env = await buildApiTestEnv({ emailDriver: 'file' });
    cookies = await loginMiguel(env);
  });

  afterAll(async () => {
    await env.teardown();
  });

  describe('GET /me', () => {
    it('returns the authenticated user + memberships + organizations', async () => {
      const response = await request(env.app.getHttpServer())
        .get('/me')
        .set('Cookie', [cookies.rawCookie]);

      expect(response.status).toBe(200);
      expect(response.body.user.email).toBe('miguel@example.com');
      expect(response.body.user.name).toBe('Miguel');
      expect(Array.isArray(response.body.memberships)).toBe(true);
      expect(response.body.memberships.length).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(response.body.organizations)).toBe(true);
      expect(response.body.currentOrganizationId).toBeTruthy();
    });

    it('rejects without a cookie (401)', async () => {
      const response = await request(env.app.getHttpServer()).get('/me');
      expect(response.status).toBe(401);
    });

    it('rejects with a tampered access token (401)', async () => {
      const response = await request(env.app.getHttpServer())
        .get('/me')
        .set('Cookie', ['access_token=not-a-jwt']);
      expect(response.status).toBe(401);
    });
  });

  describe('PATCH /me', () => {
    it('updates the user name', async () => {
      const response = await request(env.app.getHttpServer())
        .patch('/me')
        .set('Cookie', [cookies.rawCookie])
        .set('x-csrf-token', cookies.csrfToken)
        .send({ name: 'Miguel A.' });
      expect(response.status).toBe(200);
      expect(response.body.user.name).toBe('Miguel A.');
    });

    it('rejects empty name with 400 validation_failed', async () => {
      const response = await request(env.app.getHttpServer())
        .patch('/me')
        .set('Cookie', [cookies.rawCookie])
        .set('x-csrf-token', cookies.csrfToken)
        .send({ name: '' });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('validation_failed');
    });
  });

  describe('GET /me/sessions', () => {
    it('lists the current session with current=true', async () => {
      const response = await request(env.app.getHttpServer())
        .get('/me/sessions')
        .set('Cookie', [cookies.rawCookie]);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.sessions)).toBe(true);
      expect(response.body.sessions.length).toBeGreaterThanOrEqual(1);
      expect(response.body.sessions.some((s: { current: boolean }) => s.current)).toBe(true);
    });
  });

  describe('POST /me/verify-email/request', () => {
    it('returns 202 accepted', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/me/verify-email/request')
        .set('Cookie', [cookies.rawCookie])
        .set('x-csrf-token', cookies.csrfToken)
        .send({});
      expect(response.status).toBe(202);
      expect(response.body).toEqual({ ok: true });
    });
  });

  describe('POST /me/logout-all', () => {
    it('clears cookies and future requests fail with 401', async () => {
      // Use a fresh user for this test so we do not invalidate the
      // shared session used by other tests (even though this runs last,
      // we want to be explicit).
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'all-out@example.com',
          password: 'correct-horse',
          name: 'AllOut',
        })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'all-out@example.com',
          password: 'correct-horse',
        })
        .expect(200);

      const cookies2 = extractCookies(login.headers['set-cookie'] as unknown as string[]);

      const logoutResponse = await request(env.app.getHttpServer())
        .post('/me/logout-all')
        .set('Cookie', [cookies2.rawCookie])
        .set('x-csrf-token', cookies2.csrfToken)
        .send({});
      expect(logoutResponse.status).toBe(200);

      // Subsequent request with the same cookie should be 401 because the
      // session row was deleted from DB.
      const meAgain = await request(env.app.getHttpServer())
        .get('/me')
        .set('Cookie', [cookies2.accessToken]);
      expect(meAgain.status).toBe(401);
    });
  });

  describe('POST /me/email/change-request', () => {
    it('returns 202 when requesting email change with valid credentials', async () => {
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'emailchange@example.com', password: 'pw-12345678', name: 'EC' })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'emailchange@example.com', password: 'pw-12345678' })
        .expect(200);
      const ecCookies = extractCookies(login.headers['set-cookie'] as unknown as string[]);

      const response = await request(env.app.getHttpServer())
        .post('/me/email/change-request')
        .set('Cookie', [ecCookies.rawCookie])
        .set('x-csrf-token', ecCookies.csrfToken)
        .send({ newEmail: 'newec@example.com', currentPassword: 'pw-12345678' });
      expect(response.status).toBe(202);
      expect(response.body).toEqual({ ok: true });
    });

    it('returns 401 for wrong password', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/me/email/change-request')
        .set('Cookie', [cookies.rawCookie])
        .set('x-csrf-token', cookies.csrfToken)
        .send({ newEmail: 'other@example.com', currentPassword: 'wrong-pw' });
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('invalid_credentials');
    });

    it('returns 422 for same email', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/me/email/change-request')
        .set('Cookie', [cookies.rawCookie])
        .set('x-csrf-token', cookies.csrfToken)
        .send({ newEmail: 'miguel@example.com', currentPassword: 'correct-horse' });
      expect(response.status).toBe(422);
      expect(response.body.error).toBe('same_email');
    });

    it('returns 401 without a session', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/me/email/change-request')
        .send({ newEmail: 'x@x.com', currentPassword: 'correct-horse' });
      expect(response.status).toBe(401);
    });
  });

  describe('email change flow (POST /me/email/change-request + POST /auth/email/confirm-change)', () => {
    it(
      'happy path: request token → confirm → user email updated',
      async () => {
        // Register and login a fresh user
        await request(env.app.getHttpServer())
          .post('/auth/register')
          .send({ email: 'ecflow@example.com', password: 'pw-12345678', name: 'ECFlow' })
          .expect(201);
        const login = await request(env.app.getHttpServer())
          .post('/auth/login')
          .send({ email: 'ecflow@example.com', password: 'pw-12345678' })
          .expect(200);
        const ecCookies = extractCookies(login.headers['set-cookie'] as unknown as string[]);

        // Request email change
        await request(env.app.getHttpServer())
          .post('/me/email/change-request')
          .set('Cookie', [ecCookies.rawCookie])
          .set('x-csrf-token', ecCookies.csrfToken)
          .send({ newEmail: 'ecflow-new@example.com', currentPassword: 'pw-12345678' })
          .expect(202);

        // Read the token from the captured email
        const email = await waitForEmail(
          env.emailsDir!,
          (e) => e.to === 'ecflow-new@example.com',
        );
        const token = extractTokenFromEmail(email.html);

        // Confirm email change
        const confirm = await request(env.app.getHttpServer())
          .post('/auth/email/confirm-change')
          .send({ token });
        expect(confirm.status).toBe(200);
        expect(confirm.body).toEqual({ ok: true });

        // Original email should no longer work for login
        const oldLogin = await request(env.app.getHttpServer())
          .post('/auth/login')
          .send({ email: 'ecflow@example.com', password: 'pw-12345678' });
        expect(oldLogin.status).toBe(401);

        // New email works
        const newLogin = await request(env.app.getHttpServer())
          .post('/auth/login')
          .send({ email: 'ecflow-new@example.com', password: 'pw-12345678' });
        expect(newLogin.status).toBe(200);
      },
      20_000,
    );

    it('rejects invalid token with 410', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/auth/email/confirm-change')
        .send({ token: 'does-not-exist' });
      expect(response.status).toBe(410);
    });
  });

  describe('POST /me/password', () => {
    it('rejects with invalid_credentials when current password is wrong', async () => {
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'pwtest@example.com',
          password: 'original-pw',
          name: 'PW',
        })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'pwtest@example.com',
          password: 'original-pw',
        })
        .expect(200);

      const pwCookies = extractCookies(login.headers['set-cookie'] as unknown as string[]);

      const response = await request(env.app.getHttpServer())
        .post('/me/password')
        .set('Cookie', [pwCookies.rawCookie])
        .set('x-csrf-token', pwCookies.csrfToken)
        .send({ currentPassword: 'wrong', newPassword: 'brand-new-pw' });
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('invalid_credentials');
    });

    it('changes password successfully', async () => {
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'pw2@example.com',
          password: 'original-pw',
          name: 'PW2',
        })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'pw2@example.com',
          password: 'original-pw',
        })
        .expect(200);

      const pw2Cookies = extractCookies(login.headers['set-cookie'] as unknown as string[]);

      const response = await request(env.app.getHttpServer())
        .post('/me/password')
        .set('Cookie', [pw2Cookies.rawCookie])
        .set('x-csrf-token', pw2Cookies.csrfToken)
        .send({
          currentPassword: 'original-pw',
          newPassword: 'brand-new-pw-long',
        });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ok: true });

      // Verify the new password works.
      const reLogin = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'pw2@example.com',
          password: 'brand-new-pw-long',
        });
      expect(reLogin.status).toBe(200);
    });
  });

  describe('DELETE /me', () => {
    it('happy path: delete account — subsequent login fails', async () => {
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'delete-me@example.com', password: 'deletepw-1234', name: 'Deletable' })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'delete-me@example.com', password: 'deletepw-1234' })
        .expect(200);
      const delCookies = extractCookies(login.headers['set-cookie'] as unknown as string[]);

      const deleteRes = await request(env.app.getHttpServer())
        .delete('/me')
        .set('Cookie', [delCookies.rawCookie])
        .set('x-csrf-token', delCookies.csrfToken)
        .send({ currentPassword: 'deletepw-1234' });
      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body).toEqual({ ok: true });

      // Cookies should be cleared
      const setCookies = deleteRes.headers['set-cookie'] as unknown as string[];
      expect(setCookies.some((c: string) => c.includes('access_token=;'))).toBe(true);

      // Login should now fail
      const relogin = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'delete-me@example.com', password: 'deletepw-1234' });
      expect(relogin.status).toBe(401);
    });

    it('returns 401 for wrong password', async () => {
      const response = await request(env.app.getHttpServer())
        .delete('/me')
        .set('Cookie', [cookies.rawCookie])
        .set('x-csrf-token', cookies.csrfToken)
        .send({ currentPassword: 'wrong' });
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('invalid_credentials');
    });
  });
});
