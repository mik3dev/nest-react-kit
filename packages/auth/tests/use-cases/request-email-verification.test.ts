import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RequestEmailVerification } from '../../src/use-cases/request-email-verification.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlHours: 24,
};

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
  const useCase = new RequestEmailVerification(
    { users: env.users, verificationTokens: env.verificationTokens },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, user };
}

describe('RequestEmailVerification', () => {
  it('creates a verification token and emails the user', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ userId: user.id });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('email_verification');
    expect(token.userId).toBe(user.id);
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      24 * 60 * 60_000,
    );

    expect(env.emails.sent).toHaveLength(1);
    expect(env.emails.sent[0]?.to).toBe('miguel@example.com');
    expect(env.emails.sent[0]?.html).toContain(
      'https://app.test/verify-email?token=token_1',
    );
  });

  it('throws UserNotFoundError for a missing user', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('invalidates prior pending verification tokens', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ userId: user.id });
    await useCase.execute({ userId: user.id });
    expect(env.verificationTokens.tokens.size).toBe(1);
  });
});
