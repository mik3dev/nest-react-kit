import { buildPrismaTestEnv, prismaTransactionAls } from '../helpers/build-prisma-test-env.js';
import { PrismaMembershipRepository } from '../../src/repositories/prisma-membership-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeMembershipRepositoryContract } from '@repo/core/testing';

describeMembershipRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client, prismaTransactionAls),
    organizations: new PrismaOrganizationRepository(env.client, prismaTransactionAls),
    memberships: new PrismaMembershipRepository(env.client, prismaTransactionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
