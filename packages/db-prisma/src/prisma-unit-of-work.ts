import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext, UnitOfWork } from '@repo/core';

/**
 * Real transactional UnitOfWork for Prisma using AsyncLocalStorage (ALS) to
 * propagate the transaction client to all repositories transparently.
 *
 * Uses `$transaction(callback)` mode (NOT array mode) so Prisma opens a
 * dedicated transaction client that shares the underlying connection — the
 * array mode deadlocks SQLite when repos hold the root connection.
 *
 * Nested uow.run: REQUIRED/join semantics — if the ALS already contains a
 * transaction client the inner run simply executes the callback under the
 * same store without opening a new transaction.
 */
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    // REQUIRED / join semantics: if already inside a transaction, reuse it.
    const existing = this.als.getStore();
    if (existing !== undefined) {
      return work({ _tag: 'TransactionContext' });
    }

    return this.client.$transaction(
      (tx) => this.als.run(tx, () => work({ _tag: 'TransactionContext' })),
      { timeout: 30_000, maxWait: 30_000 },
    );
  }
}
