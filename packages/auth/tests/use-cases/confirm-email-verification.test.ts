import { describe, expect, it } from 'vitest';
import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConfirmEmailVerification } from '../../src/use-cases/confirm-email-verification.js';

const CONFIG = { appName: 'nest-react-kit', appUrl: 'https://app.test' };

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:pw',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const useCase = new ConfirmEmailVerification(
    { users: env.users, verificationTokens: env.verificationTokens, uow: env.uow },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, user };
}

async function seed(
  env: TestEnv,
  userId: string,
  { expired = false, purpose = 'email_verification' as const } = {},
) {
  const plain = 'plain-verify';
  await env.verificationTokens.create({
    purpose,
    hashedToken: env.tokens.hash(plain),
    userId,
    email: null,
    organizationId: null,
    metadata: {},
    expiresAt: expired
      ? new Date(env.clock.now().getTime() - 60_000)
      : new Date(env.clock.now().getTime() + 60 * 60_000),
  });
  return plain;
}

describe('ConfirmEmailVerification', () => {
  it('marks emailVerifiedAt, consumes the token and sends a welcome email', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    await useCase.execute({ tokenPlain: plain });

    const stored = await env.users.findById(user.id);
    expect(stored?.emailVerifiedAt).not.toBeNull();

    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.consumedAt).not.toBeNull();

    expect(env.emails.sent).toHaveLength(1);
    const msg = env.emails.sent[0]!;
    expect(msg.to).toBe('miguel@example.com');
    expect(msg.subject.toLowerCase()).toContain('welcome');
  });

  it('throws TokenNotFoundError for unknown tokens', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenExpiredError for an expired token', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { expired: true });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenAlreadyConsumedError on second use', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    await useCase.execute({ tokenPlain: plain });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws TokenNotFoundError when the purpose does not match', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { purpose: 'password_reset' });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws UserNotFoundError if the user was deleted', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    env.users.users.delete(user.id);
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
