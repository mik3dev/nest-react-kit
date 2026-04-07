import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeUserRepositoryContract } from './user-repository.contract.js';

describeUserRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
