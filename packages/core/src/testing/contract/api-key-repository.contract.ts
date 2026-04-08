import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApiKeyRepository,
  OrganizationRepository,
  UserRepository,
} from '@repo/core';

export interface ApiKeyRepositoryTestContext {
  users: UserRepository;
  organizations: OrganizationRepository;
  apiKeys: ApiKeyRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seedOwner(ctx: ApiKeyRepositoryTestContext, suffix = '') {
  const user = await ctx.users.create({
    email: `apikey${suffix}@example.com`,
    hashedPassword: null,
    name: `U${suffix}`,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org = await ctx.organizations.create({
    name: `Org${suffix}`,
    slug: `apikey${suffix || '-default'}`,
    isPersonal: false,
  });
  return { user, org };
}

export function describeApiKeyRepositoryContract(
  label: string,
  buildContext: () => Promise<ApiKeyRepositoryTestContext>,
): void {
  describe(`ApiKeyRepository contract (${label})`, () => {
    let ctx: ApiKeyRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates an api key with scopes and ipAllowlist round-tripped as arrays', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'Backend',
        prefix: 'nrk_live_abc',
        hashedSecret: 'hashed',
        scopes: ['orders:read', 'orders:write'],
        ipAllowlist: ['10.0.0.1', '10.0.0.2'],
        expiresAt: null,
      });

      expect(created.scopes).toEqual(['orders:read', 'orders:write']);
      expect(created.ipAllowlist).toEqual(['10.0.0.1', '10.0.0.2']);
      expect(created.lastUsedAt).toBeNull();
      expect(created.revokedAt).toBeNull();

      const fetched = await ctx.apiKeys.findById(created.id);
      expect(fetched?.scopes).toEqual(['orders:read', 'orders:write']);
      expect(fetched?.ipAllowlist).toEqual(['10.0.0.1', '10.0.0.2']);
    });

    it('persists empty arrays as empty arrays (not null)', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'Minimal',
        prefix: 'nrk_live_min',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      const fetched = await ctx.apiKeys.findById(created.id);
      expect(fetched?.scopes).toEqual([]);
      expect(fetched?.ipAllowlist).toEqual([]);
    });

    it('finds by prefix and returns null for unknown prefix', async () => {
      const { user, org } = await seedOwner(ctx);
      await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'K',
        prefix: 'nrk_live_find',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      expect((await ctx.apiKeys.findByPrefix('nrk_live_find'))?.name).toBe('K');
      expect(await ctx.apiKeys.findByPrefix('nope')).toBeNull();
    });

    it('lists by organization', async () => {
      const { user, org } = await seedOwner(ctx, 'one');
      const other = await seedOwner(ctx, 'two');
      await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'A1',
        prefix: 'p1',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'A2',
        prefix: 'p2',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      await ctx.apiKeys.create({
        organizationId: other.org.id,
        createdByUserId: other.user.id,
        name: 'B',
        prefix: 'p3',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      const list = await ctx.apiKeys.listByOrganization(org.id);
      expect(list).toHaveLength(2);
    });

    it('touches lastUsedAt', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'K',
        prefix: 'p',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      expect(created.lastUsedAt).toBeNull();
      await ctx.apiKeys.touch(created.id);
      const after = await ctx.apiKeys.findById(created.id);
      expect(after?.lastUsedAt).not.toBeNull();
    });

    it('revokes an api key', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'K',
        prefix: 'p',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      await ctx.apiKeys.revoke(created.id);
      const after = await ctx.apiKeys.findById(created.id);
      expect(after?.revokedAt).not.toBeNull();
    });

    it('touch and revoke are idempotent on missing id', async () => {
      await expect(ctx.apiKeys.touch('nope')).resolves.toBeUndefined();
      await expect(ctx.apiKeys.revoke('nope')).resolves.toBeUndefined();
    });
  });
}
