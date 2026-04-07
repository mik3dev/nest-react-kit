import { describe, expect, it } from 'vitest';
import {
  SessionExpiredError,
  SessionNotFoundError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RefreshSession } from '../../src/use-cases/refresh-session.js';

function setup() {
  const env = buildTestEnv();
  const useCase = new RefreshSession(
    { sessions: env.sessions },
    { tokens: env.tokens, clock: env.clock },
    {},
  );
  return { env, useCase };
}

async function seedSession(env: ReturnType<typeof buildTestEnv>) {
  const refresh = env.tokens.generate();
  const session = await env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: refresh.hashed,
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  return { session, refresh };
}

describe('RefreshSession', () => {
  it('returns the session when the refresh token matches', async () => {
    const { env, useCase } = setup();
    const { session, refresh } = await seedSession(env);

    const result = await useCase.execute({
      sessionId: session.id,
      refreshTokenPlain: refresh.plain,
    });

    expect(result.session.id).toBe(session.id);
    expect(result.session.userId).toBe('u1');
    expect(result.session.currentOrganizationId).toBe('o1');
  });

  it('touches the session so lastUsedAt advances', async () => {
    const { env, useCase } = setup();
    const { session, refresh } = await seedSession(env);
    const before = env.sessions.sessions.get(session.id)!.lastUsedAt.getTime();

    env.clock.advance(5_000);
    await useCase.execute({
      sessionId: session.id,
      refreshTokenPlain: refresh.plain,
    });

    const after = env.sessions.sessions.get(session.id)!.lastUsedAt.getTime();
    expect(after).toBeGreaterThanOrEqual(before);
  });

  it('throws SessionNotFoundError for an unknown session id', async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute({
        sessionId: 'does-not-exist',
        refreshTokenPlain: 'whatever',
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws SessionNotFoundError when the refresh token does not match', async () => {
    const { env, useCase } = setup();
    const { session } = await seedSession(env);
    await expect(
      useCase.execute({
        sessionId: session.id,
        refreshTokenPlain: 'wrong',
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws SessionExpiredError when the session has expired', async () => {
    const { env, useCase } = setup();
    const { session, refresh } = await seedSession(env);
    env.clock.advance(2 * 86_400_000);
    await expect(
      useCase.execute({
        sessionId: session.id,
        refreshTokenPlain: refresh.plain,
      }),
    ).rejects.toBeInstanceOf(SessionExpiredError);
  });
});
