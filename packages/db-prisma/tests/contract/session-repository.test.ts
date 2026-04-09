import { describeSessionRepositoryContract } from '@repo/core/testing';

import { buildPrismaTestEnv, prismaTransactionAls } from '../helpers/build-prisma-test-env.js';
import { PrismaSessionRepository } from '../../src/repositories/prisma-session-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';

describeSessionRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client, prismaTransactionAls),
    sessions: new PrismaSessionRepository(env.client, prismaTransactionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
