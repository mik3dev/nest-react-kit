import { Module, type Provider } from '@nestjs/common';

import { identityProviders } from './use-case-providers/identity.providers.js';

const providers: Provider[] = [...identityProviders];

@Module({
  providers,
  exports: providers,
})
export class AuthModule {}
