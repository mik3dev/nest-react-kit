import { describe, expect, it } from 'vitest';
import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { UpdateMemberRole } from '../../src/use-cases/update-member-role.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: false,
  });
  const owner = await env.memberships.create({
    userId: 'owner-1',
    organizationId: org.id,
    role: 'owner',
  });
  const member = await env.memberships.create({
    userId: 'member-1',
    organizationId: org.id,
    role: 'member',
  });
  const useCase = new UpdateMemberRole(
    { memberships: env.memberships, auditEvents: env.auditEvents },
    {},
    {},
  );
  return { env, useCase, org, owner, member };
}

describe('UpdateMemberRole', () => {
  it('promotes a member to admin when actor is owner', async () => {
    const { env, useCase, org, member } = await setup();
    await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      membershipId: member.id,
      role: 'admin',
    });
    const updated = await env.memberships.findById(member.id);
    expect(updated?.role).toBe('admin');
  });

  it('rejects actor that is not an owner', async () => {
    const { env, useCase, org, member } = await setup();
    await env.memberships.create({
      userId: 'admin-1',
      organizationId: org.id,
      role: 'admin',
    });
    await expect(
      useCase.execute({
        actorUserId: 'admin-1',
        organizationId: org.id,
        membershipId: member.id,
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects when membership belongs to a different organization', async () => {
    const { env, useCase, member } = await setup();
    const other = await env.organizations.create({
      name: 'B',
      slug: 'b',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: 'owner-1',
      organizationId: other.id,
      role: 'owner',
    });
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: other.id,
        membershipId: member.id,
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('prevents demoting the last owner', async () => {
    const { useCase, org, owner } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        membershipId: owner.id,
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(CannotRemoveLastOwnerError);
  });

  it('allows demoting an owner when more than one exists', async () => {
    const { env, useCase, org, owner } = await setup();
    await env.memberships.create({
      userId: 'owner-2',
      organizationId: org.id,
      role: 'owner',
    });
    await useCase.execute({
      actorUserId: 'owner-2',
      organizationId: org.id,
      membershipId: owner.id,
      role: 'admin',
    });
    const updated = await env.memberships.findById(owner.id);
    expect(updated?.role).toBe('admin');
  });
});
