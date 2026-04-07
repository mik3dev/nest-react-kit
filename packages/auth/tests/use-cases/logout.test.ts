import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { Logout } from '../../src/use-cases/logout.js';

function setup() {
  const env = buildTestEnv();
  const useCase = new Logout({ sessions: env.sessions }, {}, {});
  return { env, useCase };
}

async function seedSession(env: ReturnType<typeof buildTestEnv>) {
  return env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
}

describe('Logout', () => {
  it('deletes the session', async () => {
    const { env, useCase } = setup();
    const session = await seedSession(env);
    await useCase.execute({ sessionId: session.id });
    expect(env.sessions.sessions.has(session.id)).toBe(false);
  });

  it('is idempotent when the session does not exist', async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute({ sessionId: 'does-not-exist' }),
    ).resolves.toBeUndefined();
  });

  it('does not touch other sessions', async () => {
    const { env, useCase } = setup();
    const a = await seedSession(env);
    const b = await seedSession(env);
    await useCase.execute({ sessionId: a.id });
    expect(env.sessions.sessions.has(a.id)).toBe(false);
    expect(env.sessions.sessions.has(b.id)).toBe(true);
  });
});
