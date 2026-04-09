import { beforeEach, describe, expect, it } from 'vitest';
import {
  CannotDeleteAccountLastOwnerError,
  InvalidCredentialsError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { DeleteAccount } from '../../src/use-cases/delete-account.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

async function registerAndSetup(env: TestEnv, overrides?: { email?: string; password?: string }) {
  const register = new RegisterUser(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  return register.execute({
    email: overrides?.email ?? 'alice@example.com',
    password: overrides?.password ?? 'secret-pw-long',
    name: 'Alice',
  });
}

function buildUseCase(env: TestEnv): DeleteAccount {
  return new DeleteAccount(
    {
      users: env.users,
      memberships: env.memberships,
      organizations: env.organizations,
      sessions: env.sessions,
      verificationTokens: env.verificationTokens,
      apiKeys: env.apiKeys,
      uow: env.uow,
      auditEvents: env.auditEvents,
    },
    { hasher: env.hasher },
    {},
  );
}

describe('DeleteAccount', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = buildTestEnv();
  });

  it('happy path: user with only personal org — deletes everything', async () => {
    const { user } = await registerAndSetup(env);
    await env.sessions.create({
      userId: user.id,
      currentOrganizationId: 'o1',
      hashedRefreshToken: 'h1',
      userAgent: null,
      ip: null,
      expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
    });

    const useCase = buildUseCase(env);
    await useCase.execute({ userId: user.id, currentPassword: 'secret-pw-long' });

    expect(await env.users.findById(user.id)).toBeNull();
    expect(env.memberships.memberships.size).toBe(0);
    expect(env.organizations.organizations.size).toBe(0);
    expect(env.sessions.sessions.size).toBe(0);
  });

  it('happy path: user is owner in personal org + member in another org', async () => {
    const { user } = await registerAndSetup(env);

    // Create a non-personal org with another owner
    const org2 = await env.organizations.create({
      name: 'Shared Org',
      slug: 'shared-org',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: user.id,
      organizationId: org2.id,
      role: 'member',
    });
    const owner2 = await env.users.create({
      email: 'owner2@example.com',
      hashedPassword: null,
      name: 'Owner2',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: owner2.id,
      organizationId: org2.id,
      role: 'owner',
    });

    const useCase = buildUseCase(env);
    await useCase.execute({ userId: user.id, currentPassword: 'secret-pw-long' });

    expect(await env.users.findById(user.id)).toBeNull();
    // shared org still exists
    expect(await env.organizations.findById(org2.id)).not.toBeNull();
  });

  it('blocks delete when user is sole owner of a non-personal org', async () => {
    const { user } = await registerAndSetup(env);
    const org2 = await env.organizations.create({
      name: 'My Org',
      slug: 'my-org',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: user.id,
      organizationId: org2.id,
      role: 'owner',
    });

    const useCase = buildUseCase(env);
    await expect(
      useCase.execute({ userId: user.id, currentPassword: 'secret-pw-long' }),
    ).rejects.toBeInstanceOf(CannotDeleteAccountLastOwnerError);
  });

  it('does NOT block when there is another owner in the non-personal org', async () => {
    const { user } = await registerAndSetup(env);
    const org2 = await env.organizations.create({
      name: 'Shared',
      slug: 'shared',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: user.id,
      organizationId: org2.id,
      role: 'owner',
    });
    const co = await env.users.create({
      email: 'co@example.com',
      hashedPassword: null,
      name: 'Co',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: co.id,
      organizationId: org2.id,
      role: 'owner',
    });

    const useCase = buildUseCase(env);
    await expect(
      useCase.execute({ userId: user.id, currentPassword: 'secret-pw-long' }),
    ).resolves.toBeUndefined();
  });

  it('does NOT block when user is admin (not owner) in several orgs', async () => {
    const { user } = await registerAndSetup(env);
    for (let i = 0; i < 3; i++) {
      const org = await env.organizations.create({
        name: `Org${i}`,
        slug: `org-${i}`,
        isPersonal: false,
      });
      await env.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'admin',
      });
    }

    const useCase = buildUseCase(env);
    await expect(
      useCase.execute({ userId: user.id, currentPassword: 'secret-pw-long' }),
    ).resolves.toBeUndefined();
    expect(await env.users.findById(user.id)).toBeNull();
  });

  it('throws InvalidCredentialsError for wrong password', async () => {
    const { user } = await registerAndSetup(env);
    const useCase = buildUseCase(env);
    await expect(
      useCase.execute({ userId: user.id, currentPassword: 'wrong' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws InvalidCredentialsError for user without password', async () => {
    const pl = await env.users.create({
      email: 'pl@example.com',
      hashedPassword: null,
      name: 'PL',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const useCase = buildUseCase(env);
    await expect(
      useCase.execute({ userId: pl.id, currentPassword: 'anything' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws UserNotFoundError for unknown userId', async () => {
    const useCase = buildUseCase(env);
    await expect(
      useCase.execute({ userId: 'nope', currentPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
