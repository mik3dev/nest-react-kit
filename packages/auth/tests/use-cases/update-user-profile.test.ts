import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { UpdateUserProfile } from '../../src/use-cases/update-user-profile.js';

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
  const useCase = new UpdateUserProfile(
    { users: env.users },
    {},
    {},
  );
  return { env, useCase, user };
}

describe('UpdateUserProfile', () => {
  it('updates the user name', async () => {
    const { env, useCase, user } = await setup();
    const result = await useCase.execute({ userId: user.id, name: 'Miguel A.' });
    expect(result.user.name).toBe('Miguel A.');
    const stored = await env.users.findById(user.id);
    expect(stored?.name).toBe('Miguel A.');
  });

  it('throws UserNotFoundError for an unknown id', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope', name: 'X' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
