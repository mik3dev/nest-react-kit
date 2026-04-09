import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection } from 'mongoose';

import type { TransactionContext, UnitOfWork } from '@repo/core';

/**
 * Real transactional UnitOfWork for Mongoose using AsyncLocalStorage (ALS)
 * to propagate the ClientSession to all repositories transparently.
 *
 * Uses `session.withTransaction` for automatic retry on transient errors.
 * Requires a MongoDB replica set (or mongos) — standalone Mongo does not
 * support multi-document transactions. In tests, use MongoMemoryReplSet.
 *
 * Nested uow.run: REQUIRED/join semantics — if ALS already holds a session
 * the inner run executes the callback directly without starting a new tx.
 */
export class MongooseUnitOfWork implements UnitOfWork {
  constructor(
    private readonly connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    // REQUIRED / join semantics: if already inside a transaction, reuse it.
    const existing = this.als.getStore();
    if (existing !== undefined) {
      return work({ _tag: 'TransactionContext' });
    }

    const session = await this.connection.startSession();
    try {
      let captured: T | undefined;
      let captureSet = false;
      await session.withTransaction(async () => {
        captured = await this.als.run(session, async () =>
          work({ _tag: 'TransactionContext' }),
        );
        captureSet = true;
      });
      if (!captureSet) {
        throw new Error('MongooseUnitOfWork: work callback did not complete');
      }
      return captured as T;
    } finally {
      await session.endSession();
    }
  }
}
