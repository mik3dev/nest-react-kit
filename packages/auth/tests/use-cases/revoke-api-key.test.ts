import { describe, expect, it } from 'vitest';
import { ApiKeyRevokedError, NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RevokeApiKey } from '../../src/use-cases/revoke-api-key.js';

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
  const apiKey = await env.apiKeys.create({
    organizationId: org.id,
    createdByUserId: 'owner',
    name: 'k',
    prefix: 'pfx',
    hashedSecret: 'h',
    scopes: [],
    ipAllowlist: [],
    expiresAt: null,
  });
  const useCase = new RevokeApiKey(
    { memberships: env.memberships, apiKeys: env.apiKeys, auditEvents: env.auditEvents },
    {},
    {},
  );
  return { env, useCase, org, apiKey };
}

describe('RevokeApiKey', () => {
  it('revokes an api key when actor is owner', async () => {
    const { env, useCase, org, apiKey } = await setup();
    await useCase.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      apiKeyId: apiKey.id,
    });
    const stored = await env.apiKeys.findById(apiKey.id);
    expect(stored?.revokedAt).not.toBeNull();
  });

  it('rejects member actors', async () => {
    const { env, useCase, org, apiKey } = await setup();
    await env.memberships.create({
      userId: 'member',
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({
        actorUserId: 'member',
        organizationId: org.id,
        apiKeyId: apiKey.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws ApiKeyRevokedError when the key belongs to a different organization', async () => {
    const { env, useCase, apiKey } = await setup();
    const other = await env.organizations.create({
      name: 'B',
      slug: 'b',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: 'owner',
      organizationId: other.id,
      role: 'owner',
    });
    await expect(
      useCase.execute({
        actorUserId: 'owner',
        organizationId: other.id,
        apiKeyId: apiKey.id,
      }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyRevokedError when the api key id does not exist', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner',
        organizationId: org.id,
        apiKeyId: 'nope',
      }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });
});
