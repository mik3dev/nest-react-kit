import { describe, expect, it } from 'vitest';
import { NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListOrganizationMembers } from '../../src/use-cases/list-organization-members.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: false,
  });
  const u1 = await env.users.create({
    email: 'alice@example.com',
    name: 'Alice',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const u2 = await env.users.create({
    email: 'bob@example.com',
    name: 'Bob',
    passwordHash: 'hash',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  await env.memberships.create({
    userId: u1.id,
    organizationId: org.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId: u2.id,
    organizationId: org.id,
    role: 'member',
  });
  const useCase = new ListOrganizationMembers(
    { memberships: env.memberships, users: env.users },
    {},
    {},
  );
  return { env, useCase, org, u1, u2 };
}

describe('ListOrganizationMembers', () => {
  it('returns members with user details when actor is a member', async () => {
    const { useCase, org, u1, u2 } = await setup();
    const result = await useCase.execute({
      actorUserId: u2.id,
      organizationId: org.id,
    });
    expect(result.members).toHaveLength(2);
    const alice = result.members.find((m) => m.user.id === u1.id);
    const bob = result.members.find((m) => m.user.id === u2.id);
    expect(alice?.user.email).toBe('alice@example.com');
    expect(alice?.user.name).toBe('Alice');
    expect(bob?.user.email).toBe('bob@example.com');
    expect(bob?.user.name).toBe('Bob');
  });

  it('omits member when user lookup returns null (fail-safe)', async () => {
    const { env, org, u1, u2 } = await setup();
    // Simulate a corrupted user by removing u2 from the store
    env.users.users.delete(u2.id);
    const useCase = new ListOrganizationMembers(
      { memberships: env.memberships, users: env.users },
      {},
      {},
    );
    const result = await useCase.execute({
      actorUserId: u1.id,
      organizationId: org.id,
    });
    // u2's membership is omitted, only alice remains
    expect(result.members).toHaveLength(1);
    expect(result.members[0]!.user.email).toBe('alice@example.com');
  });

  it('rejects non-member actors', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
