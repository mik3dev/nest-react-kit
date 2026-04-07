import type { TransactionContext, UnitOfWork } from '@repo/core';
import type { PrismaClient } from '@prisma/client';

/**
 * Wraps `prisma.$transaction` with the domain `UnitOfWork` contract.
 *
 * Note: repositories created with the base `PrismaClient` will NOT
 * automatically run inside this transaction. Cross-repo transactional
 * propagation requires the repositories to accept a `Prisma.TransactionClient`
 * at call time — that refactor is deferred until `apps/api` integrates the
 * use cases. The contract tested here is: the work callback runs, returns
 * its result, and thrown errors propagate.
 */
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(private readonly client: PrismaClient) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    return this.client.$transaction(async () => {
      return work({ _tag: 'TransactionContext' });
    });
  }
}
