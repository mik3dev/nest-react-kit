import type { Id, Role } from '@repo/core';

export interface UserPrincipal {
  type: 'user';
  userId: Id;
  sessionId: Id;
  organizationId: Id;
  role: Role;
}

export interface ApiKeyPrincipal {
  type: 'api_key';
  apiKeyId: Id;
  organizationId: Id;
  scopes: readonly string[];
}

export type Principal = UserPrincipal | ApiKeyPrincipal;
