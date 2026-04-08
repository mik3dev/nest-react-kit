import { Module, type Provider } from '@nestjs/common';

import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';
import { organizationProviders } from './use-case-providers/organization.providers.js';

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
  ...organizationProviders,
];

@Module({
  providers,
  exports: providers,
})
export class AuthModule {}
