import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

export interface VerificationTokenRepositoryTestContext {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seedUser(
  ctx: VerificationTokenRepositoryTestContext,
  suffix = '',
) {
  return ctx.users.create({
    email: `vt${suffix}@example.com`,
    hashedPassword: null,
    name: `V${suffix}`,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
}

export function describeVerificationTokenRepositoryContract(
  label: string,
  buildContext: () => Promise<VerificationTokenRepositoryTestContext>,
): void {
  describe(`VerificationTokenRepository contract (${label})`, () => {
    let ctx: VerificationTokenRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds a verification token by hash', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'hashed-1',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: { foo: 'bar', count: 42 },
        expiresAt: new Date(Date.now() + 600_000),
      });

      expect(created.id).toBeTruthy();
      expect(created.metadata).toEqual({ foo: 'bar', count: 42 });

      const fetched = await ctx.verificationTokens.findByHashedToken('hashed-1');
      expect(fetched?.id).toBe(created.id);
      expect(fetched?.metadata).toEqual({ foo: 'bar', count: 42 });
      expect(fetched?.consumedAt).toBeNull();
    });

    it('returns null for unknown hashed token', async () => {
      expect(await ctx.verificationTokens.findByHashedToken('nope')).toBeNull();
    });

    it('persists empty metadata as empty object', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.verificationTokens.create({
        purpose: 'email_verification',
        hashedToken: 'h-empty',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      const fetched = await ctx.verificationTokens.findById(created.id);
      expect(fetched?.metadata).toEqual({});
    });

    it('stores invitation tokens with email and organizationId', async () => {
      const created = await ctx.verificationTokens.create({
        purpose: 'organization_invitation',
        hashedToken: 'invite-1',
        userId: null,
        email: 'invitee@example.com',
        organizationId: null,
        metadata: { role: 'admin' },
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      });
      expect(created.email).toBe('invitee@example.com');
      expect(created.userId).toBeNull();
      expect(created.metadata).toEqual({ role: 'admin' });
    });

    it('consumes a token', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.verificationTokens.create({
        purpose: 'password_reset',
        hashedToken: 'h-reset',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      await ctx.verificationTokens.consume(created.id);
      const after = await ctx.verificationTokens.findById(created.id);
      expect(after?.consumedAt).not.toBeNull();
    });

    it('deletes expired tokens and returns the count', async () => {
      const user = await seedUser(ctx);
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'past-1',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() - 60_000),
      });
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'past-2',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() - 60_000),
      });
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'future',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });

      const deleted = await ctx.verificationTokens.deleteExpired();
      expect(deleted).toBe(2);
      expect(await ctx.verificationTokens.findByHashedToken('future')).not.toBeNull();
      expect(await ctx.verificationTokens.findByHashedToken('past-1')).toBeNull();
    });

    it('deletes only pending tokens by (user, purpose)', async () => {
      const user = await seedUser(ctx);
      // pending magic link — should be deleted
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'pending-magic',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      // consumed magic link — should survive
      const consumed = await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'consumed-magic',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      await ctx.verificationTokens.consume(consumed.id);
      // different purpose — should survive
      await ctx.verificationTokens.create({
        purpose: 'password_reset',
        hashedToken: 'other-purpose',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });

      await ctx.verificationTokens.deletePendingByUserAndPurpose(
        user.id,
        'magic_link',
      );

      expect(
        await ctx.verificationTokens.findByHashedToken('pending-magic'),
      ).toBeNull();
      expect(
        await ctx.verificationTokens.findByHashedToken('consumed-magic'),
      ).not.toBeNull();
      expect(
        await ctx.verificationTokens.findByHashedToken('other-purpose'),
      ).not.toBeNull();
    });

    it('consume is idempotent on missing id', async () => {
      await expect(ctx.verificationTokens.consume('nope')).resolves.toBeUndefined();
    });
  });
}
