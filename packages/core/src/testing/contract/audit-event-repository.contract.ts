import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuditEventRepository } from '@repo/core';

export interface AuditEventRepositoryTestContext {
  auditEvents: AuditEventRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

export function describeAuditEventRepositoryContract(
  label: string,
  buildContext: () => Promise<AuditEventRepositoryTestContext>,
): void {
  describe(`AuditEventRepository contract (${label})`, () => {
    let ctx: AuditEventRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates an audit event and returns it', async () => {
      const event = await ctx.auditEvents.create({
        action: 'member.role_changed',
        actorType: 'user',
        actorId: 'user-1',
        organizationId: 'org-1',
        targetType: 'membership',
        targetId: 'mem-1',
        metadata: { oldRole: 'member', newRole: 'admin' },
        ip: '127.0.0.1',
      });
      expect(event.id).toBeTruthy();
      expect(event.action).toBe('member.role_changed');
      expect(event.actorId).toBe('user-1');
      expect(event.organizationId).toBe('org-1');
      expect(event.metadata).toEqual({ oldRole: 'member', newRole: 'admin' });
      expect(event.createdAt).toBeInstanceOf(Date);
    });

    it('listByOrganization returns multiple events for the same org', async () => {
      await ctx.auditEvents.create({
        action: 'api_key.created',
        actorType: 'user',
        actorId: 'user-1',
        organizationId: 'org-1',
        targetType: null,
        targetId: null,
        metadata: {},
        ip: null,
      });
      await ctx.auditEvents.create({
        action: 'api_key.revoked',
        actorType: 'user',
        actorId: 'user-1',
        organizationId: 'org-1',
        targetType: null,
        targetId: null,
        metadata: {},
        ip: null,
      });

      const events = await ctx.auditEvents.listByOrganization('org-1');
      expect(events.length).toBe(2);
      const actions = events.map((e) => e.action);
      expect(actions).toContain('api_key.created');
      expect(actions).toContain('api_key.revoked');
    });

    it('listByOrganization returns only events for the given org', async () => {
      await ctx.auditEvents.create({
        action: 'organization.updated',
        actorType: 'user',
        actorId: 'user-1',
        organizationId: 'org-A',
        targetType: null,
        targetId: null,
        metadata: {},
        ip: null,
      });
      await ctx.auditEvents.create({
        action: 'organization.updated',
        actorType: 'user',
        actorId: 'user-1',
        organizationId: 'org-B',
        targetType: null,
        targetId: null,
        metadata: {},
        ip: null,
      });

      const eventsA = await ctx.auditEvents.listByOrganization('org-A');
      expect(eventsA.every((e) => e.organizationId === 'org-A')).toBe(true);
      expect(eventsA.length).toBe(1);
    });

    it('listByActor returns events for the given actor', async () => {
      await ctx.auditEvents.create({
        action: 'account.password_changed',
        actorType: 'user',
        actorId: 'actor-1',
        organizationId: null,
        targetType: null,
        targetId: null,
        metadata: {},
        ip: null,
      });
      await ctx.auditEvents.create({
        action: 'account.email_changed',
        actorType: 'user',
        actorId: 'actor-2',
        organizationId: null,
        targetType: null,
        targetId: null,
        metadata: {},
        ip: null,
      });

      const events = await ctx.auditEvents.listByActor('actor-1');
      expect(events.length).toBe(1);
      expect(events[0]!.action).toBe('account.password_changed');
    });

    it('listByOrganization respects limit and offset', async () => {
      for (let i = 0; i < 5; i++) {
        await ctx.auditEvents.create({
          action: 'member.removed',
          actorType: 'user',
          actorId: 'user-1',
          organizationId: 'paginated-org',
          targetType: null,
          targetId: null,
          metadata: { i },
          ip: null,
        });
      }

      const page1 = await ctx.auditEvents.listByOrganization('paginated-org', {
        limit: 2,
        offset: 0,
      });
      const page2 = await ctx.auditEvents.listByOrganization('paginated-org', {
        limit: 2,
        offset: 2,
      });

      expect(page1.length).toBe(2);
      expect(page2.length).toBe(2);
      expect(page1[0]!.id).not.toBe(page2[0]!.id);
    });
  });
}
