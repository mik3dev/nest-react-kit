import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RequestMagicLink } from '../../src/use-cases/request-magic-link.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlMinutes: 15,
};

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:pw',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const useCase = new RequestMagicLink(
    {
      users: env.users,
      verificationTokens: env.verificationTokens,
    },
    {
      tokens: env.tokens,
      clock: env.clock,
      emailSender: env.emails,
    },
    CONFIG,
  );
  return { env, useCase, user };
}

describe('RequestMagicLink', () => {
  it('creates a verification token and sends an email on success', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('magic_link');
    expect(token.userId).toBe(user.id);
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      15 * 60_000,
    );
    expect(token.hashedToken).toBe('hashed:token_1');

    expect(env.emails.sent).toHaveLength(1);
    const msg = env.emails.sent[0]!;
    expect(msg.to).toBe('miguel@example.com');
    expect(msg.subject).toContain('nest-react-kit');
    expect(msg.html).toContain('https://app.test/magic-link?token=token_1');
    expect(msg.text).toContain('https://app.test/magic-link?token=token_1');
  });

  it('normalizes email to lowercase', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'MIGUEL@Example.COM' });
    expect(env.emails.sent[0]?.to).toBe('miguel@example.com');
  });

  it('throws UserNotFoundError for an unknown email', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ email: 'nobody@example.com' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('invalidates pending magic links before minting a new one', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });
    await useCase.execute({ email: 'miguel@example.com' });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const remaining = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(remaining.hashedToken).toBe('hashed:token_2');
  });

  it('does not touch tokens for other purposes', async () => {
    const { env, useCase, user } = await setup();
    await env.verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: 'hashed:other',
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: new Date(env.clock.now().getTime() + 60_000),
    });
    await useCase.execute({ email: 'miguel@example.com' });
    expect(env.verificationTokens.tokens.size).toBe(2);
  });
});
