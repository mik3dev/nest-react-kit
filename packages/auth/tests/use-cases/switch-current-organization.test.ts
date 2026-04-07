import { describe, expect, it } from 'vitest';
import { NotAMemberError, SessionNotFoundError } from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { SwitchCurrentOrganization } from '../../src/use-cases/switch-current-organization.js';

async function seedSession(env: TestEnv, userId: string, orgId: string) {
  return env.sessions.create({
    userId,
    currentOrganizationId: orgId,
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
}

async function setup() {
  const env = buildTestEnv();
  const userId = 'u1';
  const org1 = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: true,
  });
  const org2 = await env.organizations.create({
    name: 'B',
    slug: 'b',
    isPersonal: false,
  });
  await env.memberships.create({
    userId,
    organizationId: org1.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId,
    organizationId: org2.id,
    role: 'admin',
  });
  const session = await seedSession(env, userId, org1.id);
  const useCase = new SwitchCurrentOrganization(
    { sessions: env.sessions, memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, userId, session, org1, org2 };
}

describe('SwitchCurrentOrganization', () => {
  it('updates session.currentOrganizationId for a valid membership', async () => {
    const { env, useCase, userId, session, org2 } = await setup();
    await useCase.execute({
      sessionId: session.id,
      userId,
      organizationId: org2.id,
    });
    const stored = await env.sessions.findById(session.id);
    expect(stored?.currentOrganizationId).toBe(org2.id);
  });

  it('throws SessionNotFoundError for an unknown session', async () => {
    const { useCase, userId, org2 } = await setup();
    await expect(
      useCase.execute({
        sessionId: 'nope',
        userId,
        organizationId: org2.id,
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws SessionNotFoundError when the session belongs to another user', async () => {
    const { env, useCase, userId, org2 } = await setup();
    const otherSession = await seedSession(env, 'u2', org2.id);
    await expect(
      useCase.execute({
        sessionId: otherSession.id,
        userId,
        organizationId: org2.id,
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws NotAMemberError when the user is not a member of the target org', async () => {
    const { env, useCase, userId, session } = await setup();
    const stranger = await env.organizations.create({
      name: 'X',
      slug: 'x',
      isPersonal: false,
    });
    await expect(
      useCase.execute({
        sessionId: session.id,
        userId,
        organizationId: stranger.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
