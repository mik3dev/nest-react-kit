import { ulid } from 'ulid';
import { Injectable } from '@nestjs/common';

import type { Id, IdGenerator } from '@repo/core';

@Injectable()
export class UlidIdGenerator implements IdGenerator {
  generate(): Id {
    return ulid();
  }
}
