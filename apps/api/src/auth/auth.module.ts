import { Module, type Provider } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
import { AuthenticateApiKey } from '@repo/auth';

import { CookieService } from '../common/cookie.service.js';
import { JwtAccessTokenSigner } from '../infra/tokens/jwt-access-token-signer.js';
import {
  MEMBERSHIP_REPOSITORY,
  SESSION_REPOSITORY,
} from '../database/database.tokens.js';
import type { MembershipRepository, SessionRepository } from '@repo/core';
import { AuthController } from './controllers/auth.controller.js';
import { MeController } from './controllers/me.controller.js';
import { ApiKeysController } from './controllers/api-keys.controller.js';
import { InvitationsController } from './controllers/invitations.controller.js';
import { MembersController } from './controllers/members.controller.js';
import { OrganizationsController } from './controllers/organizations.controller.js';
import { DomainErrorFilter } from './filters/domain-error.filter.js';
import { AnyAuthGuard } from './guards/any-auth.guard.js';
import { ApiKeyAuthGuard } from './guards/api-key-auth.guard.js';
import { CsrfGuard } from './guards/csrf.guard.js';
import { ScopeGuard } from './guards/scope.guard.js';
import { SessionAuthGuard } from './guards/session-auth.guard.js';
import { accountProviders } from './use-case-providers/account.providers.js';
import { apiKeyProviders } from './use-case-providers/api-key.providers.js';
import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';
import { invitationProviders } from './use-case-providers/invitation.providers.js';
import { organizationProviders } from './use-case-providers/organization.providers.js';

const guardProviders: Provider[] = [
  {
    provide: SessionAuthGuard,
    inject: [Reflector, JwtAccessTokenSigner, SESSION_REPOSITORY, MEMBERSHIP_REPOSITORY],
    useFactory: (
      reflector: Reflector,
      signer: JwtAccessTokenSigner,
      sessions: SessionRepository,
      memberships: MembershipRepository,
    ) => new SessionAuthGuard(reflector, signer, sessions, memberships),
  },
  {
    provide: ApiKeyAuthGuard,
    inject: [Reflector, AuthenticateApiKey],
    useFactory: (reflector: Reflector, authenticate: AuthenticateApiKey) =>
      new ApiKeyAuthGuard(reflector, authenticate),
  },
  {
    provide: ScopeGuard,
    inject: [Reflector],
    useFactory: (reflector: Reflector) => new ScopeGuard(reflector),
  },
  {
    provide: AnyAuthGuard,
    inject: [SessionAuthGuard, ApiKeyAuthGuard],
    useFactory: (session: SessionAuthGuard, apiKey: ApiKeyAuthGuard) =>
      new AnyAuthGuard(session, apiKey),
  },
  {
    provide: CsrfGuard,
    inject: [Reflector],
    useFactory: (reflector: Reflector) => new CsrfGuard(reflector),
  },
];

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
  ...accountProviders,
  ...organizationProviders,
  ...invitationProviders,
  ...apiKeyProviders,
  ...guardProviders,
  { provide: APP_GUARD, useExisting: AnyAuthGuard },
  { provide: APP_GUARD, useExisting: CsrfGuard },
  { provide: APP_GUARD, useExisting: ScopeGuard },
  { provide: APP_FILTER, useClass: DomainErrorFilter },
];

@Module({
  controllers: [
    AuthController,
    MeController,
    OrganizationsController,
    MembersController,
    ApiKeysController,
    InvitationsController,
  ],
  providers: [...providers, CookieService],
  exports: [
    ...identityProviders,
    ...emailFlowProviders,
    ...accountProviders,
    ...organizationProviders,
    ...invitationProviders,
    ...apiKeyProviders,
    SessionAuthGuard,
    ApiKeyAuthGuard,
    AnyAuthGuard,
    CsrfGuard,
    CookieService,
  ],
})
export class AuthModule {}
