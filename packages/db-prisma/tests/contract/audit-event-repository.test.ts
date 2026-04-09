import { buildPrismaTestEnv, prismaTransactionAls } from '../helpers/build-prisma-test-env.js';
import { PrismaAuditEventRepository } from '../../src/repositories/prisma-audit-event-repository.js';
import { describeAuditEventRepositoryContract } from '@repo/core/testing';

describeAuditEventRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    auditEvents: new PrismaAuditEventRepository(env.client, prismaTransactionAls),
    reset: env.reset,
    teardown: env.teardown,
  };
});
