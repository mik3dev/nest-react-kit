import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { GetMyProfile } from '../../src/use-cases/get-my-profile.js';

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
  const org1 = await env.organizations.create({
    name: 'Personal',
    slug: 'personal',
    isPersonal: true,
  });
  const org2 = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: user.id,
    organizationId: org1.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId: user.id,
    organizationId: org2.id,
    role: 'admin',
  });
  const useCase = new GetMyProfile(
    { users: env.users, memberships: env.memberships, organizations: env.organizations },
    {},
    {},
  );
  return { env, useCase, user, org1, org2 };
}

describe('GetMyProfile', () => {
  it('returns the user, their memberships and the matching organizations', async () => {
    const { useCase, user, org1, org2 } = await setup();
    const result = await useCase.execute({ userId: user.id });
    expect(result.user.id).toBe(user.id);
    expect(result.user.email).toBe('miguel@example.com');
    expect(result.memberships).toHaveLength(2);
    expect(result.organizations.map((o) => o.id).sort()).toEqual(
      [org1.id, org2.id].sort(),
    );
  });

  it('returns an empty memberships list when the user has none', async () => {
    const { env } = await setup();
    const orphan = await env.users.create({
      email: 'orphan@example.com',
      hashedPassword: 'fake:pw',
      name: 'Orphan',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const useCase = new GetMyProfile(
      {
        users: env.users,
        memberships: env.memberships,
        organizations: env.organizations,
      },
      {},
      {},
    );
    const result = await useCase.execute({ userId: orphan.id });
    expect(result.memberships).toEqual([]);
    expect(result.organizations).toEqual([]);
  });

  it('throws UserNotFoundError for an unknown user id', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
