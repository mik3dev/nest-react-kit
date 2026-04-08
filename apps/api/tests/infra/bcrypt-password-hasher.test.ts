import { describe, expect, it } from 'vitest';
import { BcryptPasswordHasher } from '../../src/infra/hashing/bcrypt-password-hasher.js';

describe('BcryptPasswordHasher', () => {
  it('hashes a password and verifies it', async () => {
    const hasher = new BcryptPasswordHasher(4); // low cost for test speed
    const hashed = await hasher.hash('correct-horse-battery');
    expect(hashed).not.toBe('correct-horse-battery');
    expect(hashed.length).toBeGreaterThan(20);
    expect(await hasher.verify('correct-horse-battery', hashed)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const hashed = await hasher.hash('correct-horse-battery');
    expect(await hasher.verify('wrong', hashed)).toBe(false);
  });

  it('produces different hashes for the same input (salted)', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const a = await hasher.hash('same');
    const b = await hasher.hash('same');
    expect(a).not.toBe(b);
    expect(await hasher.verify('same', a)).toBe(true);
    expect(await hasher.verify('same', b)).toBe(true);
  });

  it('returns false (not throws) for malformed hashes', async () => {
    const hasher = new BcryptPasswordHasher(4);
    expect(await hasher.verify('any', 'not-a-bcrypt-hash')).toBe(false);
  });
});
