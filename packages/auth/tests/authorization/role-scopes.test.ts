import { describe, expect, it } from 'vitest';
import {
  SCOPES,
  ROLE_SCOPES,
  can,
} from '../../src/authorization/index.js';
import type { Principal } from '../../src/authorization/index.js';

describe('SCOPES', () => {
  it('exposes the initial scope catalog', () => {
    expect(SCOPES.ORGANIZATION_READ).toBe('organization:read');
    expect(SCOPES.ORGANIZATION_WRITE).toBe('organization:write');
    expect(SCOPES.MEMBERS_READ).toBe('members:read');
    expect(SCOPES.MEMBERS_WRITE).toBe('members:write');
    expect(SCOPES.MEMBERS_INVITE).toBe('members:invite');
    expect(SCOPES.API_KEYS_READ).toBe('api_keys:read');
    expect(SCOPES.API_KEYS_WRITE).toBe('api_keys:write');
    expect(SCOPES.PROFILE_READ).toBe('profile:read');
    expect(SCOPES.PROFILE_WRITE).toBe('profile:write');
  });
});

describe('ROLE_SCOPES', () => {
  it('owner has every scope', () => {
    const ownerScopes = ROLE_SCOPES.owner;
    expect(ownerScopes).toContain('organization:read');
    expect(ownerScopes).toContain('organization:write');
    expect(ownerScopes).toContain('members:read');
    expect(ownerScopes).toContain('members:write');
    expect(ownerScopes).toContain('members:invite');
    expect(ownerScopes).toContain('api_keys:read');
    expect(ownerScopes).toContain('api_keys:write');
    expect(ownerScopes).toContain('profile:read');
    expect(ownerScopes).toContain('profile:write');
  });

  it('admin has every scope except organization:write', () => {
    const adminScopes = ROLE_SCOPES.admin;
    expect(adminScopes).toContain('organization:read');
    expect(adminScopes).not.toContain('organization:write');
    expect(adminScopes).toContain('members:read');
    expect(adminScopes).toContain('members:write');
    expect(adminScopes).toContain('members:invite');
    expect(adminScopes).toContain('api_keys:read');
    expect(adminScopes).toContain('api_keys:write');
  });

  it('member only has read scopes plus profile:write', () => {
    const memberScopes = ROLE_SCOPES.member;
    expect(memberScopes).toContain('organization:read');
    expect(memberScopes).toContain('members:read');
    expect(memberScopes).toContain('api_keys:read');
    expect(memberScopes).toContain('profile:read');
    expect(memberScopes).toContain('profile:write');
    expect(memberScopes).not.toContain('organization:write');
    expect(memberScopes).not.toContain('members:write');
    expect(memberScopes).not.toContain('members:invite');
    expect(memberScopes).not.toContain('api_keys:write');
  });
});

describe('can()', () => {
  const userOwner: Principal = {
    type: 'user',
    userId: 'u1',
    sessionId: 's1',
    organizationId: 'o1',
    role: 'owner',
  };

  const userMember: Principal = {
    type: 'user',
    userId: 'u2',
    sessionId: 's2',
    organizationId: 'o1',
    role: 'member',
  };

  const apiKey: Principal = {
    type: 'api_key',
    apiKeyId: 'k1',
    organizationId: 'o1',
    scopes: ['orders:read', 'orders:write'],
  };

  it('returns true when a user role includes the scope', () => {
    expect(can(userOwner, 'organization:write')).toBe(true);
    expect(can(userMember, 'profile:write')).toBe(true);
  });

  it('returns false when a user role does not include the scope', () => {
    expect(can(userMember, 'organization:write')).toBe(false);
    expect(can(userMember, 'api_keys:write')).toBe(false);
  });

  it('returns true when an api key has the explicit scope', () => {
    expect(can(apiKey, 'orders:read')).toBe(true);
  });

  it('returns false when an api key does not have the scope', () => {
    expect(can(apiKey, 'orders:delete')).toBe(false);
  });

  it('api keys are not granted scopes via role inheritance', () => {
    expect(can(apiKey, 'organization:read')).toBe(false);
  });
});
