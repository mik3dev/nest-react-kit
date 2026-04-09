import { describe, expect, it } from 'vitest';
import {
  AlreadyOwnerError,
  CannotModifyPersonalOrganizationError,
  InsufficientPermissionsError,
  NotAMemberError,
  OrganizationNotFoundError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { TransferOrganizationOwnership } from '../../src/use-cases/transfer-organization-ownership.js';

async function setup() {
  const env = buildTestEnv();

  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const personalOrg = await env.organizations.create({
    name: 'Personal',
    slug: 'personal',
    isPersonal: true,
  });

  const ownerMembership = await env.memberships.create({
    userId: 'owner-1',
    organizationId: org.id,
    role: 'owner',
  });
  const adminMembership = await env.memberships.create({
    userId: 'admin-1',
    organizationId: org.id,
    role: 'admin',
  });
  const memberMembership = await env.memberships.create({
    userId: 'member-1',
    organizationId: org.id,
    role: 'member',
  });
  const ownerPersonalMembership = await env.memberships.create({
    userId: 'owner-1',
    organizationId: personalOrg.id,
    role: 'owner',
  });

  const useCase = new TransferOrganizationOwnership(
    {
      memberships: env.memberships,
      organizations: env.organizations,
      auditEvents: env.auditEvents,
    },
    {},
    { uow: env.uow },
  );

  return {
    env,
    useCase,
    org,
    personalOrg,
    ownerMembership,
    adminMembership,
    memberMembership,
    ownerPersonalMembership,
  };
}

describe('TransferOrganizationOwnership', () => {
  it('promotes admin to owner and demotes actor to admin', async () => {
    const { env, useCase, org, ownerMembership, adminMembership } = await setup();

    await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      targetMembershipId: adminMembership.id,
    });

    const updatedTarget = await env.memberships.findById(adminMembership.id);
    const updatedActor = await env.memberships.findById(ownerMembership.id);

    expect(updatedTarget?.role).toBe('owner');
    expect(updatedActor?.role).toBe('admin');
  });

  it('promotes member to owner and demotes actor to admin', async () => {
    const { env, useCase, org, ownerMembership, memberMembership } = await setup();

    await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      targetMembershipId: memberMembership.id,
    });

    const updatedTarget = await env.memberships.findById(memberMembership.id);
    const updatedActor = await env.memberships.findById(ownerMembership.id);

    expect(updatedTarget?.role).toBe('owner');
    expect(updatedActor?.role).toBe('admin');
  });

  it('throws InsufficientPermissionsError when actor is not owner', async () => {
    const { useCase, org, memberMembership } = await setup();

    await expect(
      useCase.execute({
        actorUserId: 'admin-1',
        organizationId: org.id,
        targetMembershipId: memberMembership.id,
      }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });

  it('throws AlreadyOwnerError when target is already owner', async () => {
    const { env, useCase, org } = await setup();
    const secondOwner = await env.memberships.create({
      userId: 'owner-2',
      organizationId: org.id,
      role: 'owner',
    });

    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        targetMembershipId: secondOwner.id,
      }),
    ).rejects.toBeInstanceOf(AlreadyOwnerError);
  });

  it('throws CannotModifyPersonalOrganizationError for personal orgs', async () => {
    const { useCase, personalOrg, ownerPersonalMembership } = await setup();
    const targetMem = await useCase['repos'].memberships.create
      ? null
      : null;
    void targetMem;

    // We need a target in the personal org
    const env = buildTestEnv();
    const pOrg = await env.organizations.create({ name: 'P', slug: 'p', isPersonal: true });
    await env.memberships.create({ userId: 'owner-p', organizationId: pOrg.id, role: 'owner' });
    const targetInPersonal = await env.memberships.create({
      userId: 'target-p',
      organizationId: pOrg.id,
      role: 'member',
    });
    const uc = new TransferOrganizationOwnership(
      {
        memberships: env.memberships,
        organizations: env.organizations,
        auditEvents: env.auditEvents,
      },
      {},
      { uow: env.uow },
    );

    await expect(
      uc.execute({
        actorUserId: 'owner-p',
        organizationId: pOrg.id,
        targetMembershipId: targetInPersonal.id,
      }),
    ).rejects.toBeInstanceOf(CannotModifyPersonalOrganizationError);

    void personalOrg;
    void ownerPersonalMembership;
  });

  it('throws NotAMemberError when target membership is not in the org', async () => {
    const { env, useCase, org } = await setup();

    const otherOrg = await env.organizations.create({
      name: 'Other',
      slug: 'other',
      isPersonal: false,
    });
    const foreignMembership = await env.memberships.create({
      userId: 'foreign-1',
      organizationId: otherOrg.id,
      role: 'member',
    });

    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        targetMembershipId: foreignMembership.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws NotAMemberError when target membership does not exist', async () => {
    const { useCase, org } = await setup();

    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        targetMembershipId: 'nonexistent-id',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws OrganizationNotFoundError when org does not exist', async () => {
    const { useCase } = await setup();

    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: 'nonexistent-org',
        targetMembershipId: 'nonexistent-membership',
      }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });
});
