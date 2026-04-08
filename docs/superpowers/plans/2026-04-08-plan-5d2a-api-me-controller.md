# Plan 5d-2a — `apps/api` `/me` Controller + `GetMyProfile` Use Case Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the authenticated `/me` endpoints (profile read/update, change password, sessions management, switch organization, request email verification). Introduces a new `GetMyProfile` use case in `@repo/auth` to return the current user + their memberships. Adds 3 new DTOs to `@repo/shared`. Wires the `MeController` with `@UseGuards(SessionAuthGuard)` per-route and integration tests via supertest.

**Architecture:** `MeController` sits alongside `AuthController` but every route is protected by `SessionAuthGuard` (applied at class level via `@UseGuards`). Each handler reads the authenticated user from `@CurrentPrincipal()` and delegates to use cases. `SwitchCurrentOrganization` needs to re-issue the access token cookie because the JWT carries `org` — after switching, the old token still claims the previous org until re-signed. The controller signs a fresh token and sets a new cookie.

**Tech Stack:** TypeScript 5.6, NestJS 10, zod, supertest, `@repo/shared`, `@repo/auth`, `@repo/core`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§6 — HTTP layer)

**Milestone:** `pnpm --filter @repo/api test` passes new tests for all 8 `/me` endpoints. `pnpm --filter @repo/auth test` passes GetMyProfile unit tests. `pnpm build` is 9/9. No regressions in the 379 existing tests.

**Out of scope (Plan 5d-2b):** `/organizations`, `/organizations/:id/members`, `/organizations/:id/api-keys`, `/organizations/:id/invitations`, `/auth/invitations/accept`.

---

## Endpoint Inventory (this plan)

| Method | Path | Use case | Body DTO | Scope required |
|---|---|---|---|---|
| GET | `/me` | `GetMyProfile` (new) | — | `profile:read` |
| PATCH | `/me` | `UpdateUserProfile` | `UpdateProfileDto` | `profile:write` |
| POST | `/me/password` | `ChangePassword` | `ChangePasswordDto` | `profile:write` |
| GET | `/me/sessions` | `ListUserSessions` | — | `profile:read` |
| DELETE | `/me/sessions/:id` | `Logout` | — | `profile:write` |
| POST | `/me/logout-all` | `LogoutAllSessions` | — | `profile:write` |
| POST | `/me/switch-organization` | `SwitchCurrentOrganization` | `SwitchOrganizationDto` | `profile:write` |
| POST | `/me/verify-email/request` | `RequestEmailVerification` | — | `profile:read` |

Every endpoint is protected by `SessionAuthGuard` at the class level and `ScopeGuard` globally (Plan 5c-2). All users have `profile:read` and `profile:write` via their role in `ROLE_SCOPES`, so these checks pass for any authenticated user.

---

## Task 1: `GetMyProfile` use case in `@repo/auth` (TDD)

**Files:**
- Create: `packages/auth/src/use-cases/get-my-profile.ts`
- Create: `packages/auth/tests/use-cases/get-my-profile.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/get-my-profile.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { GetMyProfile } from '../../src/use-cases/get-my-profile.js';

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:pw',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org1 = await env.organizations.create({
    name: 'Personal',
    slug: 'personal',
    isPersonal: true,
  });
  const org2 = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: user.id,
    organizationId: org1.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId: user.id,
    organizationId: org2.id,
    role: 'admin',
  });
  const useCase = new GetMyProfile(
    { users: env.users, memberships: env.memberships, organizations: env.organizations },
    {},
    {},
  );
  return { env, useCase, user, org1, org2 };
}

describe('GetMyProfile', () => {
  it('returns the user, their memberships and the matching organizations', async () => {
    const { useCase, user, org1, org2 } = await setup();
    const result = await useCase.execute({ userId: user.id });
    expect(result.user.id).toBe(user.id);
    expect(result.user.email).toBe('miguel@example.com');
    expect(result.memberships).toHaveLength(2);
    expect(result.organizations.map((o) => o.id).sort()).toEqual(
      [org1.id, org2.id].sort(),
    );
  });

  it('returns an empty memberships list when the user has none', async () => {
    const { env } = await setup();
    const orphan = await env.users.create({
      email: 'orphan@example.com',
      hashedPassword: 'fake:pw',
      name: 'Orphan',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const useCase = new GetMyProfile(
      {
        users: env.users,
        memberships: env.memberships,
        organizations: env.organizations,
      },
      {},
      {},
    );
    const result = await useCase.execute({ userId: orphan.id });
    expect(result.memberships).toEqual([]);
    expect(result.organizations).toEqual([]);
  });

  it('throws UserNotFoundError for an unknown user id', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/auth test
```

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/get-my-profile.ts`:

```ts
import {
  UserNotFoundError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
  type User,
  type UserRepository,
} from '@repo/core';

export interface GetMyProfileRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  organizations: OrganizationRepository;
}

export type GetMyProfilePorts = Record<string, never>;
export type GetMyProfileConfig = Record<string, never>;

export interface GetMyProfileInput {
  userId: Id;
}

export interface GetMyProfileOutput {
  user: User;
  memberships: Membership[];
  organizations: Organization[];
}

export class GetMyProfile {
  constructor(
    private readonly repos: GetMyProfileRepos,
    private readonly _ports: GetMyProfilePorts,
    private readonly _config: GetMyProfileConfig,
  ) {}

  async execute(input: GetMyProfileInput): Promise<GetMyProfileOutput> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    const memberships = await this.repos.memberships.listByUser(user.id);
    const orgIds = memberships.map((m) => m.organizationId);
    const organizations = (
      await Promise.all(orgIds.map((id) => this.repos.organizations.findById(id)))
    ).filter((o): o is Organization => o !== null);

    return { user, memberships, organizations };
  }
}
```

- [ ] **Step 4: Export from barrel**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './get-my-profile.js';
```

- [ ] **Step 5: Run — verify PASSES**

```bash
pnpm --filter @repo/auth test
```

Expected: 3 new tests pass + 138 existing still green = 141 total.

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/get-my-profile.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/get-my-profile.test.ts
git commit -m "feat(auth): add GetMyProfile use case"
```

---

## Task 2: Wire `GetMyProfile` provider in `apps/api`

**Files:**
- Modify: `apps/api/src/auth/use-case-providers/identity.providers.ts` (or add to profile.providers.ts)

Looking at the existing split (identity / email-flow / organization / api-key), `GetMyProfile` fits best in `identity.providers.ts` because it's a "read current user" use case.

- [ ] **Step 1: Edit `identity.providers.ts`**

Add the import at the top:

```ts
import {
  ChangePassword,
  GetMyProfile,
  LoginWithPassword,
  Logout,
  LogoutAllSessions,
  RefreshSession,
  RegisterUser,
} from '@repo/auth';
```

Add to the imported type list:

```ts
import type {
  Clock,
  MembershipRepository,
  OrganizationRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UnitOfWork,
  UserRepository,
} from '@repo/core';
```

(OrganizationRepository may already be imported — verify.)

Append a new provider at the end of the `identityProviders` array (before the closing `];`):

```ts
  {
    provide: GetMyProfile,
    inject: [USER_REPOSITORY, MEMBERSHIP_REPOSITORY, ORGANIZATION_REPOSITORY],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      organizations: OrganizationRepository,
    ) =>
      new GetMyProfile(
        { users, memberships, organizations },
        {},
        {},
      ),
  },
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/use-case-providers/identity.providers.ts
git commit -m "feat(api): wire GetMyProfile use case provider"
```

---

## Task 3: Add `/me` DTOs to `@repo/shared` (TDD)

**Files:**
- Create: `packages/shared/src/auth/update-profile.dto.ts`
- Create: `packages/shared/src/auth/change-password.dto.ts`
- Create: `packages/shared/src/auth/switch-organization.dto.ts`
- Modify: `packages/shared/src/auth/index.ts`
- Modify: `packages/shared/tests/auth-dtos.test.ts`

- [ ] **Step 1: Add tests**

Append to `packages/shared/tests/auth-dtos.test.ts` before the closing `});` of the top-level `describe`:

```ts
  describe('UpdateProfileDto', () => {
    it('accepts a valid name', () => {
      expect(UpdateProfileDto.parse({ name: 'Miguel A.' }).name).toBe(
        'Miguel A.',
      );
    });

    it('rejects empty name', () => {
      expect(() => UpdateProfileDto.parse({ name: '' })).toThrow();
    });
  });

  describe('ChangePasswordDto', () => {
    it('accepts a valid payload', () => {
      const parsed = ChangePasswordDto.parse({
        currentPassword: 'old-pw-long',
        newPassword: 'new-pw-long',
      });
      expect(parsed.newPassword).toBe('new-pw-long');
    });

    it('rejects a short new password', () => {
      expect(() =>
        ChangePasswordDto.parse({
          currentPassword: 'old-pw-long',
          newPassword: 'short',
        }),
      ).toThrow();
    });

    it('rejects missing current password', () => {
      expect(() =>
        ChangePasswordDto.parse({ newPassword: 'new-pw-long' }),
      ).toThrow();
    });
  });

  describe('SwitchOrganizationDto', () => {
    it('accepts an organizationId', () => {
      expect(
        SwitchOrganizationDto.parse({ organizationId: 'org_1' }).organizationId,
      ).toBe('org_1');
    });

    it('rejects empty organizationId', () => {
      expect(() =>
        SwitchOrganizationDto.parse({ organizationId: '' }),
      ).toThrow();
    });
  });
```

Add the import at the top of the same file:

```ts
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
  VerifyEmailConfirmDto,
} from '../src/index.js';
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/shared test
```

- [ ] **Step 3: Implement DTOs**

`packages/shared/src/auth/update-profile.dto.ts`:

```ts
import { z } from 'zod';

export const UpdateProfileDto = z.object({
  name: z.string().min(1).max(100),
});

export type UpdateProfileDto = z.infer<typeof UpdateProfileDto>;
```

`packages/shared/src/auth/change-password.dto.ts`:

```ts
import { z } from 'zod';

export const ChangePasswordDto = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

export type ChangePasswordDto = z.infer<typeof ChangePasswordDto>;
```

`packages/shared/src/auth/switch-organization.dto.ts`:

```ts
import { z } from 'zod';

export const SwitchOrganizationDto = z.object({
  organizationId: z.string().min(1),
});

export type SwitchOrganizationDto = z.infer<typeof SwitchOrganizationDto>;
```

- [ ] **Step 4: Update barrel**

Edit `packages/shared/src/auth/index.ts`:

```ts
export * from './register.dto.js';
export * from './login.dto.js';
export * from './magic-link.dto.js';
export * from './verify-email.dto.js';
export * from './forgot-password.dto.js';
export * from './reset-password.dto.js';
export * from './update-profile.dto.js';
export * from './change-password.dto.js';
export * from './switch-organization.dto.js';
```

- [ ] **Step 5: Run — verify PASSES**

```bash
pnpm --filter @repo/shared test
```

Expected: 14 existing + 8 new = 22 tests pass.

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/shared build
git add packages/shared/src/auth packages/shared/tests/auth-dtos.test.ts
git commit -m "feat(shared): add /me DTOs (update-profile, change-password, switch-organization)"
```

---

## Task 4: `MeController` — profile endpoints

**Files:**
- Create: `apps/api/src/auth/controllers/me.controller.ts`
- Modify: `apps/api/src/auth/auth.module.ts` (register the new controller)

This task creates the controller with all 8 handlers in one shot since they all share the same structure (extract principal, call use case, return result). Task 5 adds the integration tests.

- [ ] **Step 1: Create `me.controller.ts`**

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import {
  ChangePassword,
  GetMyProfile,
  ListUserSessions,
  Logout,
  LogoutAllSessions,
  RequestEmailVerification,
  SwitchCurrentOrganization,
  UpdateUserProfile,
  type Principal,
} from '@repo/auth';
import {
  ChangePasswordDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
} from '@repo/shared';

import { CookieService } from '../../common/cookie.service.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { JwtAccessTokenSigner } from '../../infra/tokens/jwt-access-token-signer.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';
import { SessionAuthGuard } from '../guards/session-auth.guard.js';

function requireUserPrincipal(principal: Principal | undefined): Extract<
  Principal,
  { type: 'user' }
> {
  if (!principal || principal.type !== 'user') {
    throw new Error('user principal required');
  }
  return principal;
}

@Controller('me')
@UseGuards(SessionAuthGuard)
export class MeController {
  constructor(
    private readonly getMyProfile: GetMyProfile,
    private readonly updateProfile: UpdateUserProfile,
    private readonly changePassword: ChangePassword,
    private readonly listSessions: ListUserSessions,
    private readonly logoutUseCase: Logout,
    private readonly logoutAll: LogoutAllSessions,
    private readonly switchOrganization: SwitchCurrentOrganization,
    private readonly requestEmailVerification: RequestEmailVerification,
    private readonly accessTokens: JwtAccessTokenSigner,
    private readonly cookies: CookieService,
  ) {}

  @Get()
  @RequireScope('profile:read')
  async me(@CurrentPrincipal() principal: Principal | undefined) {
    const user = requireUserPrincipal(principal);
    const { user: profile, memberships, organizations } =
      await this.getMyProfile.execute({ userId: user.userId });

    return {
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        emailVerifiedAt: profile.emailVerifiedAt,
      },
      currentOrganizationId: user.organizationId,
      memberships: memberships.map((m) => ({
        id: m.id,
        organizationId: m.organizationId,
        role: m.role,
      })),
      organizations: organizations.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        isPersonal: o.isPersonal,
      })),
    };
  }

  @Patch()
  @RequireScope('profile:write')
  @UsePipes(new ZodValidationPipe(UpdateProfileDto))
  async update(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body() body: UpdateProfileDto,
  ) {
    const user = requireUserPrincipal(principal);
    const result = await this.updateProfile.execute({
      userId: user.userId,
      name: body.name,
    });
    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
      },
    };
  }

  @Post('password')
  @HttpCode(200)
  @RequireScope('profile:write')
  @UsePipes(new ZodValidationPipe(ChangePasswordDto))
  async password(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body() body: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.changePassword.execute({
      userId: user.userId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
    // ChangePassword invalidates all sessions — clear cookies too.
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    return { ok: true };
  }

  @Get('sessions')
  @RequireScope('profile:read')
  async sessions(@CurrentPrincipal() principal: Principal | undefined) {
    const user = requireUserPrincipal(principal);
    const { sessions } = await this.listSessions.execute({
      userId: user.userId,
    });
    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        currentOrganizationId: s.currentOrganizationId,
        userAgent: s.userAgent,
        ip: s.ip,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        expiresAt: s.expiresAt,
        current: s.id === user.sessionId,
      })),
    };
  }

  @Delete('sessions/:id')
  @HttpCode(200)
  @RequireScope('profile:write')
  async deleteSession(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.logoutUseCase.execute({ sessionId: id });
    // If the session being deleted IS the current one, clear cookies too.
    if (id === user.sessionId) {
      res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
      res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    }
    return { ok: true };
  }

  @Post('logout-all')
  @HttpCode(200)
  @RequireScope('profile:write')
  async logoutAllSessions(
    @CurrentPrincipal() principal: Principal | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.logoutAll.execute({ userId: user.userId });
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    return { ok: true };
  }

  @Post('switch-organization')
  @HttpCode(200)
  @RequireScope('profile:write')
  @UsePipes(new ZodValidationPipe(SwitchOrganizationDto))
  async switchOrg(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body() body: SwitchOrganizationDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true; currentOrganizationId: string }> {
    const user = requireUserPrincipal(principal);
    await this.switchOrganization.execute({
      sessionId: user.sessionId,
      userId: user.userId,
      organizationId: body.organizationId,
    });
    // Re-sign the access token with the new org claim.
    const accessToken = await this.accessTokens.sign({
      sub: user.userId,
      sid: user.sessionId,
      org: body.organizationId,
    });
    res.cookie(
      'access_token',
      accessToken,
      this.cookies.accessTokenCookieOptions(),
    );
    return { ok: true, currentOrganizationId: body.organizationId };
  }

  @Post('verify-email/request')
  @HttpCode(202)
  @RequireScope('profile:read')
  async verifyEmailRequest(
    @CurrentPrincipal() principal: Principal | undefined,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.requestEmailVerification.execute({ userId: user.userId });
    return { ok: true };
  }
}
```

- [ ] **Step 2: Register the controller in `AuthModule`**

Edit `apps/api/src/auth/auth.module.ts`. Add the import at the top:

```ts
import { MeController } from './controllers/me.controller.js';
```

And add `MeController` to the `controllers` array:

```ts
controllers: [AuthController, MeController],
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/controllers/me.controller.ts apps/api/src/auth/auth.module.ts
git commit -m "feat(api): add MeController with 8 authenticated profile endpoints"
```

---

## Task 5: Integration tests for `/me` endpoints

**Files:**
- Create: `apps/api/tests/auth/controllers/me-controller.test.ts`

This file adds a comprehensive suite that registers + logs in once in `beforeAll`, captures the cookies, then exercises every `/me` endpoint.

- [ ] **Step 1: Failing test**

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import {
  buildApiTestEnv,
  type ApiTestEnv,
} from '../../helpers/build-api-test-env.js';

interface AuthCookies {
  accessToken: string;
  refreshToken: string;
  raw: string[];
}

function extractCookies(setCookie: string[]): AuthCookies {
  const accessToken =
    setCookie.find((c) => c.startsWith('access_token='))?.split(';')[0] ?? '';
  const refreshToken =
    setCookie.find((c) => c.startsWith('refresh_token='))?.split(';')[0] ?? '';
  return { accessToken, refreshToken, raw: setCookie };
}

async function loginMiguel(env: ApiTestEnv): Promise<AuthCookies> {
  await request(env.app.getHttpServer())
    .post('/auth/register')
    .send({
      email: 'miguel@example.com',
      password: 'correct-horse',
      name: 'Miguel',
    })
    .expect(201);

  const response = await request(env.app.getHttpServer())
    .post('/auth/login')
    .send({
      email: 'miguel@example.com',
      password: 'correct-horse',
    })
    .expect(200);

  return extractCookies(response.headers['set-cookie'] as string[]);
}

describe('MeController', () => {
  let env: ApiTestEnv;
  let cookies: AuthCookies;

  beforeAll(async () => {
    env = await buildApiTestEnv();
    cookies = await loginMiguel(env);
  });

  afterAll(async () => {
    await env.teardown();
  });

  describe('GET /me', () => {
    it('returns the authenticated user + memberships + organizations', async () => {
      const response = await request(env.app.getHttpServer())
        .get('/me')
        .set('Cookie', [cookies.accessToken]);

      expect(response.status).toBe(200);
      expect(response.body.user.email).toBe('miguel@example.com');
      expect(response.body.user.name).toBe('Miguel');
      expect(Array.isArray(response.body.memberships)).toBe(true);
      expect(response.body.memberships.length).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(response.body.organizations)).toBe(true);
      expect(response.body.currentOrganizationId).toBeTruthy();
    });

    it('rejects without a cookie (401)', async () => {
      const response = await request(env.app.getHttpServer()).get('/me');
      expect(response.status).toBe(401);
    });

    it('rejects with a tampered access token (401)', async () => {
      const response = await request(env.app.getHttpServer())
        .get('/me')
        .set('Cookie', ['access_token=not-a-jwt']);
      expect(response.status).toBe(401);
    });
  });

  describe('PATCH /me', () => {
    it('updates the user name', async () => {
      const response = await request(env.app.getHttpServer())
        .patch('/me')
        .set('Cookie', [cookies.accessToken])
        .send({ name: 'Miguel A.' });
      expect(response.status).toBe(200);
      expect(response.body.user.name).toBe('Miguel A.');
    });

    it('rejects empty name with 400 validation_failed', async () => {
      const response = await request(env.app.getHttpServer())
        .patch('/me')
        .set('Cookie', [cookies.accessToken])
        .send({ name: '' });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('validation_failed');
    });
  });

  describe('GET /me/sessions', () => {
    it('lists the current session with current=true', async () => {
      const response = await request(env.app.getHttpServer())
        .get('/me/sessions')
        .set('Cookie', [cookies.accessToken]);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.sessions)).toBe(true);
      expect(response.body.sessions.length).toBeGreaterThanOrEqual(1);
      expect(response.body.sessions.some((s: { current: boolean }) => s.current)).toBe(true);
    });
  });

  describe('POST /me/verify-email/request', () => {
    it('returns 202 accepted', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/me/verify-email/request')
        .set('Cookie', [cookies.accessToken])
        .send({});
      expect(response.status).toBe(202);
      expect(response.body).toEqual({ ok: true });
    });
  });

  describe('POST /me/logout-all', () => {
    it('clears cookies and future requests fail with 401', async () => {
      // Use a fresh user for this test so we do not invalidate the
      // shared session used by other tests (even though this runs last,
      // we want to be explicit).
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'all-out@example.com',
          password: 'correct-horse',
          name: 'AllOut',
        })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'all-out@example.com',
          password: 'correct-horse',
        })
        .expect(200);

      const cookies2 = extractCookies(login.headers['set-cookie'] as string[]);

      const logoutResponse = await request(env.app.getHttpServer())
        .post('/me/logout-all')
        .set('Cookie', [cookies2.accessToken])
        .send({});
      expect(logoutResponse.status).toBe(200);

      // Subsequent request with the same cookie should be 401 because the
      // session row was deleted from DB.
      const meAgain = await request(env.app.getHttpServer())
        .get('/me')
        .set('Cookie', [cookies2.accessToken]);
      expect(meAgain.status).toBe(401);
    });
  });

  describe('POST /me/password', () => {
    it('rejects with invalid_credentials when current password is wrong', async () => {
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'pwtest@example.com',
          password: 'original-pw',
          name: 'PW',
        })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'pwtest@example.com',
          password: 'original-pw',
        })
        .expect(200);

      const pwCookies = extractCookies(login.headers['set-cookie'] as string[]);

      const response = await request(env.app.getHttpServer())
        .post('/me/password')
        .set('Cookie', [pwCookies.accessToken])
        .send({ currentPassword: 'wrong', newPassword: 'brand-new-pw' });
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('invalid_credentials');
    });

    it('changes password successfully', async () => {
      await request(env.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'pw2@example.com',
          password: 'original-pw',
          name: 'PW2',
        })
        .expect(201);

      const login = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'pw2@example.com',
          password: 'original-pw',
        })
        .expect(200);

      const pw2Cookies = extractCookies(login.headers['set-cookie'] as string[]);

      const response = await request(env.app.getHttpServer())
        .post('/me/password')
        .set('Cookie', [pw2Cookies.accessToken])
        .send({
          currentPassword: 'original-pw',
          newPassword: 'brand-new-pw-long',
        });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ok: true });

      // Verify the new password works.
      const reLogin = await request(env.app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'pw2@example.com',
          password: 'brand-new-pw-long',
        });
      expect(reLogin.status).toBe(200);
    });
  });
});
```

- [ ] **Step 2: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

Expected: the new MeController tests pass (roughly 10 new tests) plus all 123 existing tests = ~133 total.

If any test fails because `SessionAuthGuard` cannot find memberships (because the test user's session's `currentOrganizationId` points to a personal org that no longer exists in some edge case), re-read the `SessionAuthGuard` code — it validates that `memberships.findByUserAndOrg(userId, currentOrgId)` returns a membership. In the happy path this always works because `RegisterUser` creates a personal org + owner membership.

- [ ] **Step 3: Commit**

```bash
git add apps/api/tests/auth/controllers/me-controller.test.ts
git commit -m "test(api): add integration tests for MeController endpoints"
```

---

## Task 6: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 9/9 successful.

- [ ] **Step 2: Api + auth + shared test runs**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/auth test
pnpm --filter @repo/shared test
```

Expected:
- `@repo/api`: 123 + ~10 = ~133 tests
- `@repo/auth`: 138 + 3 = 141 tests
- `@repo/shared`: 14 + 8 = 22 tests

- [ ] **Step 3: Regression checks**

```bash
pnpm --filter @repo/db-prisma test   # 46
pnpm --filter @repo/db-mongoose test  # 46
pnpm --filter @repo/emails test       # 5
pnpm --filter @repo/core test         # 7
```

All green.

- [ ] **Step 4: Plan complete**

`apps/api` now exposes 8 authenticated `/me` endpoints, every one protected by `SessionAuthGuard` + `ScopeGuard`. The new `GetMyProfile` use case returns user + memberships + organizations from a single call. Plan 5d-2b will add the `/organizations` endpoints (create, get, update, list members, manage members, manage api keys, invitations).
