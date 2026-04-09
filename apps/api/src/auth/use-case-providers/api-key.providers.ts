import type { Provider } from '@nestjs/common';
import {
  AuthenticateApiKey,
  IssueApiKey,
  ListApiKeys,
  ListUserSessions,
  RevokeApiKey,
  UpdateUserProfile,
} from '@repo/auth';
import type {
  ApiKeyRepository,
  AuditEventRepository,
  Clock,
  MembershipRepository,
  OrganizationRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UserRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  API_KEY_REPOSITORY,
  AUDIT_EVENT_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  USER_REPOSITORY,
} from '../../database/database.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const apiKeyProviders: Provider[] = [
  {
    provide: IssueApiKey,
    inject: [
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      API_KEY_REPOSITORY,
      AUDIT_EVENT_REPOSITORY,
      TOKEN_GENERATOR,
      PASSWORD_HASHER,
      CLOCK,
      EnvService,
    ],
    useFactory: (
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      apiKeys: ApiKeyRepository,
      auditEvents: AuditEventRepository,
      tokens: TokenGenerator,
      hasher: PasswordHasher,
      clock: Clock,
      _env: EnvService,
    ) =>
      new IssueApiKey(
        { organizations, memberships, apiKeys, auditEvents },
        { tokens, hasher, clock },
        { keyPrefix: 'nrk_live_' },
      ),
  },
  {
    provide: RevokeApiKey,
    inject: [MEMBERSHIP_REPOSITORY, API_KEY_REPOSITORY, AUDIT_EVENT_REPOSITORY],
    useFactory: (
      memberships: MembershipRepository,
      apiKeys: ApiKeyRepository,
      auditEvents: AuditEventRepository,
    ) => new RevokeApiKey({ memberships, apiKeys, auditEvents }, {}, {}),
  },
  {
    provide: ListApiKeys,
    inject: [MEMBERSHIP_REPOSITORY, API_KEY_REPOSITORY],
    useFactory: (
      memberships: MembershipRepository,
      apiKeys: ApiKeyRepository,
    ) => new ListApiKeys({ memberships, apiKeys }, {}, {}),
  },
  {
    provide: AuthenticateApiKey,
    inject: [API_KEY_REPOSITORY, PASSWORD_HASHER, CLOCK],
    useFactory: (
      apiKeys: ApiKeyRepository,
      hasher: PasswordHasher,
      clock: Clock,
    ) =>
      new AuthenticateApiKey(
        { apiKeys },
        { hasher, clock },
        {},
      ),
  },
  {
    provide: UpdateUserProfile,
    inject: [USER_REPOSITORY],
    useFactory: (users: UserRepository) =>
      new UpdateUserProfile({ users }, {}, {}),
  },
  {
    provide: ListUserSessions,
    inject: [SESSION_REPOSITORY],
    useFactory: (sessions: SessionRepository) =>
      new ListUserSessions({ sessions }, {}, {}),
  },
];
