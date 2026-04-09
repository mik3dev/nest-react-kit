import { describeApiKeyRepositoryContract } from '@repo/core/testing';

import { buildPrismaTestEnv, prismaTransactionAls } from '../helpers/build-prisma-test-env.js';
import { PrismaApiKeyRepository } from '../../src/repositories/prisma-api-key-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';

describeApiKeyRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client, prismaTransactionAls),
    organizations: new PrismaOrganizationRepository(env.client, prismaTransactionAls),
    apiKeys: new PrismaApiKeyRepository(env.client, prismaTransactionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
