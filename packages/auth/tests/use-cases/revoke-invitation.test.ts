import { describe, expect, it } from 'vitest';
import {
  InsufficientPermissionsError,
  InvitationAlreadyConsumedError,
  InvitationNotFoundError,
  NotAMemberError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RevokeInvitation } from '../../src/use-cases/revoke-invitation.js';

async function setup(now = new Date('2026-04-07T12:00:00.000Z')) {
  const env = buildTestEnv({ now });
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const otherOrg = await env.organizations.create({
    name: 'Other',
    slug: 'other',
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
  const member = await env.users.create({
    email: 'member@example.com',
    name: 'Member',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });

  await env.memberships.create({ userId: owner.id, organizationId: org.id, role: 'owner' });
  await env.memberships.create({ userId: member.id, organizationId: org.id, role: 'member' });

  const useCase = new RevokeInvitation(
    {
      memberships: env.memberships,
      verificationTokens: env.verificationTokens,
      auditEvents: env.auditEvents,
    },
    { clock: env.clock },
    {} as Record<string, never>,
  );

  return { env, org, otherOrg, owner, member, useCase, now };
}

describe('RevokeInvitation', () => {
  it('owner revokes a pending invitation', async () => {
    const { useCase, org, owner, env, now } = await setup();
    const inv = await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-1',
      userId: null,
      email: 'guest@example.com',
      organizationId: org.id,
      metadata: { role: 'member' },
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    await expect(
      useCase.execute({ actorUserId: owner.id, organizationId: org.id, invitationId: inv.id }),
    ).resolves.toBeUndefined();

    const after = await env.verificationTokens.findById(inv.id);
    expect(after?.revokedAt).not.toBeNull();
  });

  it('revoke is idempotent — calling twice does not throw', async () => {
    const { useCase, org, owner, env, now } = await setup();
    const inv = await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-idempotent',
      userId: null,
      email: 'guest2@example.com',
      organizationId: org.id,
      metadata: {},
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    await useCase.execute({ actorUserId: owner.id, organizationId: org.id, invitationId: inv.id });
    await expect(
      useCase.execute({ actorUserId: owner.id, organizationId: org.id, invitationId: inv.id }),
    ).resolves.toBeUndefined();
  });

  it('throws InvitationAlreadyConsumedError when token is already consumed', async () => {
    const { useCase, org, owner, env, now } = await setup();
    const inv = await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-consumed',
      userId: null,
      email: 'consumed@example.com',
      organizationId: org.id,
      metadata: {},
      expiresAt: new Date(now.getTime() + 86_400_000),
    });
    await env.verificationTokens.consume(inv.id);

    await expect(
      useCase.execute({ actorUserId: owner.id, organizationId: org.id, invitationId: inv.id }),
    ).rejects.toBeInstanceOf(InvitationAlreadyConsumedError);
  });

  it('throws InvitationNotFoundError when invitation belongs to another org', async () => {
    const { useCase, org, otherOrg, owner, env, now } = await setup();
    // Create an invitation for otherOrg
    const inv = await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-other-org',
      userId: null,
      email: 'other@example.com',
      organizationId: otherOrg.id,
      metadata: {},
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    await expect(
      useCase.execute({ actorUserId: owner.id, organizationId: org.id, invitationId: inv.id }),
    ).rejects.toBeInstanceOf(InvitationNotFoundError);
  });

  it('throws InsufficientPermissionsError for a member', async () => {
    const { useCase, org, member, env, now } = await setup();
    const inv = await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-member-attempt',
      userId: null,
      email: 'guest3@example.com',
      organizationId: org.id,
      metadata: {},
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    await expect(
      useCase.execute({ actorUserId: member.id, organizationId: org.id, invitationId: inv.id }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });

  it('throws NotAMemberError for a non-member', async () => {
    const { useCase, org, env, now } = await setup();
    const stranger = await env.users.create({
      email: 'stranger@example.com',
      name: 'Stranger',
      passwordHash: 'hash',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const inv = await env.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: 'hash-stranger',
      userId: null,
      email: 'guest4@example.com',
      organizationId: org.id,
      metadata: {},
      expiresAt: new Date(now.getTime() + 86_400_000),
    });

    await expect(
      useCase.execute({ actorUserId: stranger.id, organizationId: org.id, invitationId: inv.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
