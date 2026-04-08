import { describeApiKeyRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseApiKeyRepository } from '../../src/repositories/mongoose-api-key-repository.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeApiKeyRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      organizations: new MongooseOrganizationRepository(env.connection),
      apiKeys: new MongooseApiKeyRepository(env.connection),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
