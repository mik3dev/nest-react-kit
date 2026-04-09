import type { Provider } from '@nestjs/common';
import {
  ChangePassword,
  GetMyProfile,
  LoginWithPassword,
  Logout,
  LogoutAllSessions,
  RefreshSession,
  RegisterUser,
} from '@repo/auth';
import type {
  AuditEventRepository,
  Clock,
  MembershipRepository,
  OrganizationRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UnitOfWork,
  UserRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  AUDIT_EVENT_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
} from '../../database/database.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const identityProviders: Provider[] = [
  {
    provide: RegisterUser,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      UNIT_OF_WORK,
      PASSWORD_HASHER,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      uow: UnitOfWork,
      hasher: PasswordHasher,
      clock: Clock,
    ) =>
      new RegisterUser(
        { users, organizations, memberships, uow },
        { hasher, clock },
        {},
      ),
  },
  {
    provide: LoginWithPassword,
    inject: [
      USER_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      SESSION_REPOSITORY,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      sessions: SessionRepository,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
      env: EnvService,
    ) =>
      new LoginWithPassword(
        { users, memberships, sessions },
        { hasher, tokens, clock },
        {
          maxFailedAttempts: env.get('MAX_FAILED_LOGIN_ATTEMPTS'),
          lockoutMinutes: env.get('LOCKOUT_MINUTES'),
          refreshTtlDays: env.get('SESSION_REFRESH_TTL_DAYS'),
        },
      ),
  },
  {
    provide: RefreshSession,
    inject: [SESSION_REPOSITORY, TOKEN_GENERATOR, CLOCK],
    useFactory: (
      sessions: SessionRepository,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new RefreshSession(
        { sessions },
        { tokens, clock },
        {},
      ),
  },
  {
    provide: Logout,
    inject: [SESSION_REPOSITORY],
    useFactory: (sessions: SessionRepository) =>
      new Logout({ sessions }, {}, {}),
  },
  {
    provide: LogoutAllSessions,
    inject: [SESSION_REPOSITORY],
    useFactory: (sessions: SessionRepository) =>
      new LogoutAllSessions({ sessions }, {}, {}),
  },
  {
    provide: ChangePassword,
    inject: [USER_REPOSITORY, SESSION_REPOSITORY, AUDIT_EVENT_REPOSITORY, UNIT_OF_WORK, PASSWORD_HASHER],
    useFactory: (
      users: UserRepository,
      sessions: SessionRepository,
      auditEvents: AuditEventRepository,
      uow: UnitOfWork,
      hasher: PasswordHasher,
    ) =>
      new ChangePassword(
        { users, sessions, auditEvents, uow },
        { hasher },
        {},
      ),
  },
  {
    provide: GetMyProfile,
    inject: [USER_REPOSITORY, MEMBERSHIP_REPOSITORY, ORGANIZATION_REPOSITORY],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      organizations: OrganizationRepository,
    ) =>
      new GetMyProfile(
        { users, memberships, organizations },
        {},
        {},
      ),
  },
];
