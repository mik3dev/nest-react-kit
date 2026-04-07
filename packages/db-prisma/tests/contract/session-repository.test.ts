import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaSessionRepository } from '../../src/repositories/prisma-session-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeSessionRepositoryContract } from './session-repository.contract.js';

describeSessionRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    sessions: new PrismaSessionRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
