import { beforeEach, describe, expect, it } from 'vitest';
import {
  EmailAlreadyInUseError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  TokenRevokedError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConfirmEmailChange } from '../../src/use-cases/confirm-email-change.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';
import { RequestEmailChange } from '../../src/use-cases/request-email-change.js';

const TTL_MS = 60 * 60_000;

async function setup(): Promise<{
  env: TestEnv;
  confirmUseCase: ConfirmEmailChange;
  userId: string;
  plainToken: string;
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
    email: 'alice@example.com',
    password: 'secret-pw-long',
    name: 'Alice',
  });

  const requestUseCase = new RequestEmailChange(
    { users: env.users, verificationTokens: env.verificationTokens },
    {
      hasher: env.hasher,
      tokens: env.tokens,
      clock: env.clock,
      emailSender: env.emails,
    },
    { appName: 'TestApp', appUrl: 'https://test.example.com', ttlMinutes: 60 },
  );
  await requestUseCase.execute({
    userId: user.id,
    newEmail: 'newalice@example.com',
    currentPassword: 'secret-pw-long',
  });

  // DeterministicTokenGenerator: first generate from register = token_1..n
  // The email_change token is the last one generated
  const token = [...env.verificationTokens.tokens.values()][0]!;
  const plainToken = token.hashedToken.replace('hashed:', ''); // e.g. token_2

  const confirmUseCase = new ConfirmEmailChange(
    {
      users: env.users,
      verificationTokens: env.verificationTokens,
      uow: env.uow,
      auditEvents: env.auditEvents,
    },
    { tokens: env.tokens, clock: env.clock },
    {},
  );

  return { env, confirmUseCase, userId: user.id, plainToken };
}

describe('ConfirmEmailChange', () => {
  let env: TestEnv;
  let confirmUseCase: ConfirmEmailChange;
  let userId: string;
  let plainToken: string;

  beforeEach(async () => {
    ({ env, confirmUseCase, userId, plainToken } = await setup());
  });

  it('updates the user email and consumes the token on success', async () => {
    const result = await confirmUseCase.execute({ token: plainToken });

    expect(result.newEmail).toBe('newalice@example.com');
    expect(result.userId).toBe(userId);

    const user = await env.users.findById(userId);
    expect(user?.email).toBe('newalice@example.com');
    expect(user?.emailVerifiedAt).not.toBeNull();

    const record = [...env.verificationTokens.tokens.values()][0]!;
    expect(record.consumedAt).not.toBeNull();
  });

  it('throws TokenNotFoundError for an unknown token', async () => {
    await expect(
      confirmUseCase.execute({ token: 'nope' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenAlreadyConsumedError when the token is already consumed', async () => {
    await confirmUseCase.execute({ token: plainToken });
    await expect(
      confirmUseCase.execute({ token: plainToken }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws TokenRevokedError when the token is revoked', async () => {
    const record = [...env.verificationTokens.tokens.values()][0]!;
    await env.verificationTokens.revoke(record.id, env.clock.now());
    await expect(
      confirmUseCase.execute({ token: plainToken }),
    ).rejects.toBeInstanceOf(TokenRevokedError);
  });

  it('throws TokenExpiredError when the token is past its expiry', async () => {
    const record = [...env.verificationTokens.tokens.values()][0]!;
    // Rewrite the token with a past expiry
    env.verificationTokens.tokens.set(record.id, {
      ...record,
      expiresAt: new Date(env.clock.now().getTime() - 1_000),
    });
    await expect(
      confirmUseCase.execute({ token: plainToken }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenNotFoundError when the purpose is wrong', async () => {
    const record = [...env.verificationTokens.tokens.values()][0]!;
    env.verificationTokens.tokens.set(record.id, {
      ...record,
      purpose: 'email_verification',
    });
    await expect(
      confirmUseCase.execute({ token: plainToken }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws EmailAlreadyInUseError if another user registered the new email in the meantime', async () => {
    // Race: another user registered newalice@example.com before confirmation
    await env.users.create({
      email: 'newalice@example.com',
      hashedPassword: null,
      name: 'Another',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      confirmUseCase.execute({ token: plainToken }),
    ).rejects.toBeInstanceOf(EmailAlreadyInUseError);
  });
});
