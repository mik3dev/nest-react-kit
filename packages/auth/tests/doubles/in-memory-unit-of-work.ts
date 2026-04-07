import type { TransactionContext, UnitOfWork } from '@repo/core';

const NOOP_CTX: TransactionContext = { _tag: 'TransactionContext' };

export class InMemoryUnitOfWork implements UnitOfWork {
  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    return work(NOOP_CTX);
  }
}
