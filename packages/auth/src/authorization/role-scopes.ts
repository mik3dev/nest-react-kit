import type { Role } from '@repo/core';
import type { Principal } from './principal.js';
import { SCOPES } from './scopes.js';

export const ROLE_SCOPES: Readonly<Record<Role, readonly string[]>> = {
  owner: [
    SCOPES.ORGANIZATION_READ,
    SCOPES.ORGANIZATION_WRITE,
    SCOPES.MEMBERS_READ,
    SCOPES.MEMBERS_WRITE,
    SCOPES.MEMBERS_INVITE,
    SCOPES.API_KEYS_READ,
    SCOPES.API_KEYS_WRITE,
    SCOPES.PROFILE_READ,
    SCOPES.PROFILE_WRITE,
  ],
  admin: [
    SCOPES.ORGANIZATION_READ,
    SCOPES.MEMBERS_READ,
    SCOPES.MEMBERS_WRITE,
    SCOPES.MEMBERS_INVITE,
    SCOPES.API_KEYS_READ,
    SCOPES.API_KEYS_WRITE,
    SCOPES.PROFILE_READ,
    SCOPES.PROFILE_WRITE,
  ],
  member: [
    SCOPES.ORGANIZATION_READ,
    SCOPES.MEMBERS_READ,
    SCOPES.API_KEYS_READ,
    SCOPES.PROFILE_READ,
    SCOPES.PROFILE_WRITE,
  ],
};

export function can(principal: Principal, requiredScope: string): boolean {
  if (principal.type === 'api_key') {
    return principal.scopes.includes(requiredScope);
  }
  return ROLE_SCOPES[principal.role].includes(requiredScope);
}
