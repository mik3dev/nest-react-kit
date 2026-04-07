import { describe, expect, it } from 'vitest';
import {
  NotAMemberError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConsumeMagicLink } from '../../src/use-cases/consume-magic-link.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

const CONFIG = { refreshTtlDays: 30 };

async function setup() {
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
    password: 'pw-at-least-8',
    name: 'Miguel',
  });
  const useCase = new ConsumeMagicLink(
    {
      users: env.users,
      memberships: env.memberships,
      sessions: env.sessions,
      verificationTokens: env.verificationTokens,
    },
    { tokens: env.tokens, clock: env.clock },
    CONFIG,
  );
  return { env, useCase, user };
}

async function seedMagicToken(
  env: TestEnv,
  userId: string,
  { expired = false }: { expired?: boolean } = {},
) {
  const plain = 'plain-magic';
  const hashed = env.tokens.hash(plain);
  const expiresAt = expired
    ? new Date(env.clock.now().getTime() - 60_000)
    : new Date(env.clock.now().getTime() + 15 * 60_000);
  await env.verificationTokens.create({
    purpose: 'magic_link',
    hashedToken: hashed,
    userId,
    email: null,
    organizationId: null,
    metadata: {},
    expiresAt,
  });
  return plain;
}

describe('ConsumeMagicLink', () => {
  it('creates a session and consumes the token on success', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);

    const result = await useCase.execute({ tokenPlain: plain });

    expect(result.session.userId).toBe(user.id);
    expect(result.refreshTokenPlain).toMatch(/^token_/);
    expect(result.session.hashedRefreshToken).toBe(
      `hashed:${result.refreshTokenPlain}`,
    );
    expect(result.session.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      30 * 86_400_000,
    );

    const stored = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(stored.consumedAt).not.toBeNull();
  });

  it('throws TokenNotFoundError when the token is unknown', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenExpiredError when the token has expired', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id, { expired: true });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenAlreadyConsumedError when the token was already used', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);
    await useCase.execute({ tokenPlain: plain });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws UserNotFoundError if the token refers to a deleted user', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);
    env.users.users.delete(user.id);
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('throws NotAMemberError if the user has no memberships', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);
    // drop all memberships
    for (const id of Array.from(env.memberships.memberships.keys())) {
      env.memberships.memberships.delete(id);
    }
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects a token whose purpose is not magic_link', async () => {
    const { env, useCase, user } = await setup();
    const plain = 'plain-other';
    await env.verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: env.tokens.hash(plain),
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: new Date(env.clock.now().getTime() + 60_000),
    });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });
});
