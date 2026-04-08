import { Module, type Provider } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';

import { CookieService } from '../common/cookie.service.js';
import { AuthController } from './controllers/auth.controller.js';
import { DomainErrorFilter } from './filters/domain-error.filter.js';
import { AnyAuthGuard } from './guards/any-auth.guard.js';
import { ApiKeyAuthGuard } from './guards/api-key-auth.guard.js';
import { ScopeGuard } from './guards/scope.guard.js';
import { SessionAuthGuard } from './guards/session-auth.guard.js';
import { apiKeyProviders } from './use-case-providers/api-key.providers.js';
import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';
import { organizationProviders } from './use-case-providers/organization.providers.js';

const guardProviders: Provider[] = [
  Reflector,
  SessionAuthGuard,
  ApiKeyAuthGuard,
  ScopeGuard,
  {
    provide: AnyAuthGuard,
    inject: [SessionAuthGuard, ApiKeyAuthGuard],
    useFactory: (session: SessionAuthGuard, apiKey: ApiKeyAuthGuard) =>
      new AnyAuthGuard(session, apiKey),
  },
];

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
  ...organizationProviders,
  ...apiKeyProviders,
  ...guardProviders,
  { provide: APP_GUARD, useExisting: ScopeGuard },
  { provide: APP_FILTER, useClass: DomainErrorFilter },
];

@Module({
  controllers: [AuthController],
  providers: [...providers, CookieService],
  exports: [
    ...identityProviders,
    ...emailFlowProviders,
    ...organizationProviders,
    ...apiKeyProviders,
    SessionAuthGuard,
    ApiKeyAuthGuard,
    AnyAuthGuard,
    CookieService,
  ],
})
export class AuthModule {}
