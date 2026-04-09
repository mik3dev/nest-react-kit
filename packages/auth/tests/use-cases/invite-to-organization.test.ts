import { describe, expect, it } from 'vitest';
import {
  NotAMemberError,
  OrganizationNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { InviteToOrganization } from '../../src/use-cases/invite-to-organization.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlDays: 7,
};

async function setup() {
  const env = buildTestEnv();
  const inviter = await env.users.create({
    email: 'owner@example.com',
    hashedPassword: 'fake:pw',
    name: 'Owner',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: inviter.id,
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new InviteToOrganization(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      verificationTokens: env.verificationTokens,
      auditEvents: env.auditEvents,
    },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, inviter, org };
}

describe('InviteToOrganization', () => {
  it('mints an invitation token and sends an email', async () => {
    const { env, useCase, inviter, org } = await setup();
    await useCase.execute({
      actorUserId: inviter.id,
      organizationId: org.id,
      email: 'New@Example.COM',
      role: 'admin',
    });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('organization_invitation');
    expect(token.email).toBe('new@example.com');
    expect(token.organizationId).toBe(org.id);
    expect(token.metadata).toEqual({ role: 'admin', inviterUserId: inviter.id });
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      7 * 86_400_000,
    );

    expect(env.emails.sent).toHaveLength(1);
    const msg = env.emails.sent[0]!;
    expect(msg.to).toBe('new@example.com');
    expect(msg.html).toContain('https://app.test/accept-invitation?token=token_1');
    expect(msg.html).toContain('Acme');
  });

  it('allows admin actors to invite', async () => {
    const { env, useCase, org } = await setup();
    const admin = await env.users.create({
      email: 'admin@example.com',
      hashedPassword: 'fake:pw',
      name: 'Admin',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: admin.id,
      organizationId: org.id,
      role: 'admin',
    });

    await useCase.execute({
      actorUserId: admin.id,
      organizationId: org.id,
      email: 'x@example.com',
      role: 'member',
    });

    expect(env.verificationTokens.tokens.size).toBe(1);
  });

  it('rejects non-member actors', async () => {
    const { env, useCase, org } = await setup();
    const stranger = await env.users.create({
      email: 'stranger@example.com',
      hashedPassword: 'fake:pw',
      name: 'Stranger',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        actorUserId: stranger.id,
        organizationId: org.id,
        email: 'x@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects member actors that are not owner/admin', async () => {
    const { env, useCase, org } = await setup();
    const member = await env.users.create({
      email: 'member@example.com',
      hashedPassword: 'fake:pw',
      name: 'Member',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: member.id,
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({
        actorUserId: member.id,
        organizationId: org.id,
        email: 'x@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws OrganizationNotFoundError for unknown org', async () => {
    const { useCase, inviter } = await setup();
    await expect(
      useCase.execute({
        actorUserId: inviter.id,
        organizationId: 'nope',
        email: 'x@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});
