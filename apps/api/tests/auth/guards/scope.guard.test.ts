import { describe, expect, it } from 'vitest';
import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Principal } from '@repo/auth';

import { ScopeGuard } from '../../../src/auth/guards/scope.guard.js';

function makeContext(principal?: Principal): ExecutionContext {
  const request: Record<string, unknown> = { principal };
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

function reflectorReturning(scope: string | undefined): Reflector {
  return {
    getAllAndOverride: () => scope,
  } as unknown as Reflector;
}

describe('ScopeGuard', () => {
  it('returns true when no @RequireScope metadata is set', () => {
    const guard = new ScopeGuard(reflectorReturning(undefined));
    expect(guard.canActivate(makeContext())).toBe(true);
  });

  it('throws UnauthorizedException when scope required but no principal', () => {
    const guard = new ScopeGuard(reflectorReturning('orders:read'));
    expect(() => guard.canActivate(makeContext(undefined))).toThrow(
      UnauthorizedException,
    );
  });

  it('allows user owner that has the scope via role', () => {
    const guard = new ScopeGuard(reflectorReturning('members:write'));
    const principal: Principal = {
      type: 'user',
      userId: 'u1',
      sessionId: 's1',
      organizationId: 'o1',
      role: 'owner',
    };
    expect(guard.canActivate(makeContext(principal))).toBe(true);
  });

  it('denies user member trying to write organization', () => {
    const guard = new ScopeGuard(reflectorReturning('organization:write'));
    const principal: Principal = {
      type: 'user',
      userId: 'u1',
      sessionId: 's1',
      organizationId: 'o1',
      role: 'member',
    };
    expect(() => guard.canActivate(makeContext(principal))).toThrow(
      ForbiddenException,
    );
  });

  it('allows api key with explicit scope', () => {
    const guard = new ScopeGuard(reflectorReturning('orders:read'));
    const principal: Principal = {
      type: 'api_key',
      apiKeyId: 'k1',
      organizationId: 'o1',
      scopes: ['orders:read'],
    };
    expect(guard.canActivate(makeContext(principal))).toBe(true);
  });

  it('denies api key without the scope', () => {
    const guard = new ScopeGuard(reflectorReturning('orders:write'));
    const principal: Principal = {
      type: 'api_key',
      apiKeyId: 'k1',
      organizationId: 'o1',
      scopes: ['orders:read'],
    };
    expect(() => guard.canActivate(makeContext(principal))).toThrow(
      ForbiddenException,
    );
  });
});
