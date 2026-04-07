import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { LogoutAllSessions } from '../../src/use-cases/logout-all-sessions.js';

function setup() {
  const env = buildTestEnv();
  const useCase = new LogoutAllSessions({ sessions: env.sessions }, {}, {});
  return { env, useCase };
}

async function seedSession(
  env: ReturnType<typeof buildTestEnv>,
  userId: string,
) {
  return env.sessions.create({
    userId,
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
}

describe('LogoutAllSessions', () => {
  it('deletes every session belonging to the user', async () => {
    const { env, useCase } = setup();
    await seedSession(env, 'u1');
    await seedSession(env, 'u1');
    await seedSession(env, 'u2');

    await useCase.execute({ userId: 'u1' });

    const remaining = Array.from(env.sessions.sessions.values());
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.userId).toBe('u2');
  });

  it('is a noop when the user has no sessions', async () => {
    const { useCase } = setup();
    await expect(useCase.execute({ userId: 'nobody' })).resolves.toBeUndefined();
  });
});
