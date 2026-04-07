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
  await env.memberships.create({
    userId: 'u1',
    organizationId: org.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId: 'u2',
    organizationId: org.id,
    role: 'member',
  });
  const useCase = new ListOrganizationMembers(
    { memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, org };
}

describe('ListOrganizationMembers', () => {
  it('returns the memberships when actor is a member', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'u2',
      organizationId: org.id,
    });
    expect(result.memberships).toHaveLength(2);
  });

  it('rejects non-member actors', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
