import { Global, Module, type Provider } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';
import { SystemClock } from './clock/system-clock.js';
import { BcryptPasswordHasher } from './hashing/bcrypt-password-hasher.js';
import { UlidIdGenerator } from './ids/ulid-id-generator.js';
import {
  CLOCK,
  ID_GENERATOR,
  JWT_ACCESS_TOKEN_SIGNER,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from './infra.tokens.js';
import { CryptoTokenGenerator } from './tokens/crypto-token-generator.js';
import { JwtAccessTokenSigner } from './tokens/jwt-access-token-signer.js';

const providers: Provider[] = [
  {
    provide: PASSWORD_HASHER,
    inject: [EnvService],
    useFactory: (env: EnvService) => {
      // Use fewer bcrypt rounds in test to keep operations fast enough
      // to stay within SQLite's transaction timeout.
      const rounds = env.get('NODE_ENV') === 'test' ? 4 : 12;
      return new BcryptPasswordHasher(rounds);
    },
  },
  {
    provide: TOKEN_GENERATOR,
    useFactory: () => new CryptoTokenGenerator(),
  },
  {
    provide: CLOCK,
    useFactory: () => new SystemClock(),
  },
  {
    provide: ID_GENERATOR,
    useFactory: () => new UlidIdGenerator(),
  },
  {
    provide: JWT_ACCESS_TOKEN_SIGNER,
    inject: [EnvService],
    useFactory: (env: EnvService) =>
      new JwtAccessTokenSigner({
        secret: env.get('JWT_ACCESS_SECRET'),
        ttlSeconds: env.get('JWT_ACCESS_TTL_SECONDS'),
        issuer: env.get('EMAIL_APP_NAME'),
      }),
  },
  {
    provide: JwtAccessTokenSigner,
    inject: [JWT_ACCESS_TOKEN_SIGNER],
    useFactory: (signer: JwtAccessTokenSigner) => signer,
  },
];

@Global()
@Module({
  providers,
  exports: [
    PASSWORD_HASHER,
    TOKEN_GENERATOR,
    CLOCK,
    ID_GENERATOR,
    JWT_ACCESS_TOKEN_SIGNER,
    JwtAccessTokenSigner,
  ],
})
export class InfraModule {}
