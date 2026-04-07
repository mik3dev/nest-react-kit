import type { Id, IdGenerator } from '@repo/core';

/**
 * Emits ids as `<prefix>_<n>` starting from 1. Useful for deterministic
 * assertions in use case tests. Note that the in-memory repositories
 * assign their own ids in `create()` so this generator is only consumed
 * when a use case must mint an id before calling `create`.
 */
export class SequenceIdGenerator implements IdGenerator {
  private seq = 0;
  constructor(private readonly prefix: string = 'id') {}

  generate(): Id {
    this.seq += 1;
    return `${this.prefix}_${this.seq}`;
  }
}
