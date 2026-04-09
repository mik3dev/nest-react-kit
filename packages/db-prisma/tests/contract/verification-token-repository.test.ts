import { describeVerificationTokenRepositoryContract } from '@repo/core/testing';

import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { PrismaVerificationTokenRepository } from '../../src/repositories/prisma-verification-token-repository.js';

describeVerificationTokenRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    organizations: new PrismaOrganizationRepository(env.client),
    verificationTokens: new PrismaVerificationTokenRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
