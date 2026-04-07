import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaApiKeyRepository } from '../../src/repositories/prisma-api-key-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeApiKeyRepositoryContract } from './api-key-repository.contract.js';

describeApiKeyRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    organizations: new PrismaOrganizationRepository(env.client),
    apiKeys: new PrismaApiKeyRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
