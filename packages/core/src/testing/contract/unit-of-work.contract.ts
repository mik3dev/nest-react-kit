import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { MembershipRepository, OrganizationRepository, UnitOfWork, UserRepository } from '@repo/core';

export interface UnitOfWorkTestContext {
  unitOfWork: UnitOfWork;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  users: UserRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

export function describeUnitOfWorkContract(
  label: string,
  buildContext: () => Promise<UnitOfWorkTestContext>,
): void {
  describe(`UnitOfWork contract (${label})`, () => {
    let ctx: UnitOfWorkTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('commits all writes when work resolves', async () => {
      let orgId: string | undefined;

      await ctx.unitOfWork.run(async () => {
        const user = await ctx.users.create({
          email: 'txuser@example.com',
          hashedPassword: 'hash',
          name: 'TX User',
          emailVerifiedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        });
        const org = await ctx.organizations.create({
          name: 'Acme',
          slug: 'acme',
          isPersonal: false,
        });
        orgId = org.id;
        await ctx.memberships.create({
          userId: user.id,
          organizationId: org.id,
          role: 'owner',
        });
      });

      const org = await ctx.organizations.findBySlug('acme');
      expect(org).not.toBeNull();
      expect(org?.name).toBe('Acme');

      if (orgId == null) throw new Error('orgId was not set');
      const memberships = await ctx.memberships.listByOrganization(orgId);
      expect(memberships).toHaveLength(1);
      expect(memberships[0]?.role).toBe('owner');
    });

    it('rolls back all writes when work throws', async () => {
      await expect(
        ctx.unitOfWork.run(async () => {
          await ctx.organizations.create({
            name: 'RollbackOrg',
            slug: 'rollback-org',
            isPersonal: false,
          });
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      const found = await ctx.organizations.findBySlug('rollback-org');
      expect(found).toBeNull();
    });

    it('writes made inside run are visible within the same run callback', async () => {
      await ctx.unitOfWork.run(async () => {
        const org = await ctx.organizations.create({
          name: 'Visible',
          slug: 'visible',
          isPersonal: false,
        });
        // Read back within the same tx — must be visible
        const found = await ctx.organizations.findById(org.id);
        expect(found).not.toBeNull();
        expect(found?.slug).toBe('visible');
      });
    });

    it('nested uow.run joins the outer transaction (REQUIRED semantics)', async () => {
      // Inner run should not start a new transaction — it just executes the
      // callback under the existing ALS store.
      await ctx.unitOfWork.run(async () => {
        const org = await ctx.organizations.create({
          name: 'Outer',
          slug: 'outer',
          isPersonal: false,
        });

        // Nested run — must not throw and must see outer writes
        await ctx.unitOfWork.run(async () => {
          const found = await ctx.organizations.findById(org.id);
          expect(found).not.toBeNull();
        });
      });
    });
  });
}
