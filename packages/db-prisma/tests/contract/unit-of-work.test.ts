import { buildPrismaTestEnv, prismaTransactionAls } from '../helpers/build-prisma-test-env.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaMembershipRepository } from '../../src/repositories/prisma-membership-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { PrismaUnitOfWork } from '../../src/prisma-unit-of-work.js';
import { describeUnitOfWorkContract } from '@repo/core/testing';

describeUnitOfWorkContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  const uow = new PrismaUnitOfWork(env.client, prismaTransactionAls);
  return {
    unitOfWork: uow,
    users: new PrismaUserRepository(env.client, prismaTransactionAls),
    organizations: new PrismaOrganizationRepository(env.client, prismaTransactionAls),
    memberships: new PrismaMembershipRepository(env.client, prismaTransactionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
