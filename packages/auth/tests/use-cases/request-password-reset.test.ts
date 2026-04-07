import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RequestPasswordReset } from '../../src/use-cases/request-password-reset.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlMinutes: 30,
};

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:old',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const useCase = new RequestPasswordReset(
    { users: env.users, verificationTokens: env.verificationTokens },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, user };
}

describe('RequestPasswordReset', () => {
  it('creates a token and sends an email for a known user', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('password_reset');
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      30 * 60_000,
    );

    expect(env.emails.sent).toHaveLength(1);
    expect(env.emails.sent[0]?.html).toContain(
      'https://app.test/reset-password?token=token_1',
    );
  });

  it('silently succeeds for an unknown email (no enumeration)', async () => {
    const { env, useCase } = await setup();
    await expect(
      useCase.execute({ email: 'nobody@example.com' }),
    ).resolves.toBeUndefined();
    expect(env.verificationTokens.tokens.size).toBe(0);
    expect(env.emails.sent).toHaveLength(0);
  });

  it('invalidates prior pending reset tokens', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });
    await useCase.execute({ email: 'miguel@example.com' });
    expect(env.verificationTokens.tokens.size).toBe(1);
  });
});
