import { describe, expect, it } from 'vitest';
import {
  NotAMemberError,
  OrganizationNotFoundError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { IssueApiKey } from '../../src/use-cases/issue-api-key.js';

const CONFIG = { keyPrefix: 'nrk_live_' };

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const ownerUser = await env.users.create({
    email: 'owner@example.com',
    hashedPassword: 'fake:pw',
    name: 'Owner',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  await env.memberships.create({
    userId: ownerUser.id,
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new IssueApiKey(
    {
      organizations: env.organizations,
      memberships: env.memberships,
      apiKeys: env.apiKeys,
      auditEvents: env.auditEvents,
    },
    { tokens: env.tokens, hasher: env.hasher, clock: env.clock },
    CONFIG,
  );
  return { env, useCase, org, ownerUser };
}

describe('IssueApiKey', () => {
  it('creates an api key and returns the plain secret exactly once', async () => {
    const { env, useCase, org, ownerUser } = await setup();
    const result = await useCase.execute({
      actorUserId: ownerUser.id,
      organizationId: org.id,
      name: 'Production backend',
      scopes: ['orders:read', 'orders:write'],
      ipAllowlist: ['10.0.0.1'],
      expiresAt: null,
    });

    expect(result.plainKey).toBe('nrk_live_token_1');
    expect(result.apiKey.prefix).toBe('nrk_live_token_1');
    expect(result.apiKey.hashedSecret).toBe('fake:nrk_live_token_1');
    expect(result.apiKey.organizationId).toBe(org.id);
    expect(result.apiKey.createdByUserId).toBe(ownerUser.id);
    expect(result.apiKey.name).toBe('Production backend');
    expect(result.apiKey.scopes).toEqual(['orders:read', 'orders:write']);
    expect(result.apiKey.ipAllowlist).toEqual(['10.0.0.1']);
    expect(result.apiKey.expiresAt).toBeNull();
    expect(result.apiKey.revokedAt).toBeNull();
    expect(env.apiKeys.apiKeys.size).toBe(1);
  });

  it('allows admin actors to issue keys', async () => {
    const { env, useCase, org } = await setup();
    const admin = await env.users.create({
      email: 'admin@example.com',
      hashedPassword: 'fake:pw',
      name: 'Admin',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: admin.id,
      organizationId: org.id,
      role: 'admin',
    });
    const result = await useCase.execute({
      actorUserId: admin.id,
      organizationId: org.id,
      name: 'Sandbox',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    expect(result.apiKey.id).toBeDefined();
  });

  it('rejects regular members', async () => {
    const { env, useCase, org } = await setup();
    const member = await env.users.create({
      email: 'member@example.com',
      hashedPassword: 'fake:pw',
      name: 'Member',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: member.id,
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({
        actorUserId: member.id,
        organizationId: org.id,
        name: 'X',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws OrganizationNotFoundError for unknown org', async () => {
    const { useCase, ownerUser } = await setup();
    await expect(
      useCase.execute({
        actorUserId: ownerUser.id,
        organizationId: 'nope',
        name: 'X',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});
