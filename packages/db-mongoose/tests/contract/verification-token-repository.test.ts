import { describeVerificationTokenRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';
import { MongooseVerificationTokenRepository } from '../../src/repositories/mongoose-verification-token-repository.js';

describeVerificationTokenRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      verificationTokens: new MongooseVerificationTokenRepository(env.connection),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
