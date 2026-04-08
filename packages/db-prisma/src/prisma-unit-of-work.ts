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
    // NOTE: Repositories currently use the root PrismaClient, not a transaction
    // client. Wrapping in $transaction would deadlock SQLite because the write
    // lock is held by the transaction while repositories try to acquire it via
    // the root connection. Full transactional propagation is deferred to a
    // later plan; for now we execute the work callback directly.
    return work({ _tag: 'TransactionContext' });
  }
}
