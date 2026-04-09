import { describe, expect, it } from 'vitest';
import {
  InsufficientPermissionsError,
  NotAMemberError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListAuditLog } from '../../src/use-cases/list-audit-log.js';

async function setup() {
  const env = buildTestEnv();

  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });

  await env.memberships.create({ userId: 'owner-1', organizationId: org.id, role: 'owner' });
  await env.memberships.create({ userId: 'admin-1', organizationId: org.id, role: 'admin' });
  await env.memberships.create({ userId: 'member-1', organizationId: org.id, role: 'member' });

  // Seed some audit events
  await env.auditEvents.create({
    action: 'member.invited',
    actorType: 'user',
    actorId: 'owner-1',
    organizationId: org.id,
    targetType: 'membership',
    targetId: 'some-membership',
    metadata: { email: 'new@example.com' },
    ip: null,
  });
  await env.auditEvents.create({
    action: 'member.role_changed',
    actorType: 'user',
    actorId: 'owner-1',
    organizationId: org.id,
    targetType: 'membership',
    targetId: 'some-membership',
    metadata: { oldRole: 'member', newRole: 'admin' },
    ip: null,
  });
  await env.auditEvents.create({
    action: 'api_key.created',
    actorType: 'user',
    actorId: 'admin-1',
    organizationId: org.id,
    targetType: 'api_key',
    targetId: 'some-key',
    metadata: { name: 'Test Key' },
    ip: null,
  });

  const useCase = new ListAuditLog(
    { memberships: env.memberships, auditEvents: env.auditEvents },
    {},
    {},
  );

  return { env, org, useCase };
}

describe('ListAuditLog', () => {
  it('owner can list audit events for their organization', async () => {
    const { org, useCase } = await setup();

    const { events } = await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
    });

    expect(events).toHaveLength(3);
  });

  it('admin can list audit events', async () => {
    const { org, useCase } = await setup();

    const { events } = await useCase.execute({
      actorUserId: 'admin-1',
      organizationId: org.id,
    });

    expect(events).toHaveLength(3);
  });

  it('member gets InsufficientPermissionsError', async () => {
    const { org, useCase } = await setup();

    await expect(
      useCase.execute({ actorUserId: 'member-1', organizationId: org.id }),
    ).rejects.toBeInstanceOf(InsufficientPermissionsError);
  });

  it('non-member gets NotAMemberError', async () => {
    const { org, useCase } = await setup();

    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('respects limit option', async () => {
    const { org, useCase } = await setup();

    const { events } = await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      limit: 2,
    });

    expect(events).toHaveLength(2);
  });

  it('respects offset option', async () => {
    const { org, useCase } = await setup();

    const { events: all } = await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
    });
    const { events: offset1 } = await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      offset: 1,
    });

    expect(offset1).toHaveLength(2);
    expect(offset1[0]?.id).toBe(all[1]?.id);
  });

  it('returns only events for the given organization', async () => {
    const { env, org, useCase } = await setup();

    const otherOrg = await env.organizations.create({
      name: 'Other',
      slug: 'other',
      isPersonal: false,
    });
    await env.memberships.create({ userId: 'owner-1', organizationId: otherOrg.id, role: 'owner' });
    await env.auditEvents.create({
      action: 'organization.updated',
      actorType: 'user',
      actorId: 'owner-1',
      organizationId: otherOrg.id,
      targetType: null,
      targetId: null,
      metadata: {},
      ip: null,
    });

    const { events } = await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
    });

    // Should not include the event from otherOrg
    expect(events).toHaveLength(3);
    for (const ev of events) {
      expect(ev.organizationId).toBe(org.id);
    }
  });
});
