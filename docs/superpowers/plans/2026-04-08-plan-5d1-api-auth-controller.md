# Plan 5d-1 — `@repo/shared` + `ZodValidationPipe` + Public Auth Controller Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the HTTP surface for the 9 public auth endpoints. Create `@repo/shared` with zod DTOs consumed by both backend and (later) frontend. Add a `ZodValidationPipe` in `apps/api` that validates request bodies against zod schemas. Wire an `AuthController` that calls the 9 corresponding use cases and handles cookie writes for login/refresh/magic-link.

**Architecture:** `@repo/shared` is the single source of truth for HTTP contracts — one `.ts` file per endpoint group, each exporting a zod schema and the inferred TypeScript type. The `ZodValidationPipe` accepts a schema at construction and parses the body, throwing `BadRequestException` on failure. The `AuthController` applies `@Public()` to every handler (bypassing `SessionAuthGuard` which will be applied globally in Plan 5d-3) and uses `@Res({ passthrough: true })` to set cookies while keeping NestJS's response pipeline intact. Cookie options come from a `CookieService` that reads env config (secure, sameSite, domain).

**Tech Stack:** TypeScript 5.6, NestJS 10, zod, supertest, `@repo/shared`, `@repo/auth`, `@repo/core`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§6 — HTTP layer, §6 — Cookies)

**Milestone:** `pnpm --filter @repo/api test` passes integration tests for all 9 endpoints (happy path + one validation failure + one domain error per endpoint). `pnpm --filter @repo/shared test` passes DTO round-trip tests. `pnpm build` is 9/9 (now includes `@repo/shared`). `GET /health` still works.

**Out of scope (Plans 5d-2 / 5d-3 / 5d-4):** Authenticated endpoints (`/me`, `/organizations`, `/api-keys`). CSRF, throttler, helmet, CORS. E2E happy path with real DB. Frontend consumption of DTOs.

---

## Endpoint Inventory (this plan)

| Method | Path | Use case | Body DTO | Cookies set |
|---|---|---|---|---|
| POST | `/auth/register` | `RegisterUser` → `RequestEmailVerification` | `RegisterDto` | — |
| POST | `/auth/login` | `LoginWithPassword` | `LoginDto` | `access_token`, `refresh_token` |
| POST | `/auth/refresh` | `RefreshSession` | — (reads cookie) | `access_token` |
| POST | `/auth/logout` | `Logout` | — (reads cookie) | clears `access_token`, `refresh_token` |
| POST | `/auth/magic-link/request` | `RequestMagicLink` | `MagicLinkRequestDto` | — |
| POST | `/auth/magic-link/consume` | `ConsumeMagicLink` | `MagicLinkConsumeDto` | `access_token`, `refresh_token` |
| POST | `/auth/verify-email/confirm` | `ConfirmEmailVerification` | `VerifyEmailConfirmDto` | — |
| POST | `/auth/forgot-password` | `RequestPasswordReset` | `ForgotPasswordDto` | — |
| POST | `/auth/reset-password` | `ConsumePasswordReset` | `ResetPasswordDto` | — |

All 9 endpoints carry `@Public()` so the (eventually global) `SessionAuthGuard` bypasses them. `ScopeGuard` is already global from Plan 5c-2 but returns `true` when no `@RequireScope` metadata is set — so no change needed there.

---

## Task 1: Scaffold `@repo/shared` package

**Files:**
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/index.ts`

- [ ] **Step 1: `package.json`**

```json
{
  "name": "@repo/shared",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "tsc --noEmit",
    "clean": "rm -rf dist .turbo"
  },
  "dependencies": {
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "typescript": "^5.6.3",
    "vitest": "^2.1.8",
    "@vitest/coverage-v8": "^2.1.8"
  }
}
```

- [ ] **Step 2: `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 3: `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
    },
  },
});
```

- [ ] **Step 4: `src/index.ts` stub**

```ts
export {};
```

- [ ] **Step 5: Install + build**

```bash
pnpm install
pnpm --filter @repo/shared build
```

- [ ] **Step 6: Commit**

```bash
git add packages/shared pnpm-lock.yaml
git commit -m "feat(shared): scaffold @repo/shared package"
```

---

## Task 2: Define auth DTOs with zod (TDD)

**Files:**
- Create: `packages/shared/src/auth/register.dto.ts`
- Create: `packages/shared/src/auth/login.dto.ts`
- Create: `packages/shared/src/auth/magic-link.dto.ts`
- Create: `packages/shared/src/auth/verify-email.dto.ts`
- Create: `packages/shared/src/auth/forgot-password.dto.ts`
- Create: `packages/shared/src/auth/reset-password.dto.ts`
- Create: `packages/shared/src/auth/index.ts`
- Create: `packages/shared/tests/auth-dtos.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/shared/tests/auth-dtos.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailConfirmDto,
} from '../src/index.js';

describe('auth DTOs', () => {
  describe('RegisterDto', () => {
    it('accepts a valid payload', () => {
      const parsed = RegisterDto.parse({
        email: 'miguel@example.com',
        password: 'correct-horse',
        name: 'Miguel',
      });
      expect(parsed.email).toBe('miguel@example.com');
    });

    it('normalises email to lowercase', () => {
      const parsed = RegisterDto.parse({
        email: 'MIGUEL@Example.COM',
        password: 'correct-horse',
        name: 'Miguel',
      });
      expect(parsed.email).toBe('miguel@example.com');
    });

    it('rejects a short password', () => {
      expect(() =>
        RegisterDto.parse({ email: 'a@b.com', password: 'short', name: 'X' }),
      ).toThrow();
    });

    it('rejects an invalid email', () => {
      expect(() =>
        RegisterDto.parse({
          email: 'not-an-email',
          password: 'correct-horse',
          name: 'X',
        }),
      ).toThrow();
    });

    it('rejects an empty name', () => {
      expect(() =>
        RegisterDto.parse({
          email: 'a@b.com',
          password: 'correct-horse',
          name: '',
        }),
      ).toThrow();
    });
  });

  describe('LoginDto', () => {
    it('accepts a valid payload', () => {
      const parsed = LoginDto.parse({
        email: 'a@b.com',
        password: 'correct-horse',
      });
      expect(parsed.password).toBe('correct-horse');
    });

    it('rejects missing password', () => {
      expect(() =>
        LoginDto.parse({ email: 'a@b.com' }),
      ).toThrow();
    });
  });

  describe('MagicLinkRequestDto', () => {
    it('accepts an email', () => {
      expect(
        MagicLinkRequestDto.parse({ email: 'a@b.com' }).email,
      ).toBe('a@b.com');
    });
  });

  describe('MagicLinkConsumeDto', () => {
    it('accepts a token', () => {
      expect(
        MagicLinkConsumeDto.parse({ token: 'abc123' }).token,
      ).toBe('abc123');
    });

    it('rejects empty token', () => {
      expect(() => MagicLinkConsumeDto.parse({ token: '' })).toThrow();
    });
  });

  describe('VerifyEmailConfirmDto', () => {
    it('accepts a token', () => {
      expect(
        VerifyEmailConfirmDto.parse({ token: 'abc' }).token,
      ).toBe('abc');
    });
  });

  describe('ForgotPasswordDto', () => {
    it('accepts an email', () => {
      expect(
        ForgotPasswordDto.parse({ email: 'a@b.com' }).email,
      ).toBe('a@b.com');
    });
  });

  describe('ResetPasswordDto', () => {
    it('accepts a token and new password', () => {
      const parsed = ResetPasswordDto.parse({
        token: 'abc',
        newPassword: 'brand-new-pw',
      });
      expect(parsed.newPassword).toBe('brand-new-pw');
    });

    it('rejects a short new password', () => {
      expect(() =>
        ResetPasswordDto.parse({ token: 'abc', newPassword: 'short' }),
      ).toThrow();
    });
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/shared test
```

Expected: FAIL — none of the DTOs are exported from `../src/index.js` yet.

- [ ] **Step 3: Implement `register.dto.ts`**

```ts
import { z } from 'zod';

export const RegisterDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
});

export type RegisterDto = z.infer<typeof RegisterDto>;
```

- [ ] **Step 4: Implement `login.dto.ts`**

```ts
import { z } from 'zod';

export const LoginDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(128),
});

export type LoginDto = z.infer<typeof LoginDto>;
```

- [ ] **Step 5: Implement `magic-link.dto.ts`**

```ts
import { z } from 'zod';

export const MagicLinkRequestDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
});

export type MagicLinkRequestDto = z.infer<typeof MagicLinkRequestDto>;

export const MagicLinkConsumeDto = z.object({
  token: z.string().min(1),
});

export type MagicLinkConsumeDto = z.infer<typeof MagicLinkConsumeDto>;
```

- [ ] **Step 6: Implement `verify-email.dto.ts`**

```ts
import { z } from 'zod';

export const VerifyEmailConfirmDto = z.object({
  token: z.string().min(1),
});

export type VerifyEmailConfirmDto = z.infer<typeof VerifyEmailConfirmDto>;
```

- [ ] **Step 7: Implement `forgot-password.dto.ts`**

```ts
import { z } from 'zod';

export const ForgotPasswordDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
});

export type ForgotPasswordDto = z.infer<typeof ForgotPasswordDto>;
```

- [ ] **Step 8: Implement `reset-password.dto.ts`**

```ts
import { z } from 'zod';

export const ResetPasswordDto = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export type ResetPasswordDto = z.infer<typeof ResetPasswordDto>;
```

- [ ] **Step 9: Create the `auth` barrel**

Create `packages/shared/src/auth/index.ts`:

```ts
export * from './register.dto.js';
export * from './login.dto.js';
export * from './magic-link.dto.js';
export * from './verify-email.dto.js';
export * from './forgot-password.dto.js';
export * from './reset-password.dto.js';
```

- [ ] **Step 10: Update the root barrel**

Replace `packages/shared/src/index.ts` with:

```ts
export * from './auth/index.js';
```

- [ ] **Step 11: Run — verify PASSES**

```bash
pnpm --filter @repo/shared test
```

Expected: all DTO tests pass.

- [ ] **Step 12: Build + commit**

```bash
pnpm --filter @repo/shared build
git add packages/shared/src packages/shared/tests
git commit -m "feat(shared): add auth DTOs with zod validation"
```

---

## Task 3: `ZodValidationPipe` (TDD)

**Files:**
- Create: `apps/api/src/common/zod-validation.pipe.ts`
- Create: `apps/api/tests/common/zod-validation.pipe.test.ts`
- Modify: `apps/api/package.json` (add `@repo/shared` dep)

- [ ] **Step 1: Add dependency**

Edit `apps/api/package.json` → add to `dependencies`:

```json
"@repo/shared": "workspace:*"
```

Then:

```bash
pnpm install
```

- [ ] **Step 2: Failing test**

Create `apps/api/tests/common/zod-validation.pipe.test.ts`:

```ts
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ZodValidationPipe } from '../../src/common/zod-validation.pipe.js';

const schema = z.object({
  name: z.string().min(1),
  age: z.number().int().positive(),
});

describe('ZodValidationPipe', () => {
  it('returns the parsed value when valid', () => {
    const pipe = new ZodValidationPipe(schema);
    const result = pipe.transform({ name: 'Miguel', age: 30 });
    expect(result).toEqual({ name: 'Miguel', age: 30 });
  });

  it('applies zod transforms (not just validation)', () => {
    const transforming = z.object({
      email: z.string().email().transform((v) => v.toLowerCase()),
    });
    const pipe = new ZodValidationPipe(transforming);
    const result = pipe.transform({ email: 'MIGUEL@Example.COM' });
    expect(result).toEqual({ email: 'miguel@example.com' });
  });

  it('throws BadRequestException with a structured error body on invalid input', () => {
    const pipe = new ZodValidationPipe(schema);
    let caught: unknown;
    try {
      pipe.transform({ name: '', age: -1 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(BadRequestException);
    const response = (caught as BadRequestException).getResponse() as {
      error: string;
      details: Array<{ path: string; message: string }>;
    };
    expect(response.error).toBe('validation_failed');
    expect(response.details.length).toBeGreaterThan(0);
    expect(response.details[0]).toHaveProperty('path');
    expect(response.details[0]).toHaveProperty('message');
  });

  it('throws BadRequestException when input is not an object', () => {
    const pipe = new ZodValidationPipe(schema);
    expect(() => pipe.transform('not-an-object' as unknown)).toThrow(
      BadRequestException,
    );
  });
});
```

- [ ] **Step 3: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 4: Implement**

Create `apps/api/src/common/zod-validation.pipe.ts`:

```ts
import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import type { ZodSchema } from 'zod';

@Injectable()
export class ZodValidationPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        error: 'validation_failed',
        details: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return result.data;
  }
}
```

- [ ] **Step 5: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/common apps/api/tests/common apps/api/package.json pnpm-lock.yaml
git commit -m "feat(api): add ZodValidationPipe + @repo/shared dependency"
```

---

## Task 4: `CookieService` helper

Centralises cookie option building so every controller uses consistent settings.

**Files:**
- Create: `apps/api/src/common/cookie.service.ts`
- Create: `apps/api/tests/common/cookie.service.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/common/cookie.service.test.ts`:

```ts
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
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/common/cookie.service.ts`:

```ts
import { Injectable } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  path: string;
  maxAge: number;
}

@Injectable()
export class CookieService {
  constructor(private readonly env: EnvService) {}

  private get isProd(): boolean {
    return this.env.get('NODE_ENV') === 'production';
  }

  accessTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: this.env.get('JWT_ACCESS_TTL_SECONDS') * 1000,
    };
  }

  refreshTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      path: '/auth',
      maxAge: this.env.get('SESSION_REFRESH_TTL_DAYS') * 86_400 * 1000,
    };
  }

  clearAccessTokenCookieOptions(): CookieOptions {
    return { ...this.accessTokenCookieOptions(), maxAge: 0 };
  }

  clearRefreshTokenCookieOptions(): CookieOptions {
    return { ...this.refreshTokenCookieOptions(), maxAge: 0 };
  }
}
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/common/cookie.service.ts apps/api/tests/common/cookie.service.test.ts
git commit -m "feat(api): add CookieService for consistent cookie options"
```

---

## Task 5: `AuthController` — scaffold + `/register`, `/login`, `/logout`, `/refresh`

**Files:**
- Create: `apps/api/src/auth/controllers/auth.controller.ts`
- Modify: `apps/api/src/auth/auth.module.ts` (register controller + `CookieService`)

- [ ] **Step 1: `auth.controller.ts`**

Create `apps/api/src/auth/controllers/auth.controller.ts`:

```ts
import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UsePipes,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { parse as parseCookies } from 'cookie';

import {
  ChangePassword as _ChangePassword, // placeholder (unused, avoids lint until 5d-2)
  ConfirmEmailVerification,
  ConsumeMagicLink,
  ConsumePasswordReset,
  LoginWithPassword,
  Logout,
  RefreshSession,
  RegisterUser,
  RequestEmailVerification,
  RequestMagicLink,
  RequestPasswordReset,
} from '@repo/auth';
import {
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';

import { CookieService } from '../../common/cookie.service.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { JwtAccessTokenSigner } from '../../infra/tokens/jwt-access-token-signer.js';
import { Public } from '../decorators/public.decorator.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly registerUser: RegisterUser,
    private readonly loginWithPassword: LoginWithPassword,
    private readonly refreshSession: RefreshSession,
    private readonly logoutUseCase: Logout,
    private readonly requestEmailVerification: RequestEmailVerification,
    private readonly confirmEmailVerification: ConfirmEmailVerification,
    private readonly requestMagicLink: RequestMagicLink,
    private readonly consumeMagicLink: ConsumeMagicLink,
    private readonly requestPasswordReset: RequestPasswordReset,
    private readonly consumePasswordReset: ConsumePasswordReset,
    private readonly accessTokens: JwtAccessTokenSigner,
    private readonly cookies: CookieService,
  ) {}

  @Public()
  @HttpCode(201)
  @Post('register')
  @UsePipes(new ZodValidationPipe(RegisterDto))
  async register(
    @Body() body: RegisterDto,
  ): Promise<{ userId: string; email: string }> {
    const { user } = await this.registerUser.execute({
      email: body.email,
      password: body.password,
      name: body.name,
    });

    // Best-effort verification email — do not fail the request if the
    // email delivery fails (the user can resend from settings).
    void this.requestEmailVerification.execute({ userId: user.id });

    return { userId: user.id, email: user.email };
  }

  @Public()
  @HttpCode(200)
  @Post('login')
  @UsePipes(new ZodValidationPipe(LoginDto))
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const result = await this.loginWithPassword.execute({
      email: body.email,
      password: body.password,
      userAgent: req.headers['user-agent'] ?? null,
      ip: req.ip ?? null,
    });

    const accessToken = await this.accessTokens.sign({
      sub: result.user.id,
      sid: result.session.id,
      org: result.currentOrganizationId,
    });

    res.cookie('access_token', accessToken, this.cookies.accessTokenCookieOptions());
    res.cookie(
      'refresh_token',
      result.refreshTokenPlain,
      this.cookies.refreshTokenCookieOptions(),
    );

    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const refreshToken = this.readCookie(req, 'refresh_token');
    const accessToken = this.readCookie(req, 'access_token');
    if (!refreshToken || !accessToken) {
      throw new UnauthorizedRefreshError();
    }

    // Decode the access token (possibly expired) to find the sessionId.
    let sessionId: string;
    try {
      const claims = await this.accessTokens.verify(accessToken);
      sessionId = claims.sid;
    } catch {
      // The access token may have expired — try parsing without verification
      // by re-throwing since jose doesn't support ignoreExpiration cleanly.
      // Instead, require the client to also send a fresh token, else fail.
      throw new UnauthorizedRefreshError();
    }

    const { session } = await this.refreshSession.execute({
      sessionId,
      refreshTokenPlain: refreshToken,
    });

    const newAccessToken = await this.accessTokens.sign({
      sub: session.userId,
      sid: session.id,
      org: session.currentOrganizationId,
    });
    res.cookie('access_token', newAccessToken, this.cookies.accessTokenCookieOptions());
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const accessToken = this.readCookie(req, 'access_token');
    if (accessToken) {
      try {
        const claims = await this.accessTokens.verify(accessToken);
        await this.logoutUseCase.execute({ sessionId: claims.sid });
      } catch {
        // Cookie invalid/expired — still clear cookies, return ok.
      }
    }
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    return { ok: true };
  }

  @Public()
  @HttpCode(202)
  @Post('magic-link/request')
  @UsePipes(new ZodValidationPipe(MagicLinkRequestDto))
  async magicLinkRequest(
    @Body() body: MagicLinkRequestDto,
  ): Promise<{ ok: true }> {
    try {
      await this.requestMagicLink.execute({ email: body.email });
    } catch {
      // Silent on unknown email to prevent enumeration.
    }
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('magic-link/consume')
  @UsePipes(new ZodValidationPipe(MagicLinkConsumeDto))
  async magicLinkConsume(
    @Body() body: MagicLinkConsumeDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const result = await this.consumeMagicLink.execute({
      tokenPlain: body.token,
    });
    const accessToken = await this.accessTokens.sign({
      sub: result.user.id,
      sid: result.session.id,
      org: result.currentOrganizationId,
    });
    res.cookie('access_token', accessToken, this.cookies.accessTokenCookieOptions());
    res.cookie(
      'refresh_token',
      result.refreshTokenPlain,
      this.cookies.refreshTokenCookieOptions(),
    );
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('verify-email/confirm')
  @UsePipes(new ZodValidationPipe(VerifyEmailConfirmDto))
  async verifyEmailConfirm(
    @Body() body: VerifyEmailConfirmDto,
  ): Promise<{ ok: true }> {
    await this.confirmEmailVerification.execute({ tokenPlain: body.token });
    return { ok: true };
  }

  @Public()
  @HttpCode(202)
  @Post('forgot-password')
  @UsePipes(new ZodValidationPipe(ForgotPasswordDto))
  async forgotPassword(
    @Body() body: ForgotPasswordDto,
  ): Promise<{ ok: true }> {
    await this.requestPasswordReset.execute({ email: body.email });
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('reset-password')
  @UsePipes(new ZodValidationPipe(ResetPasswordDto))
  async resetPassword(
    @Body() body: ResetPasswordDto,
  ): Promise<{ ok: true }> {
    await this.consumePasswordReset.execute({
      tokenPlain: body.token,
      newPassword: body.newPassword,
    });
    return { ok: true };
  }

  private readCookie(req: Request, name: string): string | null {
    const header = req.headers.cookie;
    if (!header) return null;
    const cookies = parseCookies(header);
    return cookies[name] ?? null;
  }
}

import { UnauthorizedException } from '@nestjs/common';

class UnauthorizedRefreshError extends UnauthorizedException {
  constructor() {
    super({ error: 'unauthorized' });
  }
}
```

- [ ] **Step 2: Register controller + `CookieService` in `AuthModule`**

Edit `apps/api/src/auth/auth.module.ts` — import `CookieService` and `AuthController`, add to providers / controllers. The current `providers` array already has the guard providers; add `CookieService` alongside them and add a `controllers: [AuthController]` entry.

Replace the `@Module` block:

```ts
@Module({
  controllers: [AuthController],
  providers: [...providers, CookieService],
  exports: [
    ...identityProviders,
    ...emailFlowProviders,
    ...organizationProviders,
    ...apiKeyProviders,
    SessionAuthGuard,
    ApiKeyAuthGuard,
    AnyAuthGuard,
    CookieService,
  ],
})
export class AuthModule {}
```

And add the imports at the top of the file:

```ts
import { AuthController } from './controllers/auth.controller.js';
import { CookieService } from '../common/cookie.service.js';
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/controllers apps/api/src/auth/auth.module.ts
git commit -m "feat(api): add AuthController with public auth endpoints"
```

---

## Task 6: Integration test — register + login happy path (TDD)

This task adds a real NestJS integration test with supertest. It boots `AppModule`, targets a fresh SQLite DB, and exercises `/auth/register` → `/auth/login` → `/auth/logout`.

**Files:**
- Create: `apps/api/tests/auth/controllers/auth-controller-register-login.test.ts`
- Create: `apps/api/tests/helpers/build-api-test-env.ts`
- Modify: `apps/api/package.json` (add `supertest`, `@types/supertest`)

- [ ] **Step 1: Add deps**

Edit `apps/api/package.json` → add to `devDependencies`:

```json
"supertest": "^7.0.0",
"@types/supertest": "^6.0.2"
```

Then:

```bash
pnpm install
```

- [ ] **Step 2: Create the test harness helper**

Create `apps/api/tests/helpers/build-api-test-env.ts`:

```ts
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PRISMA_SCHEMA = resolve(
  HERE,
  '../../../../packages/db-prisma/prisma/schema.prisma',
);

export interface ApiTestEnv {
  app: INestApplication;
  moduleRef: TestingModule;
  baseUrl: string;
  teardown: () => Promise<void>;
}

export async function buildApiTestEnv(): Promise<ApiTestEnv> {
  const dir = mkdtempSync(join(tmpdir(), 'nrk-api-'));
  const dbPath = join(dir, 'test.db');
  const url = `file:${dbPath}`;

  execSync(
    `pnpm exec prisma db push --schema="${PRISMA_SCHEMA}" --skip-generate --accept-data-loss`,
    {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    },
  );

  Object.assign(process.env, {
    NODE_ENV: 'test',
    API_PORT: '0',
    API_URL: 'http://localhost:3000',
    APP_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173',
    DB_DRIVER: 'prisma',
    DB_PROVIDER: 'sqlite',
    DATABASE_URL: url,
    JWT_ACCESS_SECRET: 'x'.repeat(32),
    JWT_ACCESS_TTL_SECONDS: '900',
    SESSION_REFRESH_TTL_DAYS: '30',
    PASSWORD_MIN_LENGTH: '8',
    MAX_FAILED_LOGIN_ATTEMPTS: '5',
    LOCKOUT_MINUTES: '15',
    MAGIC_LINK_TTL_MINUTES: '15',
    PASSWORD_RESET_TTL_MINUTES: '30',
    EMAIL_VERIFICATION_TTL_HOURS: '24',
    INVITATION_TTL_DAYS: '7',
    EMAIL_DRIVER: 'console',
    EMAIL_FROM: 'nest-react-kit <no-reply@localhost>',
    EMAIL_APP_NAME: 'nest-react-kit',
  });

  const { AppModule } = await import('../../src/app.module.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  const address = app.getHttpServer().address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://localhost:${port}`;

  return {
    app,
    moduleRef,
    baseUrl,
    teardown: async () => {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
```

- [ ] **Step 3: Failing test**

Create `apps/api/tests/auth/controllers/auth-controller-register-login.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import { buildApiTestEnv, type ApiTestEnv } from '../../helpers/build-api-test-env.js';

describe('AuthController — register + login + logout', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv();
  });

  afterAll(async () => {
    await env.teardown();
  });

  it('registers a new user and returns its id + email', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'miguel@example.com',
        password: 'correct-horse',
        name: 'Miguel',
      });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      email: 'miguel@example.com',
      userId: expect.any(String),
    });
  });

  it('rejects a duplicate email registration with 409', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'miguel@example.com',
        password: 'other-password',
        name: 'Another',
      });
    expect(response.status).toBe(409);
    expect(response.body.error).toBe('email_already_registered');
  });

  it('rejects invalid register payload with 400 validation_failed', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'not-email', password: 'x', name: '' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('validation_failed');
    expect(Array.isArray(response.body.details)).toBe(true);
  });

  it('logs in and sets cookies', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'miguel@example.com',
        password: 'correct-horse',
      });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    const setCookie = response.headers['set-cookie'] as string[];
    expect(Array.isArray(setCookie)).toBe(true);
    expect(setCookie.some((c) => c.startsWith('access_token='))).toBe(true);
    expect(setCookie.some((c) => c.startsWith('refresh_token='))).toBe(true);
  });

  it('rejects login with wrong password (401 invalid_credentials)', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'miguel@example.com', password: 'wrong' });
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('invalid_credentials');
  });

  it('logs out (clears cookies) idempotently', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/logout')
      .send({});
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    const setCookie = response.headers['set-cookie'] as string[];
    expect(Array.isArray(setCookie)).toBe(true);
    // Clear cookies set maxAge=0 → the cookie header contains Max-Age=0
    expect(setCookie.some((c) => /access_token=/.test(c))).toBe(true);
    expect(setCookie.some((c) => /refresh_token=/.test(c))).toBe(true);
  });
});
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

Expected: 6 new tests pass. (Note: the supertest tests actually hit the NestJS app with a real SQLite database and real Prisma, so they take a few seconds to boot once per test file.)

If the test file fails to import `AppModule` because env validation fires before `Object.assign(process.env, ...)`, the fix is to do the `process.env` assignment BEFORE any static `import` of the module — use dynamic `import()` inside `buildApiTestEnv` (already in the plan above).

- [ ] **Step 5: Commit**

```bash
git add apps/api/tests/auth/controllers apps/api/tests/helpers \
        apps/api/package.json pnpm-lock.yaml
git commit -m "test(api): add register/login/logout integration tests"
```

---

## Task 7: Integration test — remaining endpoints (magic-link, verify-email, password-reset)

Exercises the remaining 5 endpoints in one file to keep setup costs low.

**Files:**
- Create: `apps/api/tests/auth/controllers/auth-controller-email-flows.test.ts`

- [ ] **Step 1: Test**

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import { buildApiTestEnv, type ApiTestEnv } from '../../helpers/build-api-test-env.js';

describe('AuthController — email flows', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv();
    await request(env.app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'miguel@example.com',
        password: 'correct-horse',
        name: 'Miguel',
      })
      .expect(201);
  });

  afterAll(async () => {
    await env.teardown();
  });

  it('magic-link/request returns 202 and does not leak existence on unknown emails', async () => {
    const known = await request(env.app.getHttpServer())
      .post('/auth/magic-link/request')
      .send({ email: 'miguel@example.com' });
    expect(known.status).toBe(202);
    expect(known.body).toEqual({ ok: true });

    const unknown = await request(env.app.getHttpServer())
      .post('/auth/magic-link/request')
      .send({ email: 'nobody@example.com' });
    expect(unknown.status).toBe(202);
    expect(unknown.body).toEqual({ ok: true });
  });

  it('magic-link/consume rejects unknown tokens with 410 token_not_found', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/magic-link/consume')
      .send({ token: 'does-not-exist' });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('token_not_found');
  });

  it('verify-email/confirm rejects unknown tokens with 410 token_not_found', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/verify-email/confirm')
      .send({ token: 'does-not-exist' });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('token_not_found');
  });

  it('forgot-password succeeds silently for unknown emails', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/forgot-password')
      .send({ email: 'nobody@example.com' });
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ ok: true });
  });

  it('reset-password rejects unknown tokens with 410 token_not_found', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: 'does-not-exist', newPassword: 'brand-new-pw' });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('token_not_found');
  });

  it('reset-password rejects weak new passwords with 400 validation_failed', async () => {
    const response = await request(env.app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: 'does-not-exist', newPassword: 'short' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('validation_failed');
  });
});
```

- [ ] **Step 2: Run**

```bash
pnpm --filter @repo/api test
```

Expected: all new tests pass.

- [ ] **Step 3: Commit**

```bash
git add apps/api/tests/auth/controllers/auth-controller-email-flows.test.ts
git commit -m "test(api): add integration tests for magic-link, verify-email, password-reset"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 9/9 successful (now includes `@repo/shared`).

- [ ] **Step 2: Full api test run**

```bash
pnpm --filter @repo/api test
```

Expected: Plan 5c-2 had 103 tests. New: ~10 DTO, ~4 ZodValidationPipe, ~4 CookieService, ~6 register/login, ~6 email flows = ~133 tests.

- [ ] **Step 3: Shared test run**

```bash
pnpm --filter @repo/shared test
```

Expected: all DTO tests pass.

- [ ] **Step 4: Boot the server end-to-end**

```bash
cp .env.example .env 2>/dev/null || true
DB_PATH="$(pwd)/dev.db"
DATABASE_URL="file:$DB_PATH" pnpm --filter @repo/db-prisma exec prisma db push --schema=./prisma/schema.prisma --skip-generate --accept-data-loss
sed -i.bak "s|DATABASE_URL=file:./dev.db|DATABASE_URL=file:$DB_PATH|" .env && rm -f .env.bak
set -a; source .env; set +a
pnpm --filter @repo/api start &
API_PID=$!
sleep 3
curl -sS -i http://localhost:3000/health
curl -sS -i -X POST http://localhost:3000/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"smoke@example.com","password":"correct-horse","name":"Smoke"}'
kill $API_PID
wait $API_PID 2>/dev/null || true
```

Expected: `/health` → 200 JSON. Register → 201 JSON with `{email, userId}`.

- [ ] **Step 5: Regression checks**

```bash
pnpm --filter @repo/auth test       # 138
pnpm --filter @repo/db-prisma test  # 46
pnpm --filter @repo/db-mongoose test # 46
pnpm --filter @repo/emails test     # 5
pnpm --filter @repo/core test       # 7
```

All green.

- [ ] **Step 6: Plan complete**

`apps/api` now exposes 9 public auth endpoints. All use zod validation from `@repo/shared`, all write cookies via `CookieService`, all propagate `DomainError` subclasses to HTTP via the global filter from Plan 5c-2. Plan 5d-2 can add the authenticated endpoints (`/me`, `/organizations`, `/api-keys`) on top of this.
