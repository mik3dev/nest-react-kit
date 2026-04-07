import { describe, expect, it } from 'vitest';
import { buildTestEnv } from './build-test-env.js';

describe('buildTestEnv', () => {
  it('returns a fresh set of empty doubles', () => {
    const env = buildTestEnv();
    expect(env.users.users.size).toBe(0);
    expect(env.organizations.organizations.size).toBe(0);
    expect(env.memberships.memberships.size).toBe(0);
    expect(env.sessions.sessions.size).toBe(0);
    expect(env.apiKeys.apiKeys.size).toBe(0);
    expect(env.verificationTokens.tokens.size).toBe(0);
    expect(env.emails.sent).toEqual([]);
  });

  it('two calls produce independent instances', () => {
    const a = buildTestEnv();
    const b = buildTestEnv();
    expect(a.users).not.toBe(b.users);
    expect(a.clock).not.toBe(b.clock);
  });
});

describe('FakePasswordHasher', () => {
  it('round-trips a password', async () => {
    const { hasher } = buildTestEnv();
    const hashed = await hasher.hash('secret');
    expect(hashed).toBe('fake:secret');
    expect(await hasher.verify('secret', hashed)).toBe(true);
    expect(await hasher.verify('wrong', hashed)).toBe(false);
  });
});

describe('DeterministicTokenGenerator', () => {
  it('emits a predictable sequence', () => {
    const { tokens } = buildTestEnv();
    expect(tokens.generate()).toEqual({
      plain: 'token_1',
      hashed: 'hashed:token_1',
    });
    expect(tokens.generate()).toEqual({
      plain: 'token_2',
      hashed: 'hashed:token_2',
    });
    expect(tokens.hash('anything')).toBe('hashed:anything');
  });
});

describe('FixedClock', () => {
  it('returns the initial time and advances on demand', () => {
    const start = new Date('2026-04-07T00:00:00.000Z');
    const { clock } = buildTestEnv({ now: start });
    expect(clock.now().toISOString()).toBe('2026-04-07T00:00:00.000Z');
    clock.advance(60_000);
    expect(clock.now().toISOString()).toBe('2026-04-07T00:01:00.000Z');
    clock.set(new Date('2027-01-01T00:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('SequenceIdGenerator', () => {
  it('emits ids with the configured prefix', () => {
    const { ids } = buildTestEnv({ idPrefix: 'test' });
    expect(ids.generate()).toBe('test_1');
    expect(ids.generate()).toBe('test_2');
  });
});

describe('CollectingEmailSender', () => {
  it('stores sent messages and finds the last one by recipient', async () => {
    const { emails } = buildTestEnv();
    await emails.send({
      to: 'a@example.com',
      subject: 'A',
      html: '<p>A</p>',
      text: 'A',
    });
    await emails.send({
      to: 'b@example.com',
      subject: 'B1',
      html: '<p>B1</p>',
      text: 'B1',
    });
    await emails.send({
      to: 'b@example.com',
      subject: 'B2',
      html: '<p>B2</p>',
      text: 'B2',
    });
    expect(emails.sent).toHaveLength(3);
    expect(emails.lastTo('b@example.com')?.subject).toBe('B2');
    expect(emails.lastTo('nope@example.com')).toBeUndefined();
    emails.clear();
    expect(emails.sent).toHaveLength(0);
  });
});

describe('InMemoryUserRepository', () => {
  it('finds users by id and email (case-insensitive)', async () => {
    const { users } = buildTestEnv();
    const created = await users.create({
      email: 'Miguel@Example.com',
      hashedPassword: 'fake:pw',
      name: 'Miguel',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    expect((await users.findById(created.id))?.id).toBe(created.id);
    expect((await users.findByEmail('miguel@example.com'))?.id).toBe(created.id);
    expect((await users.findByEmail('MIGUEL@EXAMPLE.COM'))?.id).toBe(created.id);
  });

  it('increments and resets failed attempts', async () => {
    const { users } = buildTestEnv();
    const created = await users.create({
      email: 'a@b.com',
      hashedPassword: null,
      name: 'A',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    expect(await users.incrementFailedAttempts(created.id)).toBe(1);
    expect(await users.incrementFailedAttempts(created.id)).toBe(2);
    await users.resetFailedAttempts(created.id);
    expect((await users.findById(created.id))?.failedLoginAttempts).toBe(0);
  });
});

describe('InMemoryMembershipRepository', () => {
  it('counts owners per organization', async () => {
    const { memberships } = buildTestEnv();
    await memberships.create({
      userId: 'u1',
      organizationId: 'o1',
      role: 'owner',
    });
    await memberships.create({
      userId: 'u2',
      organizationId: 'o1',
      role: 'admin',
    });
    await memberships.create({
      userId: 'u3',
      organizationId: 'o1',
      role: 'owner',
    });
    expect(await memberships.countOwners('o1')).toBe(2);
    expect(await memberships.countOwners('o2')).toBe(0);
  });
});

describe('InMemoryVerificationTokenRepository', () => {
  it('deletes expired tokens', async () => {
    const { verificationTokens } = buildTestEnv();
    const past = new Date('2020-01-01T00:00:00.000Z');
    const future = new Date('2099-01-01T00:00:00.000Z');
    await verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: 'h1',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: past,
    });
    await verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: 'h2',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: future,
    });
    expect(await verificationTokens.deleteExpired()).toBe(1);
    expect(await verificationTokens.findByHashedToken('h2')).not.toBeNull();
    expect(await verificationTokens.findByHashedToken('h1')).toBeNull();
  });

  it('deletes pending tokens by user+purpose', async () => {
    const { verificationTokens } = buildTestEnv();
    const future = new Date('2099-01-01T00:00:00.000Z');
    await verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: 'a',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: future,
    });
    await verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: 'b',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: future,
    });
    await verificationTokens.deletePendingByUserAndPurpose('u1', 'magic_link');
    expect(await verificationTokens.findByHashedToken('a')).toBeNull();
    expect(await verificationTokens.findByHashedToken('b')).not.toBeNull();
  });
});

describe('InMemoryUnitOfWork', () => {
  it('invokes the work callback and returns its result', async () => {
    const { uow } = buildTestEnv();
    const result = await uow.run(async (ctx) => {
      expect(ctx._tag).toBe('TransactionContext');
      return 42;
    });
    expect(result).toBe(42);
  });
});
