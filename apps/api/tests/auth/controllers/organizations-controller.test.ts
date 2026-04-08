import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import {
  buildApiTestEnv,
  type ApiTestEnv,
} from '../../helpers/build-api-test-env.js';

interface Cookies {
  accessToken: string;
}

function extractAccessCookie(setCookie: string[]): string {
  return setCookie.find((c) => c.startsWith('access_token='))?.split(';')[0] ?? '';
}

async function registerAndLogin(
  env: ApiTestEnv,
  email: string,
  name: string,
): Promise<Cookies> {
  await request(env.app.getHttpServer())
    .post('/auth/register')
    .send({ email, password: 'correct-horse', name })
    .expect(201);
  const login = await request(env.app.getHttpServer())
    .post('/auth/login')
    .send({ email, password: 'correct-horse' })
    .expect(200);
  return {
    accessToken: extractAccessCookie(login.headers['set-cookie'] as string[]),
  };
}

describe('Organization controllers — full flow', () => {
  let env: ApiTestEnv;
  let owner: Cookies;
  let other: Cookies;
  let orgId: string;

  beforeAll(async () => {
    env = await buildApiTestEnv();
    owner = await registerAndLogin(env, 'owner@example.com', 'Owner');
    other = await registerAndLogin(env, 'other@example.com', 'Other');

    const create = await request(env.app.getHttpServer())
      .post('/organizations')
      .set('Cookie', [owner.accessToken])
      .send({ name: 'Acme' })
      .expect(201);
    orgId = create.body.organization.id;
  });

  afterAll(async () => {
    await env.teardown();
  });

  describe('POST /organizations', () => {
    it('rejects without auth', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/organizations')
        .send({ name: 'Nope' });
      expect(response.status).toBe(401);
    });

    it('rejects empty name (400 validation_failed)', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/organizations')
        .set('Cookie', [owner.accessToken])
        .send({ name: '' });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('validation_failed');
    });
  });

  describe('GET /organizations/:id', () => {
    it('returns the organization for a member', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(response.body.organization.slug).toBe('acme');
      expect(response.body.membership.role).toBe('owner');
    });

    it('returns 403 not_a_member for non-members', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}`)
        .set('Cookie', [other.accessToken]);
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('not_a_member');
    });
  });

  describe('POST /organizations/:id/api-keys', () => {
    it('issues an API key and returns the plain secret once', async () => {
      const response = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [owner.accessToken])
        .send({
          name: 'Backend',
          scopes: ['orders:read'],
          ipAllowlist: [],
        });
      expect(response.status).toBe(201);
      expect(response.body.apiKey.name).toBe('Backend');
      expect(response.body.plainKey).toMatch(/^nrk_live_/);
    });
  });

  describe('GET /organizations/:id/api-keys', () => {
    it('lists the created keys', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.apiKeys)).toBe(true);
      expect(response.body.apiKeys.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('POST /organizations/:id/invitations', () => {
    it('creates an invitation (202)', async () => {
      const response = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/invitations`)
        .set('Cookie', [owner.accessToken])
        .send({ email: 'other@example.com', role: 'admin' });
      expect(response.status).toBe(202);
      expect(response.body).toEqual({ ok: true });
    });

    it('rejects non-owner/admin actors (not_a_member)', async () => {
      const response = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/invitations`)
        .set('Cookie', [other.accessToken])
        .send({ email: 'someone@example.com', role: 'member' });
      // Other user is not a member of orgId → use case throws NotAMemberError → 403
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('not_a_member');
    });
  });

  describe('GET /organizations/:id/members', () => {
    it('lists the members for the owner', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}/members`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.memberships)).toBe(true);
      expect(response.body.memberships.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('DELETE /organizations/:id/api-keys/:keyId', () => {
    it('revokes an api key', async () => {
      const create = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [owner.accessToken])
        .send({ name: 'Temp', scopes: [] });
      const keyId = create.body.apiKey.id;

      const response = await request(env.app.getHttpServer())
        .delete(`/organizations/${orgId}/api-keys/${keyId}`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ok: true });
    });
  });

  describe('POST /auth/invitations/accept — unknown token', () => {
    it('returns 410 token_not_found', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/auth/invitations/accept')
        .send({ tokenPlain: 'does-not-exist', mode: 'existing-user' });
      expect(response.status).toBe(410);
      expect(response.body.error).toBe('token_not_found');
    });
  });
});
