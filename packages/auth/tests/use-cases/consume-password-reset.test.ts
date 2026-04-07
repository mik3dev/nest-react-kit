import { describe, expect, it } from 'vitest';
import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConsumePasswordReset } from '../../src/use-cases/consume-password-reset.js';

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:old-pw',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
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
  const useCase = new ConsumePasswordReset(
    {
      users: env.users,
      sessions: env.sessions,
      verificationTokens: env.verificationTokens,
    },
    { hasher: env.hasher, tokens: env.tokens, clock: env.clock },
    {},
  );
  return { env, useCase, user };
}

async function seed(
  env: TestEnv,
  userId: string,
  { expired = false, purpose = 'password_reset' as const } = {},
) {
  const plain = 'plain-reset';
  await env.verificationTokens.create({
    purpose,
    hashedToken: env.tokens.hash(plain),
    userId,
    email: null,
    organizationId: null,
    metadata: {},
    expiresAt: expired
      ? new Date(env.clock.now().getTime() - 60_000)
      : new Date(env.clock.now().getTime() + 30 * 60_000),
  });
  return plain;
}

describe('ConsumePasswordReset', () => {
  it('updates the password, consumes the token and invalidates sessions', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);

    await useCase.execute({ tokenPlain: plain, newPassword: 'brand-new-pw' });

    const stored = await env.users.findById(user.id);
    expect(stored?.hashedPassword).toBe('fake:brand-new-pw');

    expect(env.sessions.sessions.size).toBe(0);

    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.consumedAt).not.toBeNull();
  });

  it('throws TokenNotFoundError for an unknown token', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope', newPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenExpiredError for an expired token', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { expired: true });
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'brand-new-pw' }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenAlreadyConsumedError on second use', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    await useCase.execute({ tokenPlain: plain, newPassword: 'brand-new-pw' });
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'another' }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws TokenNotFoundError when the purpose does not match', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { purpose: 'magic_link' });
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws UserNotFoundError when the user has been deleted', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    env.users.users.delete(user.id);
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
