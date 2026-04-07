import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { PrismaVerificationTokenRepository } from '../../src/repositories/prisma-verification-token-repository.js';
import { describeVerificationTokenRepositoryContract } from './verification-token-repository.contract.js';

describeVerificationTokenRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    verificationTokens: new PrismaVerificationTokenRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
