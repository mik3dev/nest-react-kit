import { describe, expect, it } from 'vitest';
import {
  ForbiddenException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Principal } from '@repo/auth';

import { CsrfGuard } from '../../../src/auth/guards/csrf.guard.js';

function makeContext(args: {
  method?: string;
  cookie?: string;
  csrfHeader?: string;
  principal?: Principal;
  isPublic?: boolean;
}): ExecutionContext {
  const request: Record<string, unknown> = {
    method: args.method ?? 'POST',
    headers: {
      cookie: args.cookie,
      'x-csrf-token': args.csrfHeader,
    },
    principal: args.principal,
  };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => () => {},
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function reflectorWithPublic(isPublic: boolean): Reflector {
  return {
    getAllAndOverride: () => (isPublic ? true : undefined),
  } as unknown as Reflector;
}

const userPrincipal: Principal = {
  type: 'user',
  userId: 'u1',
  sessionId: 's1',
  organizationId: 'o1',
  role: 'owner',
};

const apiKeyPrincipal: Principal = {
  type: 'api_key',
  apiKeyId: 'k1',
  organizationId: 'o1',
  scopes: ['orders:read'],
};

describe('CsrfGuard', () => {
  it('allows GET requests without CSRF', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({
      method: 'GET',
      principal: userPrincipal,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('allows HEAD and OPTIONS requests', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    expect(
      guard.canActivate(
        makeContext({ method: 'HEAD', principal: userPrincipal }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext({ method: 'OPTIONS', principal: userPrincipal }),
      ),
    ).toBe(true);
  });

  it('allows @Public() routes regardless of method', () => {
    const guard = new CsrfGuard(reflectorWithPublic(true));
    const ctx = makeContext({ method: 'POST' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('allows requests without a principal (auth guard handles rejection)', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({ method: 'POST' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('allows api_key principals without CSRF header', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({
      method: 'POST',
      principal: apiKeyPrincipal,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects user POST without cookie', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({
      method: 'POST',
      principal: userPrincipal,
      csrfHeader: 'abc',
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rejects user POST without header', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({
      method: 'POST',
      principal: userPrincipal,
      cookie: 'csrf_token=abc',
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rejects user POST when cookie and header do not match', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({
      method: 'POST',
      principal: userPrincipal,
      cookie: 'csrf_token=abc',
      csrfHeader: 'xyz',
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('allows user POST when cookie matches header', () => {
    const guard = new CsrfGuard(reflectorWithPublic(false));
    const ctx = makeContext({
      method: 'POST',
      principal: userPrincipal,
      cookie: 'csrf_token=abc123',
      csrfHeader: 'abc123',
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });
});
