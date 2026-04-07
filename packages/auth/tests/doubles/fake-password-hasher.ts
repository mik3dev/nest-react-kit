import type { PasswordHasher } from '@repo/core';

/**
 * Deterministic, reversible "hash" for use in unit tests only.
 * The hashed form is `fake:<plain>` — trivial to compare and debug.
 */
export class FakePasswordHasher implements PasswordHasher {
  async hash(plain: string): Promise<string> {
    return `fake:${plain}`;
  }

  async verify(plain: string, hashed: string): Promise<boolean> {
    return hashed === `fake:${plain}`;
  }
}
