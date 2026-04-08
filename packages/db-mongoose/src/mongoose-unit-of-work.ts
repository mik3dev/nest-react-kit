import type { Connection } from 'mongoose';

import type { TransactionContext, UnitOfWork } from '@repo/core';

/**
 * Wraps `session.withTransaction` with the domain `UnitOfWork` contract.
 *
 * Note: repositories instantiated against the base connection will NOT
 * automatically run inside this session. Cross-repo transactional
 * propagation requires repositories to accept a `ClientSession` at call
 * time — that refactor is deferred until `apps/api` wires the use cases.
 * The contract tested here is: the work callback runs, returns its result,
 * and thrown errors propagate.
 */
export class MongooseUnitOfWork implements UnitOfWork {
  constructor(private readonly connection: Connection) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let captured: T | undefined;
      let captureSet = false;
      await session.withTransaction(async () => {
        captured = await work({ _tag: 'TransactionContext' });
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
