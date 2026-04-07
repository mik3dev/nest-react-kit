import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListUserSessions } from '../../src/use-cases/list-user-sessions.js';

async function setup() {
  const env = buildTestEnv();
  await env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h1',
    userAgent: 'a',
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  await env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h2',
    userAgent: 'b',
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  await env.sessions.create({
    userId: 'u2',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h3',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  const useCase = new ListUserSessions(
    { sessions: env.sessions },
    {},
    {},
  );
  return { useCase };
}

describe('ListUserSessions', () => {
  it('returns only sessions belonging to the user', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute({ userId: 'u1' });
    expect(result.sessions).toHaveLength(2);
    expect(result.sessions.every((s) => s.userId === 'u1')).toBe(true);
  });

  it('returns an empty array when there are no sessions', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute({ userId: 'nobody' });
    expect(result.sessions).toEqual([]);
  });
});
