import { describeVerificationTokenRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv, mongooseSessionAls } from '../helpers/build-mongoose-test-env.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';
import { MongooseVerificationTokenRepository } from '../../src/repositories/mongoose-verification-token-repository.js';

describeVerificationTokenRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection, mongooseSessionAls),
      organizations: new MongooseOrganizationRepository(env.connection, mongooseSessionAls),
      verificationTokens: new MongooseVerificationTokenRepository(env.connection, mongooseSessionAls),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
