import { describe, expect, it } from 'vitest';
import { Reflector } from '@nestjs/core';

import { Public, IS_PUBLIC_KEY } from '../../../src/auth/decorators/public.decorator.js';
import {
  RequireScope,
  REQUIRED_SCOPE_KEY,
} from '../../../src/auth/decorators/require-scope.decorator.js';

describe('auth decorators', () => {
  const reflector = new Reflector();

  it('@RequireScope sets metadata that Reflector can read', () => {
    class Controller {
      @RequireScope('orders:read')
      handler(): void {}
    }
    const scope = reflector.get<string>(
      REQUIRED_SCOPE_KEY,
      Controller.prototype.handler,
    );
    expect(scope).toBe('orders:read');
  });

  it('@Public sets a boolean flag that Reflector can read', () => {
    class Controller {
      @Public()
      handler(): void {}
    }
    const isPublic = reflector.get<boolean>(
      IS_PUBLIC_KEY,
      Controller.prototype.handler,
    );
    expect(isPublic).toBe(true);
  });

  it('@RequireScope on a class applies to all methods via reflector.getAllAndOverride', () => {
    @RequireScope('members:read')
    class Controller {
      handler(): void {}
    }
    const scope = reflector.getAllAndOverride<string>(REQUIRED_SCOPE_KEY, [
      Controller.prototype.handler,
      Controller,
    ]);
    expect(scope).toBe('members:read');
  });

  it('method-level @RequireScope overrides class-level', () => {
    @RequireScope('members:read')
    class Controller {
      @RequireScope('members:write')
      handler(): void {}
    }
    const scope = reflector.getAllAndOverride<string>(REQUIRED_SCOPE_KEY, [
      Controller.prototype.handler,
      Controller,
    ]);
    expect(scope).toBe('members:write');
  });
});
