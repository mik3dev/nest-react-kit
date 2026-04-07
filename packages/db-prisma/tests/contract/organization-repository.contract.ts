import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrganizationRepository } from '@repo/core';

export interface OrganizationRepositoryTestContext {
  organizations: OrganizationRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

export function describeOrganizationRepositoryContract(
  label: string,
  buildContext: () => Promise<OrganizationRepositoryTestContext>,
): void {
  describe(`OrganizationRepository contract (${label})`, () => {
    let ctx: OrganizationRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds an organization by id and slug', async () => {
      const created = await ctx.organizations.create({
        name: 'Acme',
        slug: 'acme',
        isPersonal: false,
      });
      expect(created.id).toBeTruthy();
      expect((await ctx.organizations.findById(created.id))?.slug).toBe('acme');
      expect((await ctx.organizations.findBySlug('acme'))?.id).toBe(created.id);
    });

    it('returns null for unknown id and slug', async () => {
      expect(await ctx.organizations.findById('nope')).toBeNull();
      expect(await ctx.organizations.findBySlug('nope')).toBeNull();
    });

    it('updates the name and slug', async () => {
      const created = await ctx.organizations.create({
        name: 'Old',
        slug: 'old',
        isPersonal: false,
      });
      const updated = await ctx.organizations.update(created.id, {
        name: 'New',
        slug: 'new',
      });
      expect(updated.name).toBe('New');
      expect(updated.slug).toBe('new');
    });

    it('marks personal vs non-personal correctly', async () => {
      const personal = await ctx.organizations.create({
        name: 'P',
        slug: 'p',
        isPersonal: true,
      });
      const team = await ctx.organizations.create({
        name: 'T',
        slug: 't',
        isPersonal: false,
      });
      expect((await ctx.organizations.findById(personal.id))?.isPersonal).toBe(true);
      expect((await ctx.organizations.findById(team.id))?.isPersonal).toBe(false);
    });

    it('deletes an organization', async () => {
      const created = await ctx.organizations.create({
        name: 'Bye',
        slug: 'bye',
        isPersonal: false,
      });
      await ctx.organizations.delete(created.id);
      expect(await ctx.organizations.findById(created.id)).toBeNull();
    });

    it('delete is idempotent on missing organizations', async () => {
      await expect(ctx.organizations.delete('does-not-exist')).resolves.toBeUndefined();
    });
  });
}
