import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { AnyAuthGuard } from '../../../src/auth/guards/any-auth.guard.js';

function fakeContext(): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({}),
      getResponse: () => ({}),
      getNext: () => () => {},
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('AnyAuthGuard', () => {
  it('returns true when the session guard succeeds', async () => {
    const sessionGuard = { canActivate: vi.fn().mockResolvedValue(true) };
    const apiKeyGuard = { canActivate: vi.fn() };
    const guard = new AnyAuthGuard(sessionGuard, apiKeyGuard);

    const ok = await guard.canActivate(fakeContext());
    expect(ok).toBe(true);
    expect(apiKeyGuard.canActivate).not.toHaveBeenCalled();
  });

  it('falls back to api key guard when session guard throws', async () => {
    const sessionGuard = {
      canActivate: vi.fn().mockRejectedValue(new UnauthorizedException()),
    };
    const apiKeyGuard = {
      canActivate: vi.fn().mockResolvedValue(true),
    };
    const guard = new AnyAuthGuard(sessionGuard, apiKeyGuard);

    const ok = await guard.canActivate(fakeContext());
    expect(ok).toBe(true);
    expect(sessionGuard.canActivate).toHaveBeenCalled();
    expect(apiKeyGuard.canActivate).toHaveBeenCalled();
  });

  it('throws when both guards fail', async () => {
    const sessionGuard = {
      canActivate: vi.fn().mockRejectedValue(new UnauthorizedException('s')),
    };
    const apiKeyGuard = {
      canActivate: vi.fn().mockRejectedValue(new UnauthorizedException('a')),
    };
    const guard = new AnyAuthGuard(sessionGuard, apiKeyGuard);

    await expect(guard.canActivate(fakeContext())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
