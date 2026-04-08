import { describe, expect, it } from 'vitest';
import { SystemClock } from '../../src/infra/clock/system-clock.js';

describe('SystemClock', () => {
  it('returns the current Date', () => {
    const clock = new SystemClock();
    const before = Date.now();
    const now = clock.now();
    const after = Date.now();
    expect(now).toBeInstanceOf(Date);
    expect(now.getTime()).toBeGreaterThanOrEqual(before);
    expect(now.getTime()).toBeLessThanOrEqual(after);
  });

  it('returns a fresh Date each call (not the same reference)', () => {
    const clock = new SystemClock();
    const a = clock.now();
    const b = clock.now();
    expect(a).not.toBe(b);
  });
});
