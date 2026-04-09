import type { Provider } from '@nestjs/common';
import {
  InviteToOrganization,
  ListPendingInvitations,
  RevokeInvitation,
  type EmailSender,
} from '@repo/auth';
import type {
  Clock,
  MembershipRepository,
  OrganizationRepository,
  TokenGenerator,
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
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
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new InviteToOrganization(
        { users, organizations, memberships, verificationTokens },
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
    inject: [MEMBERSHIP_REPOSITORY, VERIFICATION_TOKEN_REPOSITORY, CLOCK],
    useFactory: (
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      clock: Clock,
    ) =>
      new RevokeInvitation(
        { memberships, verificationTokens },
        { clock },
        {} as Record<string, never>,
      ),
  },
];
