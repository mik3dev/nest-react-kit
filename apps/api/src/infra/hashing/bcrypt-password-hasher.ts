import bcrypt from 'bcrypt';
import { Injectable } from '@nestjs/common';

import type { PasswordHasher } from '@repo/core';

@Injectable()
export class BcryptPasswordHasher implements PasswordHasher {
  private readonly rounds: number;

  constructor(rounds = 12) {
    this.rounds = rounds;
  }

  async hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.rounds);
  }

  async verify(plain: string, hashed: string): Promise<boolean> {
    try {
      return await bcrypt.compare(plain, hashed);
    } catch {
      return false;
    }
  }
}
