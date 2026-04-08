import { describe, expect, it } from 'vitest';
import { CookieService } from '../../src/common/cookie.service.js';

function makeService(overrides: { NODE_ENV?: 'development' | 'production' | 'test'; JWT_ACCESS_TTL_SECONDS?: number; SESSION_REFRESH_TTL_DAYS?: number } = {}) {
  const env = {
    NODE_ENV: 'development' as const,
    JWT_ACCESS_TTL_SECONDS: 900,
    SESSION_REFRESH_TTL_DAYS: 30,
    ...overrides,
  };
  return new CookieService({
    get: (key: keyof typeof env) => env[key],
  } as never);
}

describe('CookieService', () => {
  it('builds access token cookie options with httpOnly + lax', () => {
    const svc = makeService();
    const options = svc.accessTokenCookieOptions();
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe('lax');
    expect(options.path).toBe('/');
    expect(options.maxAge).toBe(900 * 1000);
    expect(options.secure).toBe(false); // dev
  });

  it('sets secure=true in production', () => {
    const svc = makeService({ NODE_ENV: 'production' });
    expect(svc.accessTokenCookieOptions().secure).toBe(true);
  });

  it('builds refresh token cookie options with a /auth path scope', () => {
    const svc = makeService();
    const options = svc.refreshTokenCookieOptions();
    expect(options.path).toBe('/auth');
    expect(options.maxAge).toBe(30 * 86_400 * 1000);
    expect(options.httpOnly).toBe(true);
  });

  it('exposes clear options (maxAge=0) for logout', () => {
    const svc = makeService();
    const clearAccess = svc.clearAccessTokenCookieOptions();
    expect(clearAccess.maxAge).toBe(0);
    const clearRefresh = svc.clearRefreshTokenCookieOptions();
    expect(clearRefresh.maxAge).toBe(0);
    expect(clearRefresh.path).toBe('/auth');
  });
});

describe('CookieService csrfTokenCookieOptions', () => {
  it('builds csrf cookie options with httpOnly=false', () => {
    const svc = makeService();
    const options = svc.csrfTokenCookieOptions();
    expect(options.httpOnly).toBe(false);
    expect(options.sameSite).toBe('lax');
    expect(options.path).toBe('/');
    expect(options.maxAge).toBeGreaterThan(0);
  });

  it('builds clear-csrf cookie options with maxAge=0', () => {
    const svc = makeService();
    const options = svc.clearCsrfTokenCookieOptions();
    expect(options.maxAge).toBe(0);
    expect(options.httpOnly).toBe(false);
  });
});
