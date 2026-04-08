import { describe, expect, it } from 'vitest';
import { JwtAccessTokenSigner } from '../../src/infra/tokens/jwt-access-token-signer.js';

const SECRET = 'a'.repeat(32);

describe('JwtAccessTokenSigner', () => {
  it('signs a payload and verifies it', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    const token = await signer.sign({
      sub: 'user-1',
      sid: 'session-1',
      org: 'org-1',
    });
    expect(token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);

    const verified = await signer.verify(token);
    expect(verified.sub).toBe('user-1');
    expect(verified.sid).toBe('session-1');
    expect(verified.org).toBe('org-1');
  });

  it('rejects a token signed with a different secret', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    const tampered = new JwtAccessTokenSigner({
      secret: 'b'.repeat(32),
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    const token = await signer.sign({ sub: 'u', sid: 's', org: 'o' });
    await expect(tampered.verify(token)).rejects.toThrow();
  });

  it('rejects an expired token', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 1,
      issuer: 'nrk-test',
    });
    const token = await signer.sign({ sub: 'u', sid: 's', org: 'o' });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await expect(signer.verify(token)).rejects.toThrow();
  });

  it('rejects a malformed token', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    await expect(signer.verify('not-a-jwt')).rejects.toThrow();
  });

  it('embeds an exp claim that matches ttlSeconds', async () => {
    const ttl = 900;
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: ttl,
      issuer: 'nrk-test',
    });
    const before = Math.floor(Date.now() / 1000);
    const token = await signer.sign({ sub: 'u', sid: 's', org: 'o' });
    const verified = await signer.verify(token);
    const exp = verified.exp;
    expect(typeof exp).toBe('number');
    expect(exp).toBeGreaterThanOrEqual(before + ttl - 2);
    expect(exp).toBeLessThanOrEqual(before + ttl + 2);
  });
});
