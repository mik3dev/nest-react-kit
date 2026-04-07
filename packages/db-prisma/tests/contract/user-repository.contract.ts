import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { UserRepository } from '@repo/core';

export interface UserRepositoryTestContext {
  users: UserRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

export function describeUserRepositoryContract(
  label: string,
  buildContext: () => Promise<UserRepositoryTestContext>,
): void {
  describe(`UserRepository contract (${label})`, () => {
    let ctx: UserRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('returns null when finding a missing user by id', async () => {
      expect(await ctx.users.findById('does-not-exist')).toBeNull();
    });

    it('returns null when finding a missing user by email', async () => {
      expect(await ctx.users.findByEmail('nope@example.com')).toBeNull();
    });

    it('creates and retrieves a user', async () => {
      const created = await ctx.users.create({
        email: 'miguel@example.com',
        hashedPassword: 'hash',
        name: 'Miguel',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });

      expect(created.id).toBeTruthy();
      expect(created.email).toBe('miguel@example.com');
      expect(created.createdAt).toBeInstanceOf(Date);

      const fetched = await ctx.users.findById(created.id);
      expect(fetched?.email).toBe('miguel@example.com');
    });

    it('lowercases the email on create', async () => {
      const created = await ctx.users.create({
        email: 'MIGUEL@Example.COM',
        hashedPassword: null,
        name: 'M',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      expect(created.email).toBe('miguel@example.com');
    });

    it('finds users by email case-insensitively', async () => {
      await ctx.users.create({
        email: 'CASE@example.com',
        hashedPassword: null,
        name: 'C',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      const found = await ctx.users.findByEmail('case@example.com');
      expect(found).not.toBeNull();
    });

    it('updates only the fields provided in the patch', async () => {
      const created = await ctx.users.create({
        email: 'a@b.com',
        hashedPassword: 'old',
        name: 'A',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      const updated = await ctx.users.update(created.id, {
        name: 'A2',
        hashedPassword: 'new',
      });
      expect(updated.name).toBe('A2');
      expect(updated.hashedPassword).toBe('new');
      expect(updated.email).toBe('a@b.com');
    });

    it('increments failed attempts and resets them', async () => {
      const created = await ctx.users.create({
        email: 'x@y.com',
        hashedPassword: 'h',
        name: 'X',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      expect(await ctx.users.incrementFailedAttempts(created.id)).toBe(1);
      expect(await ctx.users.incrementFailedAttempts(created.id)).toBe(2);
      await ctx.users.resetFailedAttempts(created.id);
      const fetched = await ctx.users.findById(created.id);
      expect(fetched?.failedLoginAttempts).toBe(0);
      expect(fetched?.lockedUntil).toBeNull();
    });

    it('allows clearing optional fields by setting them to null', async () => {
      const created = await ctx.users.create({
        email: 'lock@example.com',
        hashedPassword: 'h',
        name: 'L',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: new Date('2027-01-01T00:00:00.000Z'),
      });
      const updated = await ctx.users.update(created.id, { lockedUntil: null });
      expect(updated.lockedUntil).toBeNull();
    });
  });
}
