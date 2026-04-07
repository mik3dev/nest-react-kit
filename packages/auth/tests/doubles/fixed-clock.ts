import type { Clock, Timestamp } from '@repo/core';

export class FixedClock implements Clock {
  constructor(private current: Timestamp) {}

  now(): Timestamp {
    return new Date(this.current);
  }

  set(next: Timestamp): void {
    this.current = new Date(next);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
