import { Injectable } from '@nestjs/common';
import type { Clock, Timestamp } from '@repo/core';

@Injectable()
export class SystemClock implements Clock {
  now(): Timestamp {
    return new Date();
  }
}
