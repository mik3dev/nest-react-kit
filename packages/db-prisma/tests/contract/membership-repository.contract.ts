import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  MembershipRepository,
  OrganizationRepository,
  UserRepository,
} from '@repo/core';

export interface MembershipRepositoryTestContext {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seed(ctx: MembershipRepositoryTestContext, suffix = '') {
  const user = await ctx.users.create({
    email: `user${suffix}@example.com`,
    hashedPassword: 'h',
    name: 'U',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org = await ctx.organizations.create({
    name: `Org${suffix}`,
    slug: `org${suffix || '-default'}`,
    isPersonal: false,
  });
  return { user, org };
}

export function describeMembershipRepositoryContract(
  label: string,
  buildContext: () => Promise<MembershipRepositoryTestContext>,
): void {
  describe(`MembershipRepository contract (${label})`, () => {
    let ctx: MembershipRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds a membership by id and (user, org)', async () => {
      const { user, org } = await seed(ctx);
      const created = await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'owner',
      });
      expect(created.id).toBeTruthy();
      expect((await ctx.memberships.findById(created.id))?.role).toBe('owner');
      expect((await ctx.memberships.findByUserAndOrg(user.id, org.id))?.id).toBe(
        created.id,
      );
    });

    it('returns null when membership is missing', async () => {
      expect(await ctx.memberships.findById('nope')).toBeNull();
      expect(await ctx.memberships.findByUserAndOrg('u', 'o')).toBeNull();
    });

    it('lists memberships by user and by organization', async () => {
      const { user, org } = await seed(ctx, '1');
      const second = await seed(ctx, '2');
      await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'owner',
      });
      await ctx.memberships.create({
        userId: user.id,
        organizationId: second.org.id,
        role: 'member',
      });
      await ctx.memberships.create({
        userId: second.user.id,
        organizationId: org.id,
        role: 'admin',
      });

      const byUser = await ctx.memberships.listByUser(user.id);
      expect(byUser).toHaveLength(2);

      const byOrg = await ctx.memberships.listByOrganization(org.id);
      expect(byOrg).toHaveLength(2);
    });

    it('updates a role', async () => {
      const { user, org } = await seed(ctx);
      const created = await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'member',
      });
      const updated = await ctx.memberships.updateRole(created.id, 'admin');
      expect(updated.role).toBe('admin');
    });

    it('deletes a membership', async () => {
      const { user, org } = await seed(ctx);
      const created = await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'member',
      });
      await ctx.memberships.delete(created.id);
      expect(await ctx.memberships.findById(created.id)).toBeNull();
    });

    it('counts owners per organization', async () => {
      const { user, org } = await seed(ctx, 'a');
      const u2 = await ctx.users.create({
        email: 'u2@example.com',
        hashedPassword: null,
        name: 'U2',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      const u3 = await ctx.users.create({
        email: 'u3@example.com',
        hashedPassword: null,
        name: 'U3',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'owner',
      });
      await ctx.memberships.create({
        userId: u2.id,
        organizationId: org.id,
        role: 'owner',
      });
      await ctx.memberships.create({
        userId: u3.id,
        organizationId: org.id,
        role: 'member',
      });
      expect(await ctx.memberships.countOwners(org.id)).toBe(2);
    });
  });
}
