import { describeAuditEventRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv, mongooseSessionAls } from '../helpers/build-mongoose-test-env.js';
import { MongooseAuditEventRepository } from '../../src/repositories/mongoose-audit-event-repository.js';

describeAuditEventRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      auditEvents: new MongooseAuditEventRepository(env.connection, mongooseSessionAls),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
