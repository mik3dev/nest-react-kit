import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  SessionRepository,
  UserRepository,
} from '@repo/core';

export interface SessionRepositoryTestContext {
  users: UserRepository;
  sessions: SessionRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seedUser(ctx: SessionRepositoryTestContext, suffix = '') {
  return ctx.users.create({
    email: `sess${suffix}@example.com`,
    hashedPassword: null,
    name: `S${suffix}`,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
}

export function describeSessionRepositoryContract(
  label: string,
  buildContext: () => Promise<SessionRepositoryTestContext>,
): void {
  describe(`SessionRepository contract (${label})`, () => {
    let ctx: SessionRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds a session by id', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'hashed',
        userAgent: 'Mozilla/5.0',
        ip: '10.0.0.1',
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      expect(created.id).toBeTruthy();
      const fetched = await ctx.sessions.findById(created.id);
      expect(fetched?.hashedRefreshToken).toBe('hashed');
      expect(fetched?.userAgent).toBe('Mozilla/5.0');
      expect(fetched?.ip).toBe('10.0.0.1');
    });

    it('returns null for a missing session', async () => {
      expect(await ctx.sessions.findById('nope')).toBeNull();
    });

    it('updates currentOrganizationId and other fields via update', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'h1',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const updated = await ctx.sessions.update(created.id, {
        currentOrganizationId: 'org-2',
        hashedRefreshToken: 'h2',
      });
      expect(updated.currentOrganizationId).toBe('org-2');
      expect(updated.hashedRefreshToken).toBe('h2');
    });

    it('touches lastUsedAt', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'h',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const initial = created.lastUsedAt.getTime();
      await new Promise((resolve) => setTimeout(resolve, 10));
      await ctx.sessions.touch(created.id);
      const after = await ctx.sessions.findById(created.id);
      expect(after!.lastUsedAt.getTime()).toBeGreaterThan(initial);
    });

    it('deletes a single session', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'h',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await ctx.sessions.delete(created.id);
      expect(await ctx.sessions.findById(created.id)).toBeNull();
    });

    it('delete is idempotent on missing id', async () => {
      await expect(ctx.sessions.delete('nope')).resolves.toBeUndefined();
    });

    it('deletes all sessions for a user', async () => {
      const a = await seedUser(ctx, 'a');
      const b = await seedUser(ctx, 'b');
      for (const userId of [a.id, a.id, b.id]) {
        await ctx.sessions.create({
          userId,
          currentOrganizationId: 'o',
          hashedRefreshToken: 'h',
          userAgent: null,
          ip: null,
          expiresAt: new Date(Date.now() + 86_400_000),
        });
      }
      await ctx.sessions.deleteAllForUser(a.id);
      expect(await ctx.sessions.listByUser(a.id)).toEqual([]);
      expect((await ctx.sessions.listByUser(b.id)).length).toBe(1);
    });

    it('lists only the sessions of a specific user', async () => {
      const a = await seedUser(ctx, 'a');
      const b = await seedUser(ctx, 'b');
      await ctx.sessions.create({
        userId: a.id,
        currentOrganizationId: 'o',
        hashedRefreshToken: 'h1',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await ctx.sessions.create({
        userId: b.id,
        currentOrganizationId: 'o',
        hashedRefreshToken: 'h2',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const listA = await ctx.sessions.listByUser(a.id);
      expect(listA).toHaveLength(1);
      expect(listA[0]!.hashedRefreshToken).toBe('h1');
    });
  });
}
