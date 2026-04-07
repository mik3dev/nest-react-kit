import { describe, expect, it } from 'vitest';
import {
  EmailAlreadyRegisteredError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { AcceptInvitation } from '../../src/use-cases/accept-invitation.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const inviter = await env.users.create({
    email: 'owner@example.com',
    hashedPassword: 'fake:pw',
    name: 'Owner',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  await env.memberships.create({
    userId: inviter.id,
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new AcceptInvitation(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      verificationTokens: env.verificationTokens,
      uow: env.uow,
    },
    { hasher: env.hasher, tokens: env.tokens, clock: env.clock },
    {},
  );
  return { env, useCase, org, inviter };
}

async function seedInvitation(
  env: TestEnv,
  email: string,
  organizationId: string,
  role: 'owner' | 'admin' | 'member',
  { expired = false }: { expired?: boolean } = {},
) {
  const plain = 'plain-invite';
  await env.verificationTokens.create({
    purpose: 'organization_invitation',
    hashedToken: env.tokens.hash(plain),
    userId: null,
    email: email.toLowerCase(),
    organizationId,
    metadata: { role, inviterUserId: 'someone' },
    expiresAt: expired
      ? new Date(env.clock.now().getTime() - 60_000)
      : new Date(env.clock.now().getTime() + 7 * 86_400_000),
  });
  return plain;
}

describe('AcceptInvitation', () => {
  it('adds an existing user as a member with the invited role', async () => {
    const { env, useCase, org } = await setup();
    const existing = await env.users.create({
      email: 'invitee@example.com',
      hashedPassword: 'fake:pw',
      name: 'Invitee',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'invitee@example.com', org.id, 'admin');

    const result = await useCase.execute({
      tokenPlain: plain,
      mode: 'existing-user',
    });

    expect(result.userId).toBe(existing.id);
    expect(result.membership.organizationId).toBe(org.id);
    expect(result.membership.role).toBe('admin');

    const consumed = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(consumed.consumedAt).not.toBeNull();
  });

  it('registers a new user and adds them when mode is register', async () => {
    const { env, useCase, org } = await setup();
    const plain = await seedInvitation(env, 'new@example.com', org.id, 'member');

    const result = await useCase.execute({
      tokenPlain: plain,
      mode: 'register',
      name: 'New',
      password: 'pw-at-least-8',
    });

    const user = await env.users.findByEmail('new@example.com');
    expect(user).not.toBeNull();
    expect(user?.hashedPassword).toBe('fake:pw-at-least-8');
    expect(user?.name).toBe('New');
    expect(result.userId).toBe(user?.id);
    expect(result.membership.role).toBe('member');
    // No personal org auto-created when joining via invitation
    expect(env.organizations.organizations.size).toBe(1);
  });

  it('throws EmailAlreadyRegisteredError when register mode is used for existing email', async () => {
    const { env, useCase, org } = await setup();
    await env.users.create({
      email: 'invitee@example.com',
      hashedPassword: 'fake:pw',
      name: 'Existing',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'invitee@example.com', org.id, 'admin');
    await expect(
      useCase.execute({
        tokenPlain: plain,
        mode: 'register',
        name: 'X',
        password: 'pw-at-least-8',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('throws TokenNotFoundError when register mode is used but no user exists yet', async () => {
    const { env, useCase, org } = await setup();
    const plain = await seedInvitation(env, 'ghost@example.com', org.id, 'member');
    await expect(
      useCase.execute({
        tokenPlain: plain,
        mode: 'existing-user',
      }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('rejects unknown tokens', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope', mode: 'existing-user' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('rejects expired tokens', async () => {
    const { env, useCase, org } = await setup();
    await env.users.create({
      email: 'i@example.com',
      hashedPassword: 'fake:pw',
      name: 'I',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'i@example.com', org.id, 'member', {
      expired: true,
    });
    await expect(
      useCase.execute({ tokenPlain: plain, mode: 'existing-user' }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('rejects already-consumed tokens', async () => {
    const { env, useCase, org } = await setup();
    await env.users.create({
      email: 'i@example.com',
      hashedPassword: 'fake:pw',
      name: 'I',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'i@example.com', org.id, 'member');
    await useCase.execute({ tokenPlain: plain, mode: 'existing-user' });
    await expect(
      useCase.execute({ tokenPlain: plain, mode: 'existing-user' }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });
});
