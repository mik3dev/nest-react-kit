import type { Provider } from '@nestjs/common';
import {
  ConfirmEmailChange,
  DeleteAccount,
  RequestEmailChange,
  type EmailSender,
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
  UnitOfWork,
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  API_KEY_REPOSITORY,
  AUDIT_EVENT_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from '../../database/database.tokens.js';
import { EMAIL_SENDER } from '../../email/email.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const accountProviders: Provider[] = [
  {
    provide: RequestEmailChange,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestEmailChange(
        { users, verificationTokens },
        { hasher, tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlMinutes: env.get('EMAIL_CHANGE_TTL_MINUTES'),
        },
      ),
  },
  {
    provide: ConfirmEmailChange,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      AUDIT_EVENT_REPOSITORY,
      UNIT_OF_WORK,
      TOKEN_GENERATOR,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      auditEvents: AuditEventRepository,
      uow: UnitOfWork,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new ConfirmEmailChange(
        { users, verificationTokens, auditEvents, uow },
        { tokens, clock },
        {},
      ),
  },
  {
    provide: DeleteAccount,
    inject: [
      USER_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      SESSION_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      API_KEY_REPOSITORY,
      AUDIT_EVENT_REPOSITORY,
      UNIT_OF_WORK,
      PASSWORD_HASHER,
    ],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      organizations: OrganizationRepository,
      sessions: SessionRepository,
      verificationTokens: VerificationTokenRepository,
      apiKeys: ApiKeyRepository,
      auditEvents: AuditEventRepository,
      uow: UnitOfWork,
      hasher: PasswordHasher,
    ) =>
      new DeleteAccount(
        { users, memberships, organizations, sessions, verificationTokens, apiKeys, auditEvents, uow },
        { hasher },
        {},
      ),
  },
];
