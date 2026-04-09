import { beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidCredentialsError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ChangePassword } from '../../src/use-cases/change-password.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

async function setup(): Promise<{
  env: TestEnv;
  useCase: ChangePassword;
  userId: string;
}> {
  const env = buildTestEnv();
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
  const { user } = await register.execute({
    email: 'miguel@example.com',
    password: 'old-pw-long',
    name: 'Miguel',
  });
  await env.sessions.create({
    userId: user.id,
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h1',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  await env.sessions.create({
    userId: user.id,
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h2',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  const useCase = new ChangePassword(
    {
      users: env.users,
      sessions: env.sessions,
      uow: env.uow,
      auditEvents: env.auditEvents,
    },
    { hasher: env.hasher },
    {},
  );
  return { env, useCase, userId: user.id };
}

describe('ChangePassword', () => {
  let env: TestEnv;
  let useCase: ChangePassword;
  let userId: string;

  beforeEach(async () => {
    ({ env, useCase, userId } = await setup());
  });

  it('updates the hashed password when the current one matches', async () => {
    await useCase.execute({
      userId,
      currentPassword: 'old-pw-long',
      newPassword: 'new-pw-long',
    });
    const user = await env.users.findById(userId);
    expect(user?.hashedPassword).toBe('fake:new-pw-long');
  });

  it('invalidates every session for the user', async () => {
    expect(env.sessions.sessions.size).toBe(2);
    await useCase.execute({
      userId,
      currentPassword: 'old-pw-long',
      newPassword: 'new-pw-long',
    });
    expect(env.sessions.sessions.size).toBe(0);
  });

  it('throws InvalidCredentialsError when the current password is wrong', async () => {
    await expect(
      useCase.execute({
        userId,
        currentPassword: 'wrong',
        newPassword: 'new-pw-long',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(env.sessions.sessions.size).toBe(2);
  });

  it('throws UserNotFoundError for an unknown user id', async () => {
    await expect(
      useCase.execute({
        userId: 'nope',
        currentPassword: 'whatever',
        newPassword: 'new-pw-long',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('rejects accounts without a password (passwordless-only)', async () => {
    const pl = await env.users.create({
      email: 'pl@example.com',
      hashedPassword: null,
      name: 'PL',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        userId: pl.id,
        currentPassword: 'anything',
        newPassword: 'new-pw-long',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});
