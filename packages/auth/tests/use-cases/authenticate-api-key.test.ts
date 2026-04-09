import { describe, expect, it } from 'vitest';
import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  IpNotAllowedError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { IssueApiKey } from '../../src/use-cases/issue-api-key.js';
import { AuthenticateApiKey } from '../../src/use-cases/authenticate-api-key.js';

const ISSUE_CONFIG = { keyPrefix: 'nrk_live_' };

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'owner',
    organizationId: org.id,
    role: 'owner',
  });
  const issue = new IssueApiKey(
    {
      organizations: env.organizations,
      memberships: env.memberships,
      apiKeys: env.apiKeys,
      auditEvents: env.auditEvents,
    },
    { tokens: env.tokens, hasher: env.hasher, clock: env.clock },
    ISSUE_CONFIG,
  );
  const authenticate = new AuthenticateApiKey(
    { apiKeys: env.apiKeys },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  return { env, org, issue, authenticate };
}

describe('AuthenticateApiKey', () => {
  it('returns an api_key Principal on success', async () => {
    const { env, org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'Backend',
      scopes: ['orders:read'],
      ipAllowlist: [],
      expiresAt: null,
    });

    const principal = await authenticate.execute({
      plainKey: issued.plainKey,
      ip: '10.0.0.1',
    });

    expect(principal.type).toBe('api_key');
    if (principal.type !== 'api_key') throw new Error('expected api_key');
    expect(principal.apiKeyId).toBe(issued.apiKey.id);
    expect(principal.organizationId).toBe(org.id);
    expect(principal.scopes).toEqual(['orders:read']);

    const stored = await env.apiKeys.findById(issued.apiKey.id);
    expect(stored?.lastUsedAt).not.toBeNull();
  });

  it('throws ApiKeyRevokedError when the key is unknown', async () => {
    const { authenticate } = await setup();
    await expect(
      authenticate.execute({ plainKey: 'nrk_live_nope', ip: '1.2.3.4' }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyRevokedError when the secret does not match', async () => {
    const { env, authenticate, org } = await setup();
    // craft a stored key whose hashed secret will not match the plain
    await env.apiKeys.create({
      organizationId: org.id,
      createdByUserId: 'owner',
      name: 'tampered',
      prefix: 'nrk_live_tampered',
      hashedSecret: 'fake:something-else',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    await expect(
      authenticate.execute({
        plainKey: 'nrk_live_tampered',
        ip: '1.2.3.4',
      }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyRevokedError when the key was revoked', async () => {
    const { env, org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    await env.apiKeys.revoke(issued.apiKey.id);
    await expect(
      authenticate.execute({ plainKey: issued.plainKey, ip: '1.2.3.4' }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyExpiredError when the key has expired', async () => {
    const { env, org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: [],
      expiresAt: new Date(env.clock.now().getTime() + 60_000),
    });
    env.clock.advance(120_000);
    await expect(
      authenticate.execute({ plainKey: issued.plainKey, ip: '1.2.3.4' }),
    ).rejects.toBeInstanceOf(ApiKeyExpiredError);
  });

  it('throws IpNotAllowedError when the caller IP is not in the allowlist', async () => {
    const { org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: ['10.0.0.1'],
      expiresAt: null,
    });
    await expect(
      authenticate.execute({ plainKey: issued.plainKey, ip: '10.0.0.2' }),
    ).rejects.toBeInstanceOf(IpNotAllowedError);
  });

  it('allows requests when ipAllowlist is empty (any ip)', async () => {
    const { org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    const principal = await authenticate.execute({
      plainKey: issued.plainKey,
      ip: '10.0.0.99',
    });
    expect(principal.type).toBe('api_key');
  });
});
