import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaMembershipRepository } from '../../src/repositories/prisma-membership-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeMembershipRepositoryContract } from './membership-repository.contract.js';

describeMembershipRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    organizations: new PrismaOrganizationRepository(env.client),
    memberships: new PrismaMembershipRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
