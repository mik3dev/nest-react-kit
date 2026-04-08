# Plan 5c-2 — `apps/api` Principal, Guards, Decorators, Error Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the HTTP-layer auth primitives that controllers in Plan 5d will rely on: a `Principal` extraction pipeline, three guards (`SessionAuthGuard`, `ApiKeyAuthGuard`, `AnyAuthGuard`), three decorators (`@CurrentPrincipal`, `@RequireScope`, `@Public`), a global `ScopeGuard`, and a `DomainErrorFilter` that maps `DomainError` subclasses to HTTP responses.

**Architecture:** Guards attach a typed `Principal` to `request.principal` and can be applied per-route. A global `ScopeGuard` reads the `@RequireScope(...)` metadata set by the decorator and calls `can(principal, scope)` from `@repo/auth`. The filter catches every thrown `DomainError`, maps it to a status + JSON body, and passes through unknown errors as 500. The `@Public()` decorator sets metadata that lets guards bypass authentication entirely for specific routes (e.g., `/auth/login`). All components are unit-tested with mocked `ExecutionContext` objects so no HTTP server is required.

**Tech Stack:** TypeScript 5.6, NestJS 10, `@repo/auth`, `@repo/core`, `cookie` (for cookie parsing).

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§6 — Guards, §6 — Domain error mapping)

**Milestone:** `pnpm --filter @repo/api test` passes new unit tests for each guard, decorator, filter, and scope guard. `pnpm build` is 8/8. `GET /health` still works. No regressions.

**Out of scope (Plan 5d):** HTTP controllers, Zod validation pipe, CSRF, throttler, cookies writing. Plan 5d adds controllers that USE these guards.

---

## File Structure

```
apps/api/src/auth/
├── auth.module.ts                  # updated to export guards + filter
├── guards/
│   ├── session-auth.guard.ts
│   ├── api-key-auth.guard.ts
│   ├── any-auth.guard.ts
│   └── scope.guard.ts              # global: reads @RequireScope metadata
├── decorators/
│   ├── public.decorator.ts
│   ├── require-scope.decorator.ts
│   └── current-principal.decorator.ts
├── filters/
│   └── domain-error.filter.ts
└── principal/
    └── request-with-principal.ts   # type helper for `request.principal`

apps/api/tests/auth/
├── guards/
│   ├── session-auth.guard.test.ts
│   ├── api-key-auth.guard.test.ts
│   ├── any-auth.guard.test.ts
│   └── scope.guard.test.ts
├── decorators/
│   └── require-scope.decorator.test.ts
└── filters/
    └── domain-error.filter.test.ts
```

---

## Task 1: `Principal` request extension + `@Public()` + `@RequireScope()` decorators

**Files:**
- Create: `apps/api/src/auth/principal/request-with-principal.ts`
- Create: `apps/api/src/auth/decorators/public.decorator.ts`
- Create: `apps/api/src/auth/decorators/require-scope.decorator.ts`
- Create: `apps/api/src/auth/decorators/current-principal.decorator.ts`

- [ ] **Step 1: `request-with-principal.ts`**

Create `apps/api/src/auth/principal/request-with-principal.ts`:

```ts
import type { Request } from 'express';
import type { Principal } from '@repo/auth';

export interface RequestWithPrincipal extends Request {
  principal?: Principal;
}
```

- [ ] **Step 2: `public.decorator.ts`**

Create `apps/api/src/auth/decorators/public.decorator.ts`:

```ts
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:is-public';

export const Public = (): ClassDecorator & MethodDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);
```

- [ ] **Step 3: `require-scope.decorator.ts`**

Create `apps/api/src/auth/decorators/require-scope.decorator.ts`:

```ts
import { SetMetadata } from '@nestjs/common';

export const REQUIRED_SCOPE_KEY = 'auth:required-scope';

export const RequireScope = (scope: string): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_SCOPE_KEY, scope);
```

- [ ] **Step 4: `current-principal.decorator.ts`**

Create `apps/api/src/auth/decorators/current-principal.decorator.ts`:

```ts
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Principal } from '@repo/auth';

import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Principal | undefined => {
    const request = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
    return request.principal;
  },
);
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/principal apps/api/src/auth/decorators
git commit -m "feat(api): add Principal request extension and auth decorators"
```

---

## Task 2: `@RequireScope` + `@Public` metadata tests (TDD)

**Files:**
- Create: `apps/api/tests/auth/decorators/require-scope.decorator.test.ts`

- [ ] **Step 1: Test**

```ts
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
```

- [ ] **Step 2: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

The test should pass because the decorators are already implemented in Task 1. If it fails, fix the decorators.

- [ ] **Step 3: Commit**

```bash
git add apps/api/tests/auth/decorators
git commit -m "test(api): verify RequireScope and Public decorator metadata"
```

---

## Task 3: `SessionAuthGuard` (TDD)

Reads `access_token` from cookies, verifies the JWT via `JwtAccessTokenSigner`, loads the session from DB, ensures it hasn't expired, and attaches a user `Principal` to the request.

**Files:**
- Create: `apps/api/src/auth/guards/session-auth.guard.ts`
- Create: `apps/api/tests/auth/guards/session-auth.guard.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/auth/guards/session-auth.guard.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Session, SessionRepository, MembershipRepository } from '@repo/core';

import { JwtAccessTokenSigner } from '../../../src/infra/tokens/jwt-access-token-signer.js';
import { SessionAuthGuard } from '../../../src/auth/guards/session-auth.guard.js';
import { IS_PUBLIC_KEY } from '../../../src/auth/decorators/public.decorator.js';

function makeContext(cookieHeader?: string, handler: unknown = {}, cls: unknown = {}): ExecutionContext {
  const request: Record<string, unknown> = {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => () => {},
    }),
    getHandler: () => handler,
    getClass: () => cls,
  } as unknown as ExecutionContext;
}

function fakeReflector(isPublic = false): Reflector {
  return {
    getAllAndOverride: () => (isPublic ? true : undefined),
  } as unknown as Reflector;
}

function fakeSessionRepo(session: Session | null): SessionRepository {
  return {
    findById: vi.fn().mockResolvedValue(session),
    create: vi.fn(),
    update: vi.fn(),
    touch: vi.fn(),
    delete: vi.fn(),
    deleteAllForUser: vi.fn(),
    listByUser: vi.fn(),
  };
}

function fakeMembershipRepo(role: 'owner' | 'admin' | 'member' = 'owner'): MembershipRepository {
  return {
    findById: vi.fn(),
    findByUserAndOrg: vi.fn().mockResolvedValue({
      id: 'm1',
      userId: 'u1',
      organizationId: 'o1',
      role,
      createdAt: new Date(),
    }),
    listByUser: vi.fn(),
    listByOrganization: vi.fn(),
    create: vi.fn(),
    updateRole: vi.fn(),
    delete: vi.fn(),
    countOwners: vi.fn(),
  };
}

const SECRET = 'x'.repeat(32);
const signer = new JwtAccessTokenSigner({
  secret: SECRET,
  ttlSeconds: 900,
  issuer: 'nrk-test',
});

async function issueValidToken(overrides: Partial<{ sub: string; sid: string; org: string }> = {}) {
  return signer.sign({
    sub: overrides.sub ?? 'u1',
    sid: overrides.sid ?? 's1',
    org: overrides.org ?? 'o1',
  });
}

function buildSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(Date.now() + 3600_000),
    createdAt: new Date(),
    lastUsedAt: new Date(),
    ...overrides,
  };
}

describe('SessionAuthGuard', () => {
  it('skips authentication when @Public is set and returns true', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(true),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    const ok = await guard.canActivate(makeContext(undefined));
    expect(ok).toBe(true);
  });

  it('throws UnauthorizedException when no cookie is present', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(guard.canActivate(makeContext(undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('throws when the cookie is present but no access_token is set', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext('other=1;')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the JWT is invalid', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext('access_token=not-a-jwt')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the JWT is valid but the session does not exist in DB', async () => {
    const token = await issueValidToken();
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext(`access_token=${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the session has expired even if the JWT is still valid', async () => {
    const token = await issueValidToken();
    const expired = buildSession({
      expiresAt: new Date(Date.now() - 1000),
    });
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(expired),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext(`access_token=${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches a user Principal to the request on success', async () => {
    const token = await issueValidToken();
    const session = buildSession();
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(session),
      fakeMembershipRepo('admin'),
    );
    const ctx = makeContext(`access_token=${token}`);
    await guard.canActivate(ctx);
    const request = ctx.switchToHttp().getRequest() as Record<string, unknown>;
    expect(request.principal).toEqual({
      type: 'user',
      userId: 'u1',
      sessionId: 's1',
      organizationId: 'o1',
      role: 'admin',
    });
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

Expected: FAIL — `session-auth.guard.js` missing.

- [ ] **Step 3: Implement**

Create `apps/api/src/auth/guards/session-auth.guard.ts`:

```ts
import { parse as parseCookies } from 'cookie';
import {
  CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type {
  MembershipRepository,
  SessionRepository,
} from '@repo/core';
import type { Principal } from '@repo/auth';

import {
  MEMBERSHIP_REPOSITORY,
  SESSION_REPOSITORY,
} from '../../database/database.tokens.js';
import { JwtAccessTokenSigner } from '../../infra/tokens/jwt-access-token-signer.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly signer: JwtAccessTokenSigner,
    @Inject(SESSION_REPOSITORY)
    private readonly sessions: SessionRepository,
    @Inject(MEMBERSHIP_REPOSITORY)
    private readonly memberships: MembershipRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<RequestWithPrincipal>();

    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    let claims;
    try {
      claims = await this.signer.verify(token);
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }

    const session = await this.sessions.findById(claims.sid);
    if (!session || session.userId !== claims.sub) {
      throw new UnauthorizedException('Session not found');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Session expired');
    }

    const membership = await this.memberships.findByUserAndOrg(
      session.userId,
      session.currentOrganizationId,
    );
    if (!membership) {
      throw new UnauthorizedException('Not a member of the active organization');
    }

    const principal: Principal = {
      type: 'user',
      userId: session.userId,
      sessionId: session.id,
      organizationId: session.currentOrganizationId,
      role: membership.role,
    };
    request.principal = principal;
    return true;
  }

  private extractToken(
    request: RequestWithPrincipal,
  ): string | null {
    const header = request.headers.cookie;
    if (!header) return null;
    const cookies = parseCookies(header);
    return cookies.access_token ?? null;
  }
}
```

- [ ] **Step 4: Add `cookie` as a dependency**

Edit `apps/api/package.json` → add to `dependencies`:

```json
"cookie": "^1.0.2"
```

And to `devDependencies`:

```json
"@types/cookie": "^1.0.0"
```

Then install:

```bash
pnpm install
```

- [ ] **Step 5: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/guards/session-auth.guard.ts \
        apps/api/tests/auth/guards/session-auth.guard.test.ts \
        apps/api/package.json pnpm-lock.yaml
git commit -m "feat(api): add SessionAuthGuard"
```

---

## Task 4: `ApiKeyAuthGuard` (TDD)

Reads the `Authorization: Bearer <plain-key>` header, invokes the `AuthenticateApiKey` use case, attaches an `api_key` `Principal`.

**Files:**
- Create: `apps/api/src/auth/guards/api-key-auth.guard.ts`
- Create: `apps/api/tests/auth/guards/api-key-auth.guard.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/auth/guards/api-key-auth.guard.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ApiKeyRevokedError,
  type ApiKeyPrincipal,
} from '@repo/auth';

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

  it('maps ApiKeyRevokedError to UnauthorizedException', async () => {
    const guard = new ApiKeyAuthGuard(fakeReflector(), {
      execute: vi.fn().mockRejectedValue(new ApiKeyRevokedError()),
    });
    await expect(
      guard.canActivate(makeContext('Bearer nrk_live_bad')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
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
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/auth/guards/api-key-auth.guard.ts`:

```ts
import {
  CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  AuthenticateApiKey,
  DomainError,
  IpNotAllowedError,
} from '@repo/auth';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

@Injectable()
export class ApiKeyAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authenticate: Pick<AuthenticateApiKey, 'execute'>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<
      RequestWithPrincipal & { ip?: string }
    >();
    const plainKey = this.extractBearer(request.headers.authorization);
    if (!plainKey) {
      throw new UnauthorizedException('Missing API key');
    }

    try {
      const principal = await this.authenticate.execute({
        plainKey,
        ip: request.ip ?? null,
      });
      request.principal = principal;
      return true;
    } catch (error) {
      if (
        error instanceof ApiKeyRevokedError ||
        error instanceof ApiKeyExpiredError ||
        error instanceof IpNotAllowedError
      ) {
        throw new UnauthorizedException(error.code);
      }
      if (error instanceof DomainError) {
        throw new UnauthorizedException(error.code);
      }
      throw error;
    }
  }

  private extractBearer(header: string | string[] | undefined): string | null {
    if (!header) return null;
    const value = Array.isArray(header) ? header[0] : header;
    if (!value) return null;
    const match = /^Bearer\s+(.+)$/i.exec(value);
    return match ? (match[1] ?? null) : null;
  }
}
```

Notes:
- The constructor accepts `Pick<AuthenticateApiKey, 'execute'>` so tests can pass a mock object with just `execute`. In production DI, NestJS will inject the real `AuthenticateApiKey` instance (the registered provider from Plan 5c-1).
- `ApiKeyRevokedError`, `ApiKeyExpiredError`, `IpNotAllowedError` are explicitly caught and re-thrown as `UnauthorizedException` with the domain code as the message. The `DomainErrorFilter` (Task 7) handles these mappings for other endpoints — guards must throw `UnauthorizedException` directly because they're not in the exception filter chain for auth failures.

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/guards/api-key-auth.guard.ts \
        apps/api/tests/auth/guards/api-key-auth.guard.test.ts
git commit -m "feat(api): add ApiKeyAuthGuard"
```

---

## Task 5: `AnyAuthGuard` (TDD)

Tries the session guard first; if it fails, falls back to the API key guard. Succeeds if either authenticates. Fails if both fail.

**Files:**
- Create: `apps/api/src/auth/guards/any-auth.guard.ts`
- Create: `apps/api/tests/auth/guards/any-auth.guard.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/auth/guards/any-auth.guard.test.ts`:

```ts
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
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/auth/guards/any-auth.guard.ts`:

```ts
import {
  CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { ApiKeyAuthGuard } from './api-key-auth.guard.js';
import { SessionAuthGuard } from './session-auth.guard.js';

@Injectable()
export class AnyAuthGuard implements CanActivate {
  constructor(
    private readonly session: Pick<SessionAuthGuard, 'canActivate'>,
    private readonly apiKey: Pick<ApiKeyAuthGuard, 'canActivate'>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      if (await this.session.canActivate(context)) return true;
    } catch {
      // fall through to api key
    }
    try {
      if (await this.apiKey.canActivate(context)) return true;
    } catch {
      // both failed
    }
    throw new UnauthorizedException('Authentication required');
  }
}
```

- [ ] **Step 4: Run — verify PASSES + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/auth/guards/any-auth.guard.ts \
        apps/api/tests/auth/guards/any-auth.guard.test.ts
git commit -m "feat(api): add AnyAuthGuard combining session and api key guards"
```

---

## Task 6: `ScopeGuard` (global, TDD)

Reads `@RequireScope(...)` metadata and calls `can(principal, scope)` from `@repo/auth`. If the metadata is not set, returns `true` (no scope required). If the principal is missing, throws `UnauthorizedException`. If the scope is missing, throws `ForbiddenException`.

**Files:**
- Create: `apps/api/src/auth/guards/scope.guard.ts`
- Create: `apps/api/tests/auth/guards/scope.guard.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/auth/guards/scope.guard.test.ts`:

```ts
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
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/auth/guards/scope.guard.ts`:

```ts
import {
  CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { can } from '@repo/auth';

import { REQUIRED_SCOPE_KEY } from '../decorators/require-scope.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

@Injectable()
export class ScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredScope = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredScope) return true;

    const request = context
      .switchToHttp()
      .getRequest<RequestWithPrincipal>();
    if (!request.principal) {
      throw new UnauthorizedException('Principal required');
    }

    if (!can(request.principal, requiredScope)) {
      throw new ForbiddenException(`Missing scope: ${requiredScope}`);
    }
    return true;
  }
}
```

- [ ] **Step 4: Run — verify PASSES + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/auth/guards/scope.guard.ts \
        apps/api/tests/auth/guards/scope.guard.test.ts
git commit -m "feat(api): add ScopeGuard enforcing @RequireScope metadata"
```

---

## Task 7: `DomainErrorFilter` (TDD)

Catches `DomainError` subclasses thrown by controllers or use cases and maps them to HTTP responses following the spec (§6 — Domain error mapping).

**Files:**
- Create: `apps/api/src/auth/filters/domain-error.filter.ts`
- Create: `apps/api/tests/auth/filters/domain-error.filter.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/auth/filters/domain-error.filter.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  CannotRemoveLastOwnerError,
  DomainError,
  EmailAlreadyRegisteredError,
  EmailNotVerifiedError,
  InsufficientScopeError,
  InvalidCredentialsError,
  IpNotAllowedError,
  NotAMemberError,
  OrganizationSlugTakenError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserLockedError,
} from '@repo/core';

import { DomainErrorFilter } from '../../../src/auth/filters/domain-error.filter.js';

function makeHost(): {
  host: ArgumentsHost;
  status: ReturnType<typeof vi.fn>;
  json: ReturnType<typeof vi.fn>;
} {
  const status = vi.fn();
  const json = vi.fn();
  status.mockReturnValue({ json });
  const host: ArgumentsHost = {
    switchToHttp: () =>
      ({
        getResponse: () => ({ status }),
        getRequest: () => ({}),
        getNext: () => () => {},
      }) as never,
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('DomainErrorFilter', () => {
  const filter = new DomainErrorFilter();

  it.each([
    [new InvalidCredentialsError(), 401, { error: 'invalid_credentials' }],
    [
      new UserLockedError(new Date('2099-01-01T00:00:00.000Z')),
      423,
      {
        error: 'account_locked',
        unlockAt: '2099-01-01T00:00:00.000Z',
      },
    ],
    [
      new EmailAlreadyRegisteredError(),
      409,
      { error: 'email_already_registered' },
    ],
    [new EmailNotVerifiedError(), 403, { error: 'email_not_verified' }],
    [new TokenExpiredError(), 410, { error: 'token_expired' }],
    [new TokenAlreadyConsumedError(), 410, { error: 'token_already_consumed' }],
    [new TokenNotFoundError(), 410, { error: 'token_not_found' }],
    [
      new InsufficientScopeError('orders:write'),
      403,
      { error: 'insufficient_scope', required: 'orders:write' },
    ],
    [new NotAMemberError(), 403, { error: 'not_a_member' }],
    [new ApiKeyRevokedError(), 401, { error: 'api_key_revoked' }],
    [new ApiKeyExpiredError(), 401, { error: 'api_key_expired' }],
    [new IpNotAllowedError(), 403, { error: 'ip_not_allowed' }],
    [
      new OrganizationSlugTakenError(),
      409,
      { error: 'organization_slug_taken' },
    ],
    [
      new CannotRemoveLastOwnerError(),
      409,
      { error: 'cannot_remove_last_owner' },
    ],
  ] as const)(
    'maps %s to the correct HTTP response',
    (error, expectedStatus, expectedBody) => {
      const { host, status, json } = makeHost();
      filter.catch(error, host);
      expect(status).toHaveBeenCalledWith(expectedStatus);
      expect(json).toHaveBeenCalledWith(expectedBody);
    },
  );

  it('falls back to 500 for unknown DomainError subclasses', () => {
    class MysteryError extends DomainError {
      readonly code = 'mystery_error';
    }
    const { host, status, json } = makeHost();
    filter.catch(new MysteryError(), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ error: 'mystery_error' });
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/auth/filters/domain-error.filter.ts`:

```ts
import {
  ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';

import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  CannotRemoveLastOwnerError,
  DomainError,
  EmailAlreadyRegisteredError,
  EmailNotVerifiedError,
  InsufficientScopeError,
  InvalidCredentialsError,
  IpNotAllowedError,
  NotAMemberError,
  OrganizationSlugTakenError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserLockedError,
} from '@repo/core';

interface MappedResponse {
  status: number;
  body: Record<string, unknown>;
}

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.map(error);
    response.status(status).json(body);
  }

  private map(error: DomainError): MappedResponse {
    if (error instanceof InvalidCredentialsError) {
      return { status: 401, body: { error: 'invalid_credentials' } };
    }
    if (error instanceof UserLockedError) {
      return {
        status: 423,
        body: {
          error: 'account_locked',
          unlockAt: error.unlockAt.toISOString(),
        },
      };
    }
    if (error instanceof EmailAlreadyRegisteredError) {
      return { status: 409, body: { error: 'email_already_registered' } };
    }
    if (error instanceof EmailNotVerifiedError) {
      return { status: 403, body: { error: 'email_not_verified' } };
    }
    if (error instanceof TokenExpiredError) {
      return { status: 410, body: { error: 'token_expired' } };
    }
    if (error instanceof TokenAlreadyConsumedError) {
      return { status: 410, body: { error: 'token_already_consumed' } };
    }
    if (error instanceof TokenNotFoundError) {
      return { status: 410, body: { error: 'token_not_found' } };
    }
    if (error instanceof InsufficientScopeError) {
      return {
        status: 403,
        body: { error: 'insufficient_scope', required: error.required },
      };
    }
    if (error instanceof NotAMemberError) {
      return { status: 403, body: { error: 'not_a_member' } };
    }
    if (error instanceof ApiKeyRevokedError) {
      return { status: 401, body: { error: 'api_key_revoked' } };
    }
    if (error instanceof ApiKeyExpiredError) {
      return { status: 401, body: { error: 'api_key_expired' } };
    }
    if (error instanceof IpNotAllowedError) {
      return { status: 403, body: { error: 'ip_not_allowed' } };
    }
    if (error instanceof OrganizationSlugTakenError) {
      return { status: 409, body: { error: 'organization_slug_taken' } };
    }
    if (error instanceof CannotRemoveLastOwnerError) {
      return { status: 409, body: { error: 'cannot_remove_last_owner' } };
    }
    return { status: 500, body: { error: error.code } };
  }
}
```

- [ ] **Step 4: Run — verify PASSES + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/auth/filters/domain-error.filter.ts \
        apps/api/tests/auth/filters/domain-error.filter.test.ts
git commit -m "feat(api): add DomainErrorFilter mapping domain errors to HTTP"
```

---

## Task 8: Wire guards, decorators, filter into `AuthModule`

Until now every new class was a stand-alone file. Task 8 wires them into the DI graph. The `SessionAuthGuard` needs `Reflector`, `JwtAccessTokenSigner`, `SESSION_REPOSITORY`, `MEMBERSHIP_REPOSITORY`. `ApiKeyAuthGuard` needs `Reflector` and `AuthenticateApiKey`. `AnyAuthGuard` composes the first two. `ScopeGuard` just needs `Reflector`. `DomainErrorFilter` has no dependencies.

The guards are **not** applied globally in this plan — they are exported so controllers in Plan 5d can opt in per-route. The `ScopeGuard` and `DomainErrorFilter`, however, ARE applied globally via `main.ts`.

**Files:**
- Modify: `apps/api/src/auth/auth.module.ts`
- Modify: `apps/api/src/main.ts`

- [ ] **Step 1: Update `auth.module.ts`**

Replace its contents with:

```ts
import { Module, type Provider } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';

import { DomainErrorFilter } from './filters/domain-error.filter.js';
import { AnyAuthGuard } from './guards/any-auth.guard.js';
import { ApiKeyAuthGuard } from './guards/api-key-auth.guard.js';
import { ScopeGuard } from './guards/scope.guard.js';
import { SessionAuthGuard } from './guards/session-auth.guard.js';
import { apiKeyProviders } from './use-case-providers/api-key.providers.js';
import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';
import { organizationProviders } from './use-case-providers/organization.providers.js';

const guardProviders: Provider[] = [
  Reflector,
  SessionAuthGuard,
  ApiKeyAuthGuard,
  ScopeGuard,
  {
    provide: AnyAuthGuard,
    inject: [SessionAuthGuard, ApiKeyAuthGuard],
    useFactory: (session: SessionAuthGuard, apiKey: ApiKeyAuthGuard) =>
      new AnyAuthGuard(session, apiKey),
  },
];

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
  ...organizationProviders,
  ...apiKeyProviders,
  ...guardProviders,
  { provide: APP_GUARD, useExisting: ScopeGuard },
  { provide: APP_FILTER, useClass: DomainErrorFilter },
];

@Module({
  providers,
  exports: [
    ...identityProviders,
    ...emailFlowProviders,
    ...organizationProviders,
    ...apiKeyProviders,
    SessionAuthGuard,
    ApiKeyAuthGuard,
    AnyAuthGuard,
  ],
})
export class AuthModule {}
```

Notes:
- `APP_GUARD` + `ScopeGuard` makes the scope guard **global** — it runs on every request. Routes without `@RequireScope()` pass through.
- `APP_FILTER` + `DomainErrorFilter` makes the filter global.
- `SessionAuthGuard`, `ApiKeyAuthGuard`, `AnyAuthGuard` are exported for per-route `@UseGuards(...)` in Plan 5d.

- [ ] **Step 2: Nothing to add in `main.ts`**

The global providers (`APP_GUARD`, `APP_FILTER`) are picked up automatically — no `main.ts` change needed.

- [ ] **Step 3: Re-run the AuthModule smoke test**

```bash
pnpm --filter @repo/api test
```

The smoke test from Plan 5c-1 now has to resolve the new guard and filter providers in addition to the use cases. If anything is mis-wired it will fail here with a clear error.

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/auth.module.ts
git commit -m "feat(api): wire guards, decorators and filter into AuthModule"
```

---

## Task 9: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 8/8 successful.

- [ ] **Step 2: Full api test run**

```bash
pnpm --filter @repo/api test
```

Expected: 62 (Plan 5c-1) + ~50 new (decorators 4 + session guard 7 + api key guard 6 + any guard 3 + scope guard 6 + domain filter ~15) = ~110-115 tests pass.

- [ ] **Step 3: Boot the server end-to-end**

```bash
cp .env.example .env 2>/dev/null || true
DB_PATH="$(pwd)/dev.db"
DATABASE_URL="file:$DB_PATH" pnpm --filter @repo/db-prisma exec prisma db push --schema=./prisma/schema.prisma --skip-generate --accept-data-loss
sed -i.bak "s|DATABASE_URL=file:./dev.db|DATABASE_URL=file:$DB_PATH|" .env && rm -f .env.bak
set -a; source .env; set +a
pnpm --filter @repo/api start &
API_PID=$!
sleep 3
curl -sS http://localhost:3000/health
kill $API_PID
wait $API_PID 2>/dev/null || true
```

Expected: `{"ok":true,"driver":"prisma","env":"development"}`. The server boots with all guards and filter registered.

- [ ] **Step 4: Regressions**

```bash
pnpm --filter @repo/auth test       # 138
pnpm --filter @repo/db-prisma test  # 46
pnpm --filter @repo/db-mongoose test # 46
pnpm --filter @repo/emails test     # 5
pnpm --filter @repo/core test       # 7
```

All green.

- [ ] **Step 5: Plan complete**

`apps/api` now has a complete HTTP auth infrastructure:
- `Principal` request extension
- `SessionAuthGuard` (cookie-based JWT + DB session check)
- `ApiKeyAuthGuard` (Bearer token → `AuthenticateApiKey` use case)
- `AnyAuthGuard` (either works)
- `@Public()`, `@RequireScope()`, `@CurrentPrincipal()` decorators
- `ScopeGuard` applied globally via `APP_GUARD`
- `DomainErrorFilter` applied globally via `APP_FILTER`, mapping 14 domain error classes to HTTP responses

Plan 5d can now add the actual HTTP controllers that wire these together with the use cases.
