import { describe, expect, it } from 'vitest';
import { NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListApiKeys } from '../../src/use-cases/list-api-keys.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'owner',
    organizationId: org.id,
    role: 'owner',
  });
  await env.apiKeys.create({
    organizationId: org.id,
    createdByUserId: 'owner',
    name: 'k1',
    prefix: 'p1',
    hashedSecret: 'h1',
    scopes: [],
    ipAllowlist: [],
    expiresAt: null,
  });
  await env.apiKeys.create({
    organizationId: org.id,
    createdByUserId: 'owner',
    name: 'k2',
    prefix: 'p2',
    hashedSecret: 'h2',
    scopes: ['orders:read'],
    ipAllowlist: [],
    expiresAt: null,
  });
  const useCase = new ListApiKeys(
    { memberships: env.memberships, apiKeys: env.apiKeys },
    {},
    {},
  );
  return { env, useCase, org };
}

describe('ListApiKeys', () => {
  it('returns all keys for the organization when actor is owner', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'owner',
      organizationId: org.id,
    });
    expect(result.apiKeys).toHaveLength(2);
  });

  it('allows admin actors', async () => {
    const { env, useCase, org } = await setup();
    await env.memberships.create({
      userId: 'admin',
      organizationId: org.id,
      role: 'admin',
    });
    const result = await useCase.execute({
      actorUserId: 'admin',
      organizationId: org.id,
    });
    expect(result.apiKeys).toHaveLength(2);
  });

  it('rejects regular members', async () => {
    const { env, useCase, org } = await setup();
    await env.memberships.create({
      userId: 'member',
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({ actorUserId: 'member', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects non-members', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
