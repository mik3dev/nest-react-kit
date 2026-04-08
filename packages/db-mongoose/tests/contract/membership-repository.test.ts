import { describeMembershipRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseMembershipRepository } from '../../src/repositories/mongoose-membership-repository.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeMembershipRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      organizations: new MongooseOrganizationRepository(env.connection),
      memberships: new MongooseMembershipRepository(env.connection),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
