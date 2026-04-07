import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { describeOrganizationRepositoryContract } from './organization-repository.contract.js';

describeOrganizationRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    organizations: new PrismaOrganizationRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
