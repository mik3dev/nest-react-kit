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

interface Cookies {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  rawCookie: string;
}

function extractCookies(setCookie: string[]): Cookies {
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
  return { accessToken, refreshToken, csrfToken, rawCookie };
}

describe('E2E — full happy path', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv({ emailDriver: 'file' });
  });

  afterAll(async () => {
    await env.teardown();
  });

  it(
    'walks the full user journey register → verify → org → invite → api key → revoke → logout',
    async () => {
      const server = env.app.getHttpServer();
      const emailsDir = env.emailsDir!;

      // -----------------------------------------------------------
      // 1. User A registers.
      // -----------------------------------------------------------
      const registerA = await request(server)
        .post('/auth/register')
        .send({
          email: 'user-a@example.com',
          password: 'correct-horse',
          name: 'User A',
        });
      expect(registerA.status).toBe(201);
      expect(registerA.body.email).toBe('user-a@example.com');
      const userAId = registerA.body.userId as string;

      // -----------------------------------------------------------
      // 2. Read the verification email captured by FileEmailSender.
      // -----------------------------------------------------------
      const verifyEmail = await waitForEmail(
        emailsDir,
        (e) =>
          e.to === 'user-a@example.com' &&
          e.subject.toLowerCase().includes('verify'),
      );
      const verifyToken = extractTokenFromEmail(verifyEmail.html);
      expect(verifyToken.length).toBeGreaterThan(10);

      // -----------------------------------------------------------
      // 3. Confirm the email verification.
      // -----------------------------------------------------------
      const verify = await request(server)
        .post('/auth/verify-email/confirm')
        .send({ token: verifyToken });
      expect(verify.status).toBe(200);
      expect(verify.body).toEqual({ ok: true });

      // -----------------------------------------------------------
      // 4. User A logs in. Capture cookies.
      // -----------------------------------------------------------
      const loginA = await request(server)
        .post('/auth/login')
        .send({ email: 'user-a@example.com', password: 'correct-horse' });
      expect(loginA.status).toBe(200);
      const cookiesA = extractCookies(
        loginA.headers['set-cookie'] as unknown as string[],
      );
      expect(cookiesA.accessToken).toBeTruthy();
      expect(cookiesA.csrfToken).toBeTruthy();

      // -----------------------------------------------------------
      // 5. User A creates an organization "Acme Corp".
      // -----------------------------------------------------------
      const createOrg = await request(server)
        .post('/organizations')
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({ name: 'Acme Corp' });
      expect(createOrg.status).toBe(201);
      const orgId = createOrg.body.organization.id as string;
      expect(createOrg.body.organization.slug).toBe('acme-corp');

      // -----------------------------------------------------------
      // 6. User A invites user-b@example.com to the org as admin.
      // -----------------------------------------------------------
      const invite = await request(server)
        .post(`/organizations/${orgId}/invitations`)
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({ email: 'user-b@example.com', role: 'admin' });
      expect(invite.status).toBe(202);

      // -----------------------------------------------------------
      // 7. Read the invitation email captured by FileEmailSender.
      // -----------------------------------------------------------
      const inviteEmail = await waitForEmail(
        emailsDir,
        (e) =>
          e.to === 'user-b@example.com' &&
          e.subject.toLowerCase().includes('invited'),
      );
      const inviteToken = extractTokenFromEmail(inviteEmail.html);

      // -----------------------------------------------------------
      // 8. User B accepts the invitation in register mode
      //    (creates the user + membership atomically).
      // -----------------------------------------------------------
      const accept = await request(server)
        .post('/auth/invitations/accept')
        .send({
          tokenPlain: inviteToken,
          mode: 'register',
          name: 'User B',
          password: 'correct-horse',
        });
      expect(accept.status).toBe(200);
      expect(accept.body.ok).toBe(true);
      const userBId = accept.body.userId as string;

      // -----------------------------------------------------------
      // 9. User B logs in and should see Acme Corp in /me.
      // -----------------------------------------------------------
      const loginB = await request(server)
        .post('/auth/login')
        .send({ email: 'user-b@example.com', password: 'correct-horse' });
      expect(loginB.status).toBe(200);
      const cookiesB = extractCookies(
        loginB.headers['set-cookie'] as unknown as string[],
      );

      const meB = await request(server)
        .get('/me')
        .set('Cookie', [cookiesB.rawCookie]);
      expect(meB.status).toBe(200);
      expect(meB.body.user.id).toBe(userBId);
      const orgSlugs = (meB.body.organizations as Array<{ slug: string }>).map(
        (o) => o.slug,
      );
      expect(orgSlugs).toContain('acme-corp');

      // -----------------------------------------------------------
      // 10. User A issues an API key scoped to organization:read.
      // -----------------------------------------------------------
      const issueKey = await request(server)
        .post(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({
          name: 'E2E key',
          scopes: ['organization:read'],
          ipAllowlist: [],
        });
      expect(issueKey.status).toBe(201);
      const plainKey = issueKey.body.plainKey as string;
      const apiKeyId = issueKey.body.apiKey.id as string;
      expect(plainKey).toMatch(/^nrk_live_/);

      // -----------------------------------------------------------
      // 11. Verify the API key authenticates. We expect a 403
      //     response body "User session required" because the
      //     /organizations/:id handler rejects api_key principals,
      //     but getting past authentication proves the key works.
      // -----------------------------------------------------------
      const apiKeyCall = await request(server)
        .get(`/organizations/${orgId}`)
        .set('Authorization', `Bearer ${plainKey}`);
      // Either 403 (forbidden because controller requires user) or 200
      // (if the controller were to support api keys). Both are NOT 401,
      // which would indicate authentication failure.
      expect(apiKeyCall.status).not.toBe(401);
      expect([200, 403]).toContain(apiKeyCall.status);

      // -----------------------------------------------------------
      // 12. User A revokes the API key.
      // -----------------------------------------------------------
      const revoke = await request(server)
        .delete(`/organizations/${orgId}/api-keys/${apiKeyId}`)
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken);
      expect(revoke.status).toBe(200);

      // -----------------------------------------------------------
      // 13. The revoked key should now be rejected with 401.
      // -----------------------------------------------------------
      const revokedCall = await request(server)
        .get(`/organizations/${orgId}`)
        .set('Authorization', `Bearer ${plainKey}`);
      expect(revokedCall.status).toBe(401);
      expect(revokedCall.body.error).toBe('api_key_revoked');

      // -----------------------------------------------------------
      // 14. User A logs out all sessions.
      // -----------------------------------------------------------
      const logoutAll = await request(server)
        .post('/me/logout-all')
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({});
      expect(logoutAll.status).toBe(200);

      // -----------------------------------------------------------
      // 15. A future call with user A's old cookie should be 401.
      // -----------------------------------------------------------
      const staleMe = await request(server)
        .get('/me')
        .set('Cookie', [cookiesA.rawCookie]);
      expect(staleMe.status).toBe(401);

      // -----------------------------------------------------------
      // Basic sanity: user A and user B have different ids.
      // -----------------------------------------------------------
      expect(userAId).not.toBe(userBId);
    },
    30_000, // generous timeout because we spin up a full app and poll files
  );
});
