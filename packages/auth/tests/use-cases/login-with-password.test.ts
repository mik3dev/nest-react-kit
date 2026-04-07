import { beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidCredentialsError,
  NotAMemberError,
  UserLockedError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { LoginWithPassword } from '../../src/use-cases/login-with-password.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

const CONFIG = {
  maxFailedAttempts: 3,
  lockoutMinutes: 15,
  refreshTtlDays: 30,
};

async function setup(): Promise<{
  env: TestEnv;
  useCase: LoginWithPassword;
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
  await register.execute({
    email: 'miguel@example.com',
    password: 'correct-horse',
    name: 'Miguel',
  });
  const useCase = new LoginWithPassword(
    {
      users: env.users,
      memberships: env.memberships,
      sessions: env.sessions,
    },
    {
      hasher: env.hasher,
      tokens: env.tokens,
      clock: env.clock,
    },
    CONFIG,
  );
  return { env, useCase };
}

describe('LoginWithPassword', () => {
  let env: TestEnv;
  let useCase: LoginWithPassword;

  beforeEach(async () => {
    ({ env, useCase } = await setup());
  });

  it('creates a session and returns the plain refresh token on success', async () => {
    const result = await useCase.execute({
      email: 'miguel@example.com',
      password: 'correct-horse',
      userAgent: 'test-agent',
      ip: '10.0.0.1',
    });

    expect(result.refreshTokenPlain).toMatch(/^token_/);
    expect(result.session.userId).toBe(result.user.id);
    expect(result.session.userAgent).toBe('test-agent');
    expect(result.session.ip).toBe('10.0.0.1');
    expect(result.session.hashedRefreshToken).toBe(
      `hashed:${result.refreshTokenPlain}`,
    );
    expect(result.session.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      30 * 86_400_000,
    );
    expect(result.currentOrganizationId).toBe(
      result.session.currentOrganizationId,
    );
  });

  it('resets failed attempts on successful login', async () => {
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'wrong',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);

    await useCase.execute({
      email: 'miguel@example.com',
      password: 'correct-horse',
      userAgent: null,
      ip: null,
    });

    const stored = await env.users.findByEmail('miguel@example.com');
    expect(stored?.failedLoginAttempts).toBe(0);
  });

  it('is case-insensitive on email', async () => {
    const result = await useCase.execute({
      email: 'MIGUEL@EXAMPLE.COM',
      password: 'correct-horse',
      userAgent: null,
      ip: null,
    });
    expect(result.user.email).toBe('miguel@example.com');
  });

  it('throws InvalidCredentialsError for unknown email', async () => {
    await expect(
      useCase.execute({
        email: 'nope@example.com',
        password: 'whatever',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws InvalidCredentialsError for wrong password', async () => {
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'wrong',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('increments failed attempts on bad password', async () => {
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'bad-1',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'bad-2',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    const stored = await env.users.findByEmail('miguel@example.com');
    expect(stored?.failedLoginAttempts).toBe(2);
  });

  it('locks the account after reaching maxFailedAttempts', async () => {
    for (let i = 0; i < CONFIG.maxFailedAttempts; i += 1) {
      await expect(
        useCase.execute({
          email: 'miguel@example.com',
          password: 'bad',
          userAgent: null,
          ip: null,
        }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    const stored = await env.users.findByEmail('miguel@example.com');
    expect(stored?.lockedUntil).not.toBeNull();

    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'correct-horse',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(UserLockedError);
  });

  it('allows login again once the lockout has elapsed', async () => {
    for (let i = 0; i < CONFIG.maxFailedAttempts; i += 1) {
      await expect(
        useCase.execute({
          email: 'miguel@example.com',
          password: 'bad',
          userAgent: null,
          ip: null,
        }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }

    env.clock.advance((CONFIG.lockoutMinutes + 1) * 60_000);

    const result = await useCase.execute({
      email: 'miguel@example.com',
      password: 'correct-horse',
      userAgent: null,
      ip: null,
    });
    expect(result.session).toBeDefined();
  });

  it('rejects with InvalidCredentialsError for passwordless-only accounts', async () => {
    await env.users.create({
      email: 'passwordless@example.com',
      hashedPassword: null,
      name: 'Passwordless',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const personal = await env.organizations.create({
      name: 'PL',
      slug: 'pl',
      isPersonal: true,
    });
    await env.memberships.create({
      userId: (await env.users.findByEmail('passwordless@example.com'))!.id,
      organizationId: personal.id,
      role: 'owner',
    });

    await expect(
      useCase.execute({
        email: 'passwordless@example.com',
        password: 'anything',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws NotAMemberError if the user has no memberships', async () => {
    await env.users.create({
      email: 'orphan@example.com',
      hashedPassword: 'fake:pw',
      name: 'Orphan',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        email: 'orphan@example.com',
        password: 'pw',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
