export const SCOPES = {
  ORGANIZATION_READ: 'organization:read',
  ORGANIZATION_WRITE: 'organization:write',
  MEMBERS_READ: 'members:read',
  MEMBERS_WRITE: 'members:write',
  MEMBERS_INVITE: 'members:invite',
  API_KEYS_READ: 'api_keys:read',
  API_KEYS_WRITE: 'api_keys:write',
  PROFILE_READ: 'profile:read',
  PROFILE_WRITE: 'profile:write',
} as const;

export type KnownScope = (typeof SCOPES)[keyof typeof SCOPES];
