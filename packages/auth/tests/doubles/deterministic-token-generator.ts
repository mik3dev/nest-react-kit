import type { GeneratedToken, TokenGenerator } from '@repo/core';

/**
 * Emits a predictable sequence of tokens. The plain token is `token_<n>`
 * and the hashed form is `hashed:token_<n>`.
 */
export class DeterministicTokenGenerator implements TokenGenerator {
  private seq = 0;

  generate(_bytes?: number): GeneratedToken {
    this.seq += 1;
    const plain = `token_${this.seq}`;
    return { plain, hashed: this.hash(plain) };
  }

  hash(plain: string): string {
    return `hashed:${plain}`;
  }
}
