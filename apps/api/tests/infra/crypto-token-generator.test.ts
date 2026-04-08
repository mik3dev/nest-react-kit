import { describe, expect, it } from 'vitest';
import { CryptoTokenGenerator } from '../../src/infra/tokens/crypto-token-generator.js';

describe('CryptoTokenGenerator', () => {
  it('generates a plain token and a deterministic hash of it', () => {
    const gen = new CryptoTokenGenerator();
    const { plain, hashed } = gen.generate(32);
    expect(plain).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
    expect(plain.length).toBeGreaterThan(40);
    expect(hashed).toBe(gen.hash(plain));
  });

  it('produces different plain tokens on each call', () => {
    const gen = new CryptoTokenGenerator();
    const a = gen.generate();
    const b = gen.generate();
    expect(a.plain).not.toBe(b.plain);
  });

  it('hashes the same input to the same output', () => {
    const gen = new CryptoTokenGenerator();
    expect(gen.hash('hello')).toBe(gen.hash('hello'));
    expect(gen.hash('hello')).not.toBe(gen.hash('world'));
  });

  it('honours the bytes parameter', () => {
    const gen = new CryptoTokenGenerator();
    const small = gen.generate(8);
    const large = gen.generate(64);
    expect(large.plain.length).toBeGreaterThan(small.plain.length);
  });

  it('hashes are hex strings of fixed length (sha256 = 64 chars)', () => {
    const gen = new CryptoTokenGenerator();
    expect(gen.hash('anything')).toMatch(/^[a-f0-9]{64}$/);
  });
});
