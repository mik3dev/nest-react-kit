import type { Provider } from '@nestjs/common';
import {
  ConfirmEmailVerification,
  ConsumeMagicLink,
  ConsumePasswordReset,
  RequestEmailVerification,
  RequestMagicLink,
  RequestPasswordReset,
  type EmailSender,
} from '@repo/auth';
import type {
  Clock,
  MembershipRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UnitOfWork,
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  MEMBERSHIP_REPOSITORY,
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

export const emailFlowProviders: Provider[] = [
  {
    provide: RequestMagicLink,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestMagicLink(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlMinutes: env.get('MAGIC_LINK_TTL_MINUTES'),
        },
      ),
  },
  {
    provide: ConsumeMagicLink,
    inject: [
      USER_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      SESSION_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      sessions: SessionRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      env: EnvService,
    ) =>
      new ConsumeMagicLink(
        { users, memberships, sessions, verificationTokens },
        { tokens, clock },
        { refreshTtlDays: env.get('SESSION_REFRESH_TTL_DAYS') },
      ),
  },
  {
    provide: RequestEmailVerification,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestEmailVerification(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlHours: env.get('EMAIL_VERIFICATION_TTL_HOURS'),
        },
      ),
  },
  {
    provide: ConfirmEmailVerification,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      UNIT_OF_WORK,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      uow: UnitOfWork,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new ConfirmEmailVerification(
        { users, verificationTokens, uow },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
        },
      ),
  },
  {
    provide: RequestPasswordReset,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestPasswordReset(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlMinutes: env.get('PASSWORD_RESET_TTL_MINUTES'),
        },
      ),
  },
  {
    provide: ConsumePasswordReset,
    inject: [
      USER_REPOSITORY,
      SESSION_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      sessions: SessionRepository,
      verificationTokens: VerificationTokenRepository,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new ConsumePasswordReset(
        { users, sessions, verificationTokens },
        { hasher, tokens, clock },
        {},
      ),
  },
];
