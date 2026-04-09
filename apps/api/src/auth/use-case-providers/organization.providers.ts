import type { Provider } from '@nestjs/common';
import {
  AcceptInvitation,
  CreateOrganization,
  GetOrganization,
  ListOrganizationMembers,
  RemoveMember,
  SwitchCurrentOrganization,
  TransferOrganizationOwnership,
  UpdateMemberRole,
  UpdateOrganization,
} from '@repo/auth';
import type {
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

import {
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from '../../database/database.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const organizationProviders: Provider[] = [
  {
    provide: CreateOrganization,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      UNIT_OF_WORK,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      uow: UnitOfWork,
    ) =>
      new CreateOrganization(
        { users, organizations, memberships, uow },
        {},
        {},
      ),
  },
  {
    provide: SwitchCurrentOrganization,
    inject: [SESSION_REPOSITORY, MEMBERSHIP_REPOSITORY],
    useFactory: (
      sessions: SessionRepository,
      memberships: MembershipRepository,
    ) =>
      new SwitchCurrentOrganization(
        { sessions, memberships },
        {},
        {},
      ),
  },
  {
    provide: AcceptInvitation,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      UNIT_OF_WORK,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      uow: UnitOfWork,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new AcceptInvitation(
        { users, organizations, memberships, verificationTokens, uow },
        { hasher, tokens, clock },
        {},
      ),
  },
  {
    provide: GetOrganization,
    inject: [ORGANIZATION_REPOSITORY, MEMBERSHIP_REPOSITORY],
    useFactory: (
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
    ) => new GetOrganization({ organizations, memberships }, {}, {}),
  },
  {
    provide: UpdateMemberRole,
    inject: [MEMBERSHIP_REPOSITORY],
    useFactory: (memberships: MembershipRepository) =>
      new UpdateMemberRole({ memberships }, {}, {}),
  },
  {
    provide: RemoveMember,
    inject: [MEMBERSHIP_REPOSITORY],
    useFactory: (memberships: MembershipRepository) =>
      new RemoveMember({ memberships }, {}, {}),
  },
  {
    provide: ListOrganizationMembers,
    inject: [MEMBERSHIP_REPOSITORY, USER_REPOSITORY],
    useFactory: (memberships: MembershipRepository, users: UserRepository) =>
      new ListOrganizationMembers({ memberships, users }, {}, {}),
  },
  {
    provide: UpdateOrganization,
    inject: [ORGANIZATION_REPOSITORY, MEMBERSHIP_REPOSITORY],
    useFactory: (
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
    ) => new UpdateOrganization({ organizations, memberships }, {}, {}),
  },
  {
    provide: TransferOrganizationOwnership,
    inject: [MEMBERSHIP_REPOSITORY, ORGANIZATION_REPOSITORY, UNIT_OF_WORK],
    useFactory: (
      memberships: MembershipRepository,
      organizations: OrganizationRepository,
      uow: UnitOfWork,
    ) =>
      new TransferOrganizationOwnership(
        { memberships, organizations },
        {},
        { uow },
      ),
  },
];
