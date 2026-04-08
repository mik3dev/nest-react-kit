import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';

import type { GeneratedToken, TokenGenerator } from '@repo/core';

@Injectable()
export class CryptoTokenGenerator implements TokenGenerator {
  generate(bytes = 32): GeneratedToken {
    const plain = randomBytes(bytes).toString('base64url');
    return { plain, hashed: this.hash(plain) };
  }

  hash(plain: string): string {
    return createHash('sha256').update(plain).digest('hex');
  }
}
