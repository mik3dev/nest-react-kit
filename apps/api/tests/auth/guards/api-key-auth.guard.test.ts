import { describe, expect, it, vi } from 'vitest';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeyRevokedError } from '@repo/core';
import type { ApiKeyPrincipal } from '@repo/auth';

import { ApiKeyAuthGuard } from '../../../src/auth/guards/api-key-auth.guard.js';

function makeContext(
  header: string | undefined,
  ip: string | undefined = '10.0.0.1',
): ExecutionContext {
  const request: Record<string, unknown> = {
    headers: header ? { authorization: header } : {},
    ip,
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

function fakeReflector(isPublic = false): Reflector {
  return {
    getAllAndOverride: () => (isPublic ? true : undefined),
  } as unknown as Reflector;
}

describe('ApiKeyAuthGuard', () => {
  it('skips when @Public is set', async () => {
    const guard = new ApiKeyAuthGuard(fakeReflector(true), {
      execute: vi.fn(),
    });
    const ok = await guard.canActivate(makeContext(undefined));
    expect(ok).toBe(true);
  });

  it('throws when Authorization header is missing', async () => {
    const guard = new ApiKeyAuthGuard(fakeReflector(), {
      execute: vi.fn(),
    });
    await expect(
      guard.canActivate(makeContext(undefined)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when Authorization is not a Bearer token', async () => {
    const guard = new ApiKeyAuthGuard(fakeReflector(), {
      execute: vi.fn(),
    });
    await expect(
      guard.canActivate(makeContext('Basic abc')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('calls AuthenticateApiKey with the plain key and request ip', async () => {
    const execute = vi.fn().mockResolvedValue({
      type: 'api_key',
      apiKeyId: 'k1',
      organizationId: 'o1',
      scopes: ['orders:read'],
    } satisfies ApiKeyPrincipal);
    const guard = new ApiKeyAuthGuard(fakeReflector(), { execute });

    const ctx = makeContext('Bearer nrk_live_token_1', '10.0.0.1');
    const ok = await guard.canActivate(ctx);
    expect(ok).toBe(true);
    expect(execute).toHaveBeenCalledWith({
      plainKey: 'nrk_live_token_1',
      ip: '10.0.0.1',
    });

    const request = ctx.switchToHttp().getRequest() as Record<string, unknown>;
    expect(request.principal).toEqual({
      type: 'api_key',
      apiKeyId: 'k1',
      organizationId: 'o1',
      scopes: ['orders:read'],
    });
  });

  it('re-throws ApiKeyRevokedError directly so DomainErrorFilter can map it', async () => {
    const guard = new ApiKeyAuthGuard(fakeReflector(), {
      execute: vi.fn().mockRejectedValue(new ApiKeyRevokedError()),
    });
    await expect(
      guard.canActivate(makeContext('Bearer nrk_live_bad')),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('re-throws unknown errors', async () => {
    const guard = new ApiKeyAuthGuard(fakeReflector(), {
      execute: vi.fn().mockRejectedValue(new Error('kaboom')),
    });
    await expect(
      guard.canActivate(makeContext('Bearer nrk_live_x')),
    ).rejects.toThrow('kaboom');
  });
});
