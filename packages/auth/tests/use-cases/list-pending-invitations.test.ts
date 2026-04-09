import { describe, expect, it } from 'vitest';
import { InsufficientPermissionsError, NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListPendingInvitations } from '../../src/use-cases/list-pending-invitations.js';

async function setup(now = new Date('2026-04-07T12:00:00.000Z')) {
  const env = buildTestEnv({ now });
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });

  const owner = await env.users.create({
    email: 'owner@example.com',
    name: 'Owner',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const admin = await env.users.create({
    email: 'admin@example.com',
    name: 'Admin',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const member = await env.users.create({
    email: 'member@example.com',
    name: 'Member',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });

  await env.memberships.create({ userId: owner.id, organizationId: org.id, role: 'owner' });
  await env.memberships.create({ userId: admin.id, organizationId: org.id, role: 'admin' });
  await env.memberships.create({ userId: member.id, organizationId: org.id, role: 'member' });

  const useCase = new ListPendingInvitations(
    { memberships: env.memberships, verificationTokens: env.verificationTokens },
    { clock: env.clock },
    {} as Record<string, never>,
  );

  return { env, org, owner, admin, member, useCase, now };
}

describe('ListPendingInvitations', () => {
  it('owner sees pending invitations with email and role from metadata', async () => {
    const { useCase, org, owner, env, now } = await setup();
    await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-1',
      userId: null,
      email: 'alice@example.com',
      organizationId: org.id,
      metadata: { role: 'admin', inviterUserId: owner.id },
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    const result = await useCase.execute({
      actorUserId: owner.id,
      organizationId: org.id,
    });

    expect(result.invitations).toHaveLength(1);
    expect(result.invitations[0]!.email).toBe('alice@example.com');
    expect(result.invitations[0]!.role).toBe('admin');
    expect(result.invitations[0]!.inviterUserId).toBe(owner.id);
  });

  it('admin sees pending invitations', async () => {
    const { useCase, org, admin, env, now } = await setup();
    await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-2',
      userId: null,
      email: 'bob@example.com',
      organizationId: org.id,
      metadata: { role: 'member', inviterUserId: admin.id },
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    const result = await useCase.execute({
      actorUserId: admin.id,
      organizationId: org.id,
    });

    expect(result.invitations).toHaveLength(1);
    expect(result.invitations[0]!.email).toBe('bob@example.com');
  });

  it('member throws InsufficientPermissionsError', async () => {
    const { useCase, org, member } = await setup();
    await expect(
      useCase.execute({ actorUserId: member.id, organizationId: org.id }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });

  it('non-member throws NotAMemberError', async () => {
    const { useCase, org, env } = await setup();
    const stranger = await env.users.create({
      email: 'stranger@example.com',
      name: 'Stranger',
      passwordHash: 'hash',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({ actorUserId: stranger.id, organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('omits tokens with null email', async () => {
    const { useCase, org, owner, env, now } = await setup();
    await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-null-email',
      userId: null,
      email: null,
      organizationId: org.id,
      metadata: { role: 'member' },
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    const result = await useCase.execute({
      actorUserId: owner.id,
      organizationId: org.id,
    });

    expect(result.invitations).toHaveLength(0);
  });
});
