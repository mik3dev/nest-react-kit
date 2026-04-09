import { buildPrismaTestEnv, prismaTransactionAls } from '../helpers/build-prisma-test-env.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { describeOrganizationRepositoryContract } from '@repo/core/testing';

describeOrganizationRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    organizations: new PrismaOrganizationRepository(env.client, prismaTransactionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
