import { describe, expect, it } from 'vitest';
import { NotAMemberError, OrganizationNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { GetOrganization } from '../../src/use-cases/get-organization.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'u1',
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new GetOrganization(
    { organizations: env.organizations, memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, org };
}

describe('GetOrganization', () => {
  it('returns the organization when the actor is a member', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'u1',
      organizationId: org.id,
    });
    expect(result.organization.id).toBe(org.id);
    expect(result.organization.slug).toBe('acme');
    expect(result.membership.role).toBe('owner');
  });

  it('throws OrganizationNotFoundError for an unknown org', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'u1', organizationId: 'nope' }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });

  it('throws NotAMemberError when the actor is not a member', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
