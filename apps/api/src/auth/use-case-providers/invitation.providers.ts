import type { Provider } from '@nestjs/common';
import {
  InviteToOrganization,
  ListPendingInvitations,
  RevokeInvitation,
  type EmailSender,
} from '@repo/auth';
import type {
  AuditEventRepository,
  Clock,
  MembershipRepository,
  OrganizationRepository,
  TokenGenerator,
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  AUDIT_EVENT_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from '../../database/database.tokens.js';
import { EMAIL_SENDER } from '../../email/email.tokens.js';
import { CLOCK, TOKEN_GENERATOR } from '../../infra/infra.tokens.js';

export const invitationProviders: Provider[] = [
  {
    provide: InviteToOrganization,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      AUDIT_EVENT_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      auditEvents: AuditEventRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new InviteToOrganization(
        { users, organizations, memberships, verificationTokens, auditEvents },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlDays: env.get('INVITATION_TTL_DAYS'),
        },
      ),
  },
  {
    provide: ListPendingInvitations,
    inject: [MEMBERSHIP_REPOSITORY, VERIFICATION_TOKEN_REPOSITORY, CLOCK],
    useFactory: (
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      clock: Clock,
    ) =>
      new ListPendingInvitations(
        { memberships, verificationTokens },
        { clock },
        {} as Record<string, never>,
      ),
  },
  {
    provide: RevokeInvitation,
    inject: [MEMBERSHIP_REPOSITORY, VERIFICATION_TOKEN_REPOSITORY, AUDIT_EVENT_REPOSITORY, CLOCK],
    useFactory: (
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      auditEvents: AuditEventRepository,
      clock: Clock,
    ) =>
      new RevokeInvitation(
        { memberships, verificationTokens, auditEvents },
        { clock },
        {} as Record<string, never>,
      ),
  },
];
