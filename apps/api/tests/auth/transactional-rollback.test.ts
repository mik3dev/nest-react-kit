/**
 * Transactional rollback smoke tests.
 *
 * These tests verify that multi-write use cases are wired correctly
 * end-to-end through the real HTTP API. The true rollback guarantee
 * (crash mid-cascade → nothing deleted) is proven at the driver level
 * by the UnitOfWork contract tests in packages/db-prisma and
 * packages/db-mongoose which exercise the real $transaction /
 * session.withTransaction rollback behaviour.
 *
 * Here we confirm:
 * 1. CreateOrganization commits both writes atomically (org + membership
 *    both visible after success).
 * 2. DeleteAccount wrong-password guard leaves account fully intact.
 * 3. ChangePassword wrong-password guard leaves session intact.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import {
  buildApiTestEnv,
  type ApiTestEnv,
} from '../helpers/build-api-test-env.js';
import {
  extractTokenFromEmail,
  waitForEmail,
} from '../helpers/read-email.js';

function extractCookies(setCookie: string[]): {
  csrfToken: string;
  rawCookie: string;
} {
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
  return { csrfToken, rawCookie };
}

async function registerVerifyLogin(
  app: ApiTestEnv['app'],
  emailsDir: string,
  email: string,
  password: string,
  name: string,
): Promise<{ userId: string; csrfToken: string; rawCookie: string }> {
  const server = app.getHttpServer();

  const reg = await request(server)
    .post('/auth/register')
    .send({ email, password, name });
  if (reg.status !== 201) throw new Error(`register failed: ${String(reg.status)} ${JSON.stringify(reg.body)}`);
  const userId = (reg.body.userId ?? reg.body.id) as string;

  const verifyEmail = await waitForEmail(
    emailsDir,
    (e) => e.to === email && e.subject.toLowerCase().includes('verify'),
  );
  const verifyToken = extractTokenFromEmail(verifyEmail.html);
  await request(server)
    .post('/auth/verify-email/confirm')
    .send({ token: verifyToken });

  const login = await request(server)
    .post('/auth/login')
    .send({ email, password });
  if (login.status !== 200) throw new Error(`login failed: ${String(login.status)}`);
  const cookies = extractCookies(login.headers['set-cookie'] as unknown as string[]);

  return { userId, ...cookies };
}

describe('E2E — transactional rollback smoke tests', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv({ emailDriver: 'file' });
  });

  afterAll(async () => {
    await env.teardown();
  });

  it(
    'CreateOrganization: both org and owner membership commit atomically',
    { timeout: 30_000 },
    async () => {
      const server = env.app.getHttpServer();
      const emailsDir = env.emailsDir!;

      const { csrfToken, rawCookie } = await registerVerifyLogin(
        env.app,
        emailsDir,
        'tx-org@example.com',
        'correct-horse',
        'TX Org User',
      );

      const createOrg = await request(server)
        .post('/organizations')
        .set('Cookie', rawCookie)
        .set('x-csrf-token', csrfToken)
        .send({ name: 'Atomic Corp' });
      expect(createOrg.status).toBe(201);

      const orgId = createOrg.body.organization?.id as string;
      expect(orgId).toBeTruthy();

      // Both org and membership must be visible (atomic commit)
      const members = await request(server)
        .get(`/organizations/${orgId}/members`)
        .set('Cookie', rawCookie)
        .set('x-csrf-token', csrfToken);
      expect(members.status).toBe(200);
      expect(members.body.members).toHaveLength(1);
      expect(members.body.members[0].role).toBe('owner');
    },
  );

  it(
    'DeleteAccount: wrong password leaves account fully intact',
    { timeout: 30_000 },
    async () => {
      const server = env.app.getHttpServer();
      const emailsDir = env.emailsDir!;

      const { userId, csrfToken, rawCookie } = await registerVerifyLogin(
        env.app,
        emailsDir,
        'tx-delete@example.com',
        'my-password-123',
        'TX Delete',
      );

      // Wrong password → 401, no partial deletes
      const del = await request(server)
        .delete('/me')
        .set('Cookie', rawCookie)
        .set('x-csrf-token', csrfToken)
        .send({ currentPassword: 'WRONG-PASSWORD' });
      expect(del.status).toBe(401);

      // Profile still accessible with the same session
      const profile = await request(server)
        .get('/me')
        .set('Cookie', rawCookie)
        .set('x-csrf-token', csrfToken);
      expect(profile.status).toBe(200);
      expect(profile.body.user?.id).toBe(userId);
    },
  );

  it(
    'ChangePassword: wrong current-password leaves session intact',
    { timeout: 30_000 },
    async () => {
      const server = env.app.getHttpServer();
      const emailsDir = env.emailsDir!;

      const { csrfToken, rawCookie } = await registerVerifyLogin(
        env.app,
        emailsDir,
        'tx-pw@example.com',
        'current-pass',
        'TX PW',
      );

      // Wrong current password → 401
      const changePw = await request(server)
        .post('/me/password')
        .set('Cookie', rawCookie)
        .set('x-csrf-token', csrfToken)
        .send({ currentPassword: 'WRONG', newPassword: 'new-pass-123' });
      expect(changePw.status).toBe(401);

      // Session still valid
      const profile = await request(server)
        .get('/me')
        .set('Cookie', rawCookie)
        .set('x-csrf-token', csrfToken);
      expect(profile.status).toBe(200);
    },
  );
});
