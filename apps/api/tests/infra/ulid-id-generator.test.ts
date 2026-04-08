import { describe, expect, it } from 'vitest';
import { UlidIdGenerator } from '../../src/infra/ids/ulid-id-generator.js';

describe('UlidIdGenerator', () => {
  it('generates a 26-character Crockford Base32 ULID', () => {
    const gen = new UlidIdGenerator();
    const id = gen.generate();
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('produces unique values across many calls', () => {
    const gen = new UlidIdGenerator();
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i += 1) ids.add(gen.generate());
    expect(ids.size).toBe(1000);
  });

  it('produces lexicographically increasing ids over time', async () => {
    const gen = new UlidIdGenerator();
    const a = gen.generate();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const b = gen.generate();
    expect(b > a).toBe(true);
  });
});
