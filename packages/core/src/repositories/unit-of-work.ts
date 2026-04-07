export interface TransactionContext {
  readonly _tag: 'TransactionContext';
}

export interface UnitOfWork {
  run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T>;
}
