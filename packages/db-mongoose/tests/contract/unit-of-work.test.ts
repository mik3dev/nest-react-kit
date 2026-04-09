import { buildMongooseTestEnv, mongooseSessionAls } from '../helpers/build-mongoose-test-env.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';
import { MongooseMembershipRepository } from '../../src/repositories/mongoose-membership-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';
import { MongooseUnitOfWork } from '../../src/mongoose-unit-of-work.js';
import { describeUnitOfWorkContract } from '@repo/core/testing';

describeUnitOfWorkContract('Mongoose + in-memory replica set', async () => {
  const env = await buildMongooseTestEnv();
  const uow = new MongooseUnitOfWork(env.connection, mongooseSessionAls);
  return {
    unitOfWork: uow,
    users: new MongooseUserRepository(env.connection, mongooseSessionAls),
    organizations: new MongooseOrganizationRepository(env.connection, mongooseSessionAls),
    memberships: new MongooseMembershipRepository(env.connection, mongooseSessionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
