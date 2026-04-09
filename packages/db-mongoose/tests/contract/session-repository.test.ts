import { describeSessionRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv, mongooseSessionAls } from '../helpers/build-mongoose-test-env.js';
import { MongooseSessionRepository } from '../../src/repositories/mongoose-session-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeSessionRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection, mongooseSessionAls),
      sessions: new MongooseSessionRepository(env.connection, mongooseSessionAls),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
