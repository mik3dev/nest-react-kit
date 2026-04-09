import { beforeEach, describe, expect, it } from 'vitest';
import {
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  SameEmailError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { RequestEmailChange } from '../../src/use-cases/request-email-change.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

async function setup(): Promise<{ env: TestEnv; useCase: RequestEmailChange; userId: string }> {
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
    email: 'alice@example.com',
    password: 'secret-pw-long',
    name: 'Alice',
  });
  const useCase = new RequestEmailChange(
    { users: env.users, verificationTokens: env.verificationTokens },
    {
      hasher: env.hasher,
      tokens: env.tokens,
      clock: env.clock,
      emailSender: env.emails,
    },
    { appName: 'TestApp', appUrl: 'https://test.example.com', ttlMinutes: 60 },
  );
  return { env, useCase, userId: user.id };
}

describe('RequestEmailChange', () => {
  let env: TestEnv;
  let useCase: RequestEmailChange;
  let userId: string;

  beforeEach(async () => {
    ({ env, useCase, userId } = await setup());
  });

  it('creates a verification token and sends email to the new address', async () => {
    await useCase.execute({
      userId,
      newEmail: 'newalice@example.com',
      currentPassword: 'secret-pw-long',
    });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = [...env.verificationTokens.tokens.values()][0]!;
    expect(token.purpose).toBe('email_change');
    expect(token.email).toBe('newalice@example.com');

    expect(env.emails.sent).toHaveLength(1);
    expect(env.emails.sent[0]!.to).toBe('newalice@example.com');
    expect(env.emails.sent[0]!.subject).toContain('Confirm your new email');
  });

  it('throws UserNotFoundError for unknown userId', async () => {
    await expect(
      useCase.execute({
        userId: 'nope',
        newEmail: 'other@example.com',
        currentPassword: 'secret-pw-long',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('throws InvalidCredentialsError when user has no password', async () => {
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
        newEmail: 'other@example.com',
        currentPassword: 'anything',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws InvalidCredentialsError for wrong password', async () => {
    await expect(
      useCase.execute({
        userId,
        newEmail: 'other@example.com',
        currentPassword: 'wrong-pw',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws SameEmailError when the new email equals the current email', async () => {
    await expect(
      useCase.execute({
        userId,
        newEmail: 'alice@example.com',
        currentPassword: 'secret-pw-long',
      }),
    ).rejects.toBeInstanceOf(SameEmailError);
  });

  it('throws EmailAlreadyInUseError when the new email is taken', async () => {
    await env.users.create({
      email: 'taken@example.com',
      hashedPassword: null,
      name: 'Taken',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        userId,
        newEmail: 'taken@example.com',
        currentPassword: 'secret-pw-long',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyInUseError);
  });

  it('replaces any pending email_change tokens for the same user', async () => {
    // First request creates token
    await useCase.execute({
      userId,
      newEmail: 'first@example.com',
      currentPassword: 'secret-pw-long',
    });
    expect(env.verificationTokens.tokens.size).toBe(1);

    // Second request should delete the old pending token and create a new one
    await useCase.execute({
      userId,
      newEmail: 'second@example.com',
      currentPassword: 'secret-pw-long',
    });
    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = [...env.verificationTokens.tokens.values()][0]!;
    expect(token.email).toBe('second@example.com');
  });
});
