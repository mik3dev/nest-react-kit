import { describe, expect, it } from 'vitest';
import {
  CannotModifyPersonalOrganizationError,
  InsufficientPermissionsError,
  NotAMemberError,
  OrganizationNotFoundError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { UpdateOrganization } from '../../src/use-cases/update-organization.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const personalOrg = await env.organizations.create({
    name: 'Alice Personal',
    slug: 'alice-personal',
    isPersonal: true,
  });
  await env.memberships.create({
    userId: 'owner1',
    organizationId: org.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId: 'admin1',
    organizationId: org.id,
    role: 'admin',
  });
  await env.memberships.create({
    userId: 'member1',
    organizationId: org.id,
    role: 'member',
  });
  await env.memberships.create({
    userId: 'owner1',
    organizationId: personalOrg.id,
    role: 'owner',
  });
  const useCase = new UpdateOrganization(
    {
      organizations: env.organizations,
      memberships: env.memberships,
      auditEvents: env.auditEvents,
    },
    {},
    {},
  );
  return { env, useCase, org, personalOrg };
}

describe('UpdateOrganization', () => {
  it('allows owner to rename a non-personal org', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'owner1',
      organizationId: org.id,
      name: 'New Name',
    });
    expect(result.organization.name).toBe('New Name');
    expect(result.organization.slug).toBe('acme');
  });

  it('rejects admin actors with InsufficientPermissionsError', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'admin1',
        organizationId: org.id,
        name: 'New Name',
      }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });

  it('rejects member actors with InsufficientPermissionsError', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'member1',
        organizationId: org.id,
        name: 'New Name',
      }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });

  it('rejects non-member actors with NotAMemberError', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'stranger',
        organizationId: org.id,
        name: 'New Name',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects renaming a personal org with CannotModifyPersonalOrganizationError', async () => {
    const { useCase, personalOrg } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner1',
        organizationId: personalOrg.id,
        name: 'Renamed Personal',
      }),
    ).rejects.toBeInstanceOf(CannotModifyPersonalOrganizationError);
  });

  it('throws OrganizationNotFoundError for an unknown org', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner1',
        organizationId: 'nonexistent',
        name: 'New Name',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
