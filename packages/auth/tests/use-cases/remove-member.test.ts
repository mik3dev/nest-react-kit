import { describe, expect, it } from 'vitest';
import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RemoveMember } from '../../src/use-cases/remove-member.js';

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
  const useCase = new RemoveMember(
    { memberships: env.memberships, auditEvents: env.auditEvents },
    {},
    {},
  );
  return { env, useCase, org, owner, member };
}

describe('RemoveMember', () => {
  it('removes a regular member when actor is owner', async () => {
    const { env, useCase, org, member } = await setup();
    await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      membershipId: member.id,
    });
    expect(await env.memberships.findById(member.id)).toBeNull();
  });

  it('allows admin to remove a member', async () => {
    const { env, useCase, org, member } = await setup();
    await env.memberships.create({
      userId: 'admin-1',
      organizationId: org.id,
      role: 'admin',
    });
    await useCase.execute({
      actorUserId: 'admin-1',
      organizationId: org.id,
      membershipId: member.id,
    });
    expect(await env.memberships.findById(member.id)).toBeNull();
  });

  it('rejects regular members as actors', async () => {
    const { useCase, org, member } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'member-1',
        organizationId: org.id,
        membershipId: member.id,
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
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('prevents removing the last owner', async () => {
    const { useCase, org, owner } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        membershipId: owner.id,
      }),
    ).rejects.toBeInstanceOf(CannotRemoveLastOwnerError);
  });

  it('allows removing an owner when more than one exists', async () => {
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
    });
    expect(await env.memberships.findById(owner.id)).toBeNull();
  });
});
