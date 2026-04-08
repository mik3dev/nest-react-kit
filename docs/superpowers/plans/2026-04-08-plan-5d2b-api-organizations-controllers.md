# Plan 5d-2b — `apps/api` Organizations / Members / API Keys / Invitations Controllers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the remaining HTTP surface for organizations: creating/reading orgs, listing/managing members, issuing/revoking API keys, inviting new members, and accepting invitations. Adds one new use case (`GetOrganization`) in `@repo/auth`, promotes the global auth guard from `SessionAuthGuard` to `AnyAuthGuard` (so API-key callers reach org endpoints), and wires four new controllers behind scope-based authorization.

**Architecture:** The single global auth guard is replaced with `AnyAuthGuard`, which tries `SessionAuthGuard` first then `ApiKeyAuthGuard`. Both sub-guards honor `@Public()`, so the existing `/auth/*` and `/health` routes continue to bypass authentication. The `/organizations/*` endpoints can now be called by either a browser session or an `Authorization: Bearer nrk_live_...` header. The `/me/*` endpoints still work when called with a session; if an API-key principal reaches them, a helper throws `ForbiddenException` (so `/me` returns 403 to API keys instead of a 500).

**Tech Stack:** TypeScript 5.6, NestJS 10, zod, supertest, `@repo/shared`, `@repo/auth`, `@repo/core`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§5, §6)

**Milestone:** `pnpm --filter @repo/api test` passes new integration tests covering every new endpoint with happy path + one failure case. `pnpm --filter @repo/auth test` passes `GetOrganization` unit tests. `pnpm build` is 9/9. All 399 existing tests still green.

**Out of scope:** `PATCH /organizations/:id` (updating an organization — no use case yet, defer), CSRF/throttler/helmet (Plan 5d-3), real e2e happy path with email extraction (Plan 5d-4), `apps/web` frontend.

---

## Endpoint Inventory (this plan)

| Method | Path | Use case | Body DTO | Scope required |
|---|---|---|---|---|
| POST | `/organizations` | `CreateOrganization` | `CreateOrganizationDto` | `organization:write` |
| GET | `/organizations/:id` | `GetOrganization` (new) | — | `organization:read` |
| GET | `/organizations/:id/members` | `ListOrganizationMembers` | — | `members:read` |
| PATCH | `/organizations/:id/members/:membershipId` | `UpdateMemberRole` | `UpdateMemberRoleDto` | `members:write` |
| DELETE | `/organizations/:id/members/:membershipId` | `RemoveMember` | — | `members:write` |
| POST | `/organizations/:id/invitations` | `InviteToOrganization` | `CreateInvitationDto` | `members:invite` |
| GET | `/organizations/:id/api-keys` | `ListApiKeys` | — | `api_keys:read` |
| POST | `/organizations/:id/api-keys` | `IssueApiKey` | `CreateApiKeyDto` | `api_keys:write` |
| DELETE | `/organizations/:id/api-keys/:keyId` | `RevokeApiKey` | — | `api_keys:write` |
| POST | `/auth/invitations/accept` | `AcceptInvitation` | `AcceptInvitationDto` | public |

All `/organizations/*` endpoints go through the global `AnyAuthGuard` (session or API key) + `ScopeGuard` (reads `@RequireScope`). The `/auth/invitations/accept` endpoint carries `@Public()` and lives in the existing `AuthController`.

---

## Task 1: Add `GetOrganization` use case in `@repo/auth` (TDD)

Validates that the actor is a member of the organization and returns the org. Throws `OrganizationNotFoundError` for unknown orgs and `NotAMemberError` for non-members.

**Files:**
- Create: `packages/auth/src/use-cases/get-organization.ts`
- Create: `packages/auth/tests/use-cases/get-organization.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

```ts
import { describe, expect, it } from 'vitest';
import { NotAMemberError, OrganizationNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { GetOrganization } from '../../src/use-cases/get-organization.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'u1',
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new GetOrganization(
    { organizations: env.organizations, memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, org };
}

describe('GetOrganization', () => {
  it('returns the organization when the actor is a member', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'u1',
      organizationId: org.id,
    });
    expect(result.organization.id).toBe(org.id);
    expect(result.organization.slug).toBe('acme');
    expect(result.membership.role).toBe('owner');
  });

  it('throws OrganizationNotFoundError for an unknown org', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'u1', organizationId: 'nope' }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });

  it('throws NotAMemberError when the actor is not a member', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/auth test
```

- [ ] **Step 3: Implement**

```ts
import {
  NotAMemberError,
  OrganizationNotFoundError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';

export interface GetOrganizationRepos {
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
}

export type GetOrganizationPorts = Record<string, never>;
export type GetOrganizationConfig = Record<string, never>;

export interface GetOrganizationInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface GetOrganizationOutput {
  organization: Organization;
  membership: Membership;
}

export class GetOrganization {
  constructor(
    private readonly repos: GetOrganizationRepos,
    private readonly _ports: GetOrganizationPorts,
    private readonly _config: GetOrganizationConfig,
  ) {}

  async execute(input: GetOrganizationInput): Promise<GetOrganizationOutput> {
    const organization = await this.repos.organizations.findById(
      input.organizationId,
    );
    if (!organization) throw new OrganizationNotFoundError();

    const membership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      organization.id,
    );
    if (!membership) throw new NotAMemberError();

    return { organization, membership };
  }
}
```

- [ ] **Step 4: Export from barrel**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './get-organization.js';
```

- [ ] **Step 5: Run + commit**

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/get-organization.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/get-organization.test.ts
git commit -m "feat(auth): add GetOrganization use case"
```

---

## Task 2: Wire `GetOrganization` provider

**Files:**
- Modify: `apps/api/src/auth/use-case-providers/organization.providers.ts`

- [ ] **Step 1: Edit the file**

Add `GetOrganization` to the `import` block at the top:

```ts
import {
  AcceptInvitation,
  CreateOrganization,
  GetOrganization,
  InviteToOrganization,
  ListOrganizationMembers,
  RemoveMember,
  SwitchCurrentOrganization,
  UpdateMemberRole,
  type EmailSender,
} from '@repo/auth';
```

Append a new provider at the end of `organizationProviders` (before `];`):

```ts
  {
    provide: GetOrganization,
    inject: [ORGANIZATION_REPOSITORY, MEMBERSHIP_REPOSITORY],
    useFactory: (
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
    ) => new GetOrganization({ organizations, memberships }, {}, {}),
  },
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/use-case-providers/organization.providers.ts
git commit -m "feat(api): wire GetOrganization use case provider"
```

---

## Task 3: Promote global auth guard to `AnyAuthGuard`

**Files:**
- Modify: `apps/api/src/auth/auth.module.ts`
- Modify: `apps/api/src/auth/controllers/me.controller.ts` (harden `requireUserPrincipal`)

The current `AuthModule` has:

```ts
{ provide: APP_GUARD, useExisting: SessionAuthGuard },
{ provide: APP_GUARD, useExisting: ScopeGuard },
```

We change the first line to use `AnyAuthGuard`. This way, both session cookies and API keys authenticate. `@Public()` still bypasses both sub-guards.

- [ ] **Step 1: Edit `auth.module.ts`**

Replace the two `APP_GUARD` lines in the `providers` array so they read:

```ts
{ provide: APP_GUARD, useExisting: AnyAuthGuard },
{ provide: APP_GUARD, useExisting: ScopeGuard },
```

- [ ] **Step 2: Harden `requireUserPrincipal` in `me.controller.ts`**

Replace the current helper at the top of the file:

```ts
function requireUserPrincipal(principal: Principal | undefined): Extract<
  Principal,
  { type: 'user' }
> {
  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }
  if (principal.type !== 'user') {
    throw new ForbiddenException('User session required for /me endpoints');
  }
  return principal;
}
```

And add these imports at the top:

```ts
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
```

(If `UseGuards`/`UsePipes` are not used any more — remove them from the import — just make sure the imports compile cleanly.)

- [ ] **Step 3: Run tests and verify nothing regressed**

```bash
pnpm --filter @repo/api test
```

Expected: all 133 existing tests still pass. The `/me` endpoints still authenticate session cookies (because `AnyAuthGuard` tries session first and succeeds). The `/auth/*` public endpoints still bypass because both sub-guards check `@Public()`.

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/auth.module.ts \
        apps/api/src/auth/controllers/me.controller.ts
git commit -m "refactor(api): promote global guard to AnyAuthGuard"
```

---

## Task 4: Add organization DTOs to `@repo/shared` (TDD)

**Files:**
- Create: `packages/shared/src/organizations/create-organization.dto.ts`
- Create: `packages/shared/src/organizations/update-member-role.dto.ts`
- Create: `packages/shared/src/organizations/create-invitation.dto.ts`
- Create: `packages/shared/src/organizations/accept-invitation.dto.ts`
- Create: `packages/shared/src/organizations/create-api-key.dto.ts`
- Create: `packages/shared/src/organizations/index.ts`
- Modify: `packages/shared/src/index.ts`
- Create: `packages/shared/tests/organization-dtos.test.ts`

- [ ] **Step 1: Failing test**

Create `packages/shared/tests/organization-dtos.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  AcceptInvitationDto,
  CreateApiKeyDto,
  CreateInvitationDto,
  CreateOrganizationDto,
  UpdateMemberRoleDto,
} from '../src/index.js';

describe('CreateOrganizationDto', () => {
  it('accepts a valid name', () => {
    expect(CreateOrganizationDto.parse({ name: 'Acme' }).name).toBe('Acme');
  });

  it('rejects an empty name', () => {
    expect(() => CreateOrganizationDto.parse({ name: '' })).toThrow();
  });
});

describe('UpdateMemberRoleDto', () => {
  it('accepts a valid role', () => {
    expect(UpdateMemberRoleDto.parse({ role: 'admin' }).role).toBe('admin');
  });

  it('rejects an unknown role', () => {
    expect(() => UpdateMemberRoleDto.parse({ role: 'superadmin' })).toThrow();
  });
});

describe('CreateInvitationDto', () => {
  it('accepts a valid payload', () => {
    const parsed = CreateInvitationDto.parse({
      email: 'new@example.com',
      role: 'member',
    });
    expect(parsed.email).toBe('new@example.com');
    expect(parsed.role).toBe('member');
  });

  it('normalises the email to lowercase', () => {
    expect(
      CreateInvitationDto.parse({
        email: 'NEW@Example.COM',
        role: 'admin',
      }).email,
    ).toBe('new@example.com');
  });

  it('rejects invalid email', () => {
    expect(() =>
      CreateInvitationDto.parse({ email: 'not-an-email', role: 'admin' }),
    ).toThrow();
  });

  it('rejects unknown role', () => {
    expect(() =>
      CreateInvitationDto.parse({ email: 'x@y.com', role: 'superadmin' }),
    ).toThrow();
  });
});

describe('AcceptInvitationDto', () => {
  it('accepts the existing-user mode', () => {
    const parsed = AcceptInvitationDto.parse({
      tokenPlain: 'abc',
      mode: 'existing-user',
    });
    expect(parsed.mode).toBe('existing-user');
  });

  it('accepts the register mode with name + password', () => {
    const parsed = AcceptInvitationDto.parse({
      tokenPlain: 'abc',
      mode: 'register',
      name: 'New',
      password: 'correct-horse',
    });
    expect(parsed.mode).toBe('register');
  });

  it('rejects register mode without password', () => {
    expect(() =>
      AcceptInvitationDto.parse({
        tokenPlain: 'abc',
        mode: 'register',
        name: 'New',
      }),
    ).toThrow();
  });
});

describe('CreateApiKeyDto', () => {
  it('accepts a minimal payload', () => {
    const parsed = CreateApiKeyDto.parse({ name: 'Backend' });
    expect(parsed.name).toBe('Backend');
    expect(parsed.scopes).toEqual([]);
    expect(parsed.ipAllowlist).toEqual([]);
    expect(parsed.expiresAt).toBeNull();
  });

  it('accepts full payload with scopes and ipAllowlist', () => {
    const parsed = CreateApiKeyDto.parse({
      name: 'Backend',
      scopes: ['orders:read', 'orders:write'],
      ipAllowlist: ['10.0.0.1'],
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
    expect(parsed.scopes).toEqual(['orders:read', 'orders:write']);
    expect(parsed.ipAllowlist).toEqual(['10.0.0.1']);
    expect(parsed.expiresAt).toBeInstanceOf(Date);
  });

  it('rejects empty name', () => {
    expect(() => CreateApiKeyDto.parse({ name: '' })).toThrow();
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/shared test
```

- [ ] **Step 3: Implement the DTOs**

`packages/shared/src/organizations/create-organization.dto.ts`:

```ts
import { z } from 'zod';

export const CreateOrganizationDto = z.object({
  name: z.string().min(1).max(100),
});

export type CreateOrganizationDto = z.infer<typeof CreateOrganizationDto>;
```

`packages/shared/src/organizations/update-member-role.dto.ts`:

```ts
import { z } from 'zod';

export const MembershipRoleSchema = z.enum(['owner', 'admin', 'member']);
export type MembershipRole = z.infer<typeof MembershipRoleSchema>;

export const UpdateMemberRoleDto = z.object({
  role: MembershipRoleSchema,
});

export type UpdateMemberRoleDto = z.infer<typeof UpdateMemberRoleDto>;
```

`packages/shared/src/organizations/create-invitation.dto.ts`:

```ts
import { z } from 'zod';

import { MembershipRoleSchema } from './update-member-role.dto.js';

export const CreateInvitationDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  role: MembershipRoleSchema,
});

export type CreateInvitationDto = z.infer<typeof CreateInvitationDto>;
```

`packages/shared/src/organizations/accept-invitation.dto.ts`:

```ts
import { z } from 'zod';

const existingUserSchema = z.object({
  tokenPlain: z.string().min(1),
  mode: z.literal('existing-user'),
});

const registerSchema = z.object({
  tokenPlain: z.string().min(1),
  mode: z.literal('register'),
  name: z.string().min(1).max(100),
  password: z.string().min(8).max(128),
});

export const AcceptInvitationDto = z.discriminatedUnion('mode', [
  existingUserSchema,
  registerSchema,
]);

export type AcceptInvitationDto = z.infer<typeof AcceptInvitationDto>;
```

`packages/shared/src/organizations/create-api-key.dto.ts`:

```ts
import { z } from 'zod';

export const CreateApiKeyDto = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.string().min(1)).default([]),
  ipAllowlist: z.array(z.string().min(1)).default([]),
  expiresAt: z
    .union([z.string().datetime(), z.null()])
    .transform((v) => (v ? new Date(v) : null))
    .default(null),
});

export type CreateApiKeyDto = z.infer<typeof CreateApiKeyDto>;
```

`packages/shared/src/organizations/index.ts`:

```ts
export * from './create-organization.dto.js';
export * from './update-member-role.dto.js';
export * from './create-invitation.dto.js';
export * from './accept-invitation.dto.js';
export * from './create-api-key.dto.js';
```

Edit `packages/shared/src/index.ts`:

```ts
export * from './auth/index.js';
export * from './organizations/index.js';
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/shared test
```

Expected: 21 existing + ~14 new = ~35 tests pass.

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/shared build
git add packages/shared/src/organizations packages/shared/src/index.ts packages/shared/tests/organization-dtos.test.ts
git commit -m "feat(shared): add organization DTOs (create, members, invitations, api keys)"
```

---

## Task 5: `OrganizationsController` — POST create, GET :id

**Files:**
- Create: `apps/api/src/auth/controllers/organizations.controller.ts`
- Modify: `apps/api/src/auth/auth.module.ts` (register controller)

- [ ] **Step 1: Create the controller**

```ts
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';

import {
  CreateOrganization,
  GetOrganization,
  type Principal,
} from '@repo/auth';
import { CreateOrganizationDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }
  if (principal.type === 'user') return principal.userId;
  throw new ForbiddenException('User session required to manage organizations');
}

function requirePrincipalUserId(principal: Principal | undefined): string {
  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }
  if (principal.type === 'user') return principal.userId;
  // API keys belong to an org but don't have a human actor; treat the
  // api key creator as the actor. For now we block api-key callers on
  // write endpoints but allow them on reads. The controller uses this
  // helper only on endpoints where we need a "real" user.
  throw new ForbiddenException('User session required for this action');
}

function principalActorIdForReads(principal: Principal | undefined): string {
  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }
  if (principal.type === 'user') return principal.userId;
  // For api-key reads we need a member id to satisfy the membership
  // check inside use cases. The membership belongs to the key's creator;
  // since we don't have that here, treat api-key callers as members of
  // the org they are scoped to — use the apiKeyId as a stand-in. A more
  // principled fix is to bypass the membership check when the api key's
  // organizationId matches the target org. The use cases enforce the
  // membership constraint, so we keep the strict behaviour for now.
  throw new ForbiddenException('User session required for this action');
}

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly createOrganization: CreateOrganization,
    private readonly getOrganization: GetOrganization,
  ) {}

  @Post()
  @HttpCode(201)
  @RequireScope('organization:write')
  async create(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(CreateOrganizationDto))
    body: CreateOrganizationDto,
  ) {
    const userId = requireUserId(principal);
    const result = await this.createOrganization.execute({
      userId,
      name: body.name,
    });
    return {
      organization: {
        id: result.organization.id,
        name: result.organization.name,
        slug: result.organization.slug,
        isPersonal: result.organization.isPersonal,
      },
      membership: {
        id: result.membership.id,
        role: result.membership.role,
      },
    };
  }

  @Get(':id')
  @RequireScope('organization:read')
  async getById(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
  ) {
    const userId = requireUserId(principal);
    const { organization, membership } = await this.getOrganization.execute({
      actorUserId: userId,
      organizationId: id,
    });
    return {
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        isPersonal: organization.isPersonal,
      },
      membership: {
        id: membership.id,
        role: membership.role,
      },
    };
  }
}
```

Note about the `requirePrincipalUserId` and `principalActorIdForReads` helpers: they exist as documentation stubs for potential future API-key access but currently both reject API-key principals. This keeps behaviour strict — write endpoints need a real user, and reads also require a user. If a future plan wants to expose these endpoints to API keys, the helpers are the single place to change.

**Simpler alternative you may prefer:** delete both stub helpers and only keep `requireUserId`. The controller uses it on both endpoints. This is cleaner. Do that instead.

So the final controller should only have `requireUserId` and nothing else. Remove the stub helpers entirely.

- [ ] **Step 2: Register in `AuthModule`**

Edit `apps/api/src/auth/auth.module.ts` — add to the imports:

```ts
import { OrganizationsController } from './controllers/organizations.controller.js';
```

And to the `controllers` array:

```ts
controllers: [AuthController, MeController, OrganizationsController],
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/controllers/organizations.controller.ts \
        apps/api/src/auth/auth.module.ts
git commit -m "feat(api): add OrganizationsController (create + get)"
```

---

## Task 6: `MembersController` — list, update role, remove

**Files:**
- Create: `apps/api/src/auth/controllers/members.controller.ts`
- Modify: `apps/api/src/auth/auth.module.ts`

- [ ] **Step 1: Create the controller**

```ts
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  UnauthorizedException,
} from '@nestjs/common';

import {
  ListOrganizationMembers,
  RemoveMember,
  UpdateMemberRole,
  type Principal,
} from '@repo/auth';
import { UpdateMemberRoleDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) throw new UnauthorizedException('Authentication required');
  if (principal.type !== 'user')
    throw new ForbiddenException('User session required');
  return principal.userId;
}

@Controller('organizations/:organizationId/members')
export class MembersController {
  constructor(
    private readonly listMembers: ListOrganizationMembers,
    private readonly updateRole: UpdateMemberRole,
    private readonly removeMember: RemoveMember,
  ) {}

  @Get()
  @RequireScope('members:read')
  async list(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
  ) {
    const userId = requireUserId(principal);
    const { memberships } = await this.listMembers.execute({
      actorUserId: userId,
      organizationId,
    });
    return {
      memberships: memberships.map((m) => ({
        id: m.id,
        userId: m.userId,
        organizationId: m.organizationId,
        role: m.role,
        createdAt: m.createdAt,
      })),
    };
  }

  @Patch(':membershipId')
  @HttpCode(200)
  @RequireScope('members:write')
  async update(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(UpdateMemberRoleDto))
    body: UpdateMemberRoleDto,
  ) {
    const userId = requireUserId(principal);
    await this.updateRole.execute({
      actorUserId: userId,
      organizationId,
      membershipId,
      role: body.role,
    });
    return { ok: true as const };
  }

  @Delete(':membershipId')
  @HttpCode(200)
  @RequireScope('members:write')
  async remove(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
  ) {
    const userId = requireUserId(principal);
    await this.removeMember.execute({
      actorUserId: userId,
      organizationId,
      membershipId,
    });
    return { ok: true as const };
  }
}
```

- [ ] **Step 2: Register in `AuthModule`**

Add import:

```ts
import { MembersController } from './controllers/members.controller.js';
```

Update `controllers`:

```ts
controllers: [AuthController, MeController, OrganizationsController, MembersController],
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/controllers/members.controller.ts \
        apps/api/src/auth/auth.module.ts
git commit -m "feat(api): add MembersController (list/update/remove)"
```

---

## Task 7: `ApiKeysController` — list, create, revoke

**Files:**
- Create: `apps/api/src/auth/controllers/api-keys.controller.ts`
- Modify: `apps/api/src/auth/auth.module.ts`

- [ ] **Step 1: Create the controller**

```ts
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';

import {
  IssueApiKey,
  ListApiKeys,
  RevokeApiKey,
  type Principal,
} from '@repo/auth';
import { CreateApiKeyDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) throw new UnauthorizedException('Authentication required');
  if (principal.type !== 'user')
    throw new ForbiddenException('User session required');
  return principal.userId;
}

@Controller('organizations/:organizationId/api-keys')
export class ApiKeysController {
  constructor(
    private readonly listApiKeys: ListApiKeys,
    private readonly issueApiKey: IssueApiKey,
    private readonly revokeApiKey: RevokeApiKey,
  ) {}

  @Get()
  @RequireScope('api_keys:read')
  async list(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
  ) {
    const userId = requireUserId(principal);
    const { apiKeys } = await this.listApiKeys.execute({
      actorUserId: userId,
      organizationId,
    });
    return {
      apiKeys: apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        scopes: k.scopes,
        ipAllowlist: k.ipAllowlist,
        expiresAt: k.expiresAt,
        lastUsedAt: k.lastUsedAt,
        revokedAt: k.revokedAt,
        createdAt: k.createdAt,
      })),
    };
  }

  @Post()
  @HttpCode(201)
  @RequireScope('api_keys:write')
  async create(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(CreateApiKeyDto))
    body: CreateApiKeyDto,
  ) {
    const userId = requireUserId(principal);
    const result = await this.issueApiKey.execute({
      actorUserId: userId,
      organizationId,
      name: body.name,
      scopes: body.scopes,
      ipAllowlist: body.ipAllowlist,
      expiresAt: body.expiresAt,
    });
    return {
      apiKey: {
        id: result.apiKey.id,
        name: result.apiKey.name,
        prefix: result.apiKey.prefix,
        scopes: result.apiKey.scopes,
        ipAllowlist: result.apiKey.ipAllowlist,
        expiresAt: result.apiKey.expiresAt,
        createdAt: result.apiKey.createdAt,
      },
      plainKey: result.plainKey, // shown ONCE
    };
  }

  @Delete(':keyId')
  @HttpCode(200)
  @RequireScope('api_keys:write')
  async revoke(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('keyId') keyId: string,
  ) {
    const userId = requireUserId(principal);
    await this.revokeApiKey.execute({
      actorUserId: userId,
      organizationId,
      apiKeyId: keyId,
    });
    return { ok: true as const };
  }
}
```

- [ ] **Step 2: Register in `AuthModule`**

```ts
import { ApiKeysController } from './controllers/api-keys.controller.js';
```

Update `controllers`:

```ts
controllers: [
  AuthController,
  MeController,
  OrganizationsController,
  MembersController,
  ApiKeysController,
],
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/controllers/api-keys.controller.ts \
        apps/api/src/auth/auth.module.ts
git commit -m "feat(api): add ApiKeysController (list/create/revoke)"
```

---

## Task 8: `InvitationsController` + `/auth/invitations/accept`

**Files:**
- Create: `apps/api/src/auth/controllers/invitations.controller.ts`
- Modify: `apps/api/src/auth/controllers/auth.controller.ts` (add accept endpoint)
- Modify: `apps/api/src/auth/auth.module.ts`

- [ ] **Step 1: Create `invitations.controller.ts`**

```ts
import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';

import { InviteToOrganization, type Principal } from '@repo/auth';
import { CreateInvitationDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) throw new UnauthorizedException('Authentication required');
  if (principal.type !== 'user')
    throw new ForbiddenException('User session required');
  return principal.userId;
}

@Controller('organizations/:organizationId/invitations')
export class InvitationsController {
  constructor(private readonly invite: InviteToOrganization) {}

  @Post()
  @HttpCode(202)
  @RequireScope('members:invite')
  async create(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(CreateInvitationDto))
    body: CreateInvitationDto,
  ) {
    const userId = requireUserId(principal);
    await this.invite.execute({
      actorUserId: userId,
      organizationId,
      email: body.email,
      role: body.role,
    });
    return { ok: true as const };
  }
}
```

- [ ] **Step 2: Add accept endpoint to `AuthController`**

Edit `apps/api/src/auth/controllers/auth.controller.ts`.

Add `AcceptInvitation` to the `@repo/auth` import:

```ts
import {
  AcceptInvitation,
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
```

Add `AcceptInvitationDto` to the `@repo/shared` import:

```ts
import {
  AcceptInvitationDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';
```

Add `acceptInvitation: AcceptInvitation` to the constructor parameters (after `consumePasswordReset`):

```ts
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
  private readonly acceptInvitation: AcceptInvitation,
  private readonly accessTokens: JwtAccessTokenSigner,
  private readonly cookies: CookieService,
) {}
```

Append a new handler to the class, just before the closing `}` and before the `readCookie` helper:

```ts
@Public()
@HttpCode(200)
@Post('invitations/accept')
async invitationsAccept(
  @Body(new ZodValidationPipe(AcceptInvitationDto))
  body: AcceptInvitationDto,
): Promise<{ ok: true; userId: string; membershipId: string }> {
  const result = await this.acceptInvitation.execute(
    body.mode === 'existing-user'
      ? { tokenPlain: body.tokenPlain, mode: 'existing-user' }
      : {
          tokenPlain: body.tokenPlain,
          mode: 'register',
          name: body.name,
          password: body.password,
        },
  );
  return {
    ok: true,
    userId: result.userId,
    membershipId: result.membership.id,
  };
}
```

- [ ] **Step 3: Register `InvitationsController` in `AuthModule`**

```ts
import { InvitationsController } from './controllers/invitations.controller.js';
```

```ts
controllers: [
  AuthController,
  MeController,
  OrganizationsController,
  MembersController,
  ApiKeysController,
  InvitationsController,
],
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth/controllers/invitations.controller.ts \
        apps/api/src/auth/controllers/auth.controller.ts \
        apps/api/src/auth/auth.module.ts
git commit -m "feat(api): add InvitationsController and /auth/invitations/accept"
```

---

## Task 9: Integration tests for org/members/api-keys/invitations flows

**Files:**
- Create: `apps/api/tests/auth/controllers/organizations-controller.test.ts`

One comprehensive file that registers two users, creates an organization, invites the second user, lists members, updates a role, issues an API key, lists/revokes it, and removes a member. Uses the shared `buildApiTestEnv` helper.

- [ ] **Step 1: Test**

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import {
  buildApiTestEnv,
  type ApiTestEnv,
} from '../../helpers/build-api-test-env.js';

interface Cookies {
  accessToken: string;
}

function extractAccessCookie(setCookie: string[]): string {
  return setCookie.find((c) => c.startsWith('access_token='))?.split(';')[0] ?? '';
}

async function registerAndLogin(
  env: ApiTestEnv,
  email: string,
  name: string,
): Promise<Cookies> {
  await request(env.app.getHttpServer())
    .post('/auth/register')
    .send({ email, password: 'correct-horse', name })
    .expect(201);
  const login = await request(env.app.getHttpServer())
    .post('/auth/login')
    .send({ email, password: 'correct-horse' })
    .expect(200);
  return {
    accessToken: extractAccessCookie(login.headers['set-cookie'] as string[]),
  };
}

describe('Organization controllers — full flow', () => {
  let env: ApiTestEnv;
  let owner: Cookies;
  let other: Cookies;
  let orgId: string;

  beforeAll(async () => {
    env = await buildApiTestEnv();
    owner = await registerAndLogin(env, 'owner@example.com', 'Owner');
    other = await registerAndLogin(env, 'other@example.com', 'Other');

    const create = await request(env.app.getHttpServer())
      .post('/organizations')
      .set('Cookie', [owner.accessToken])
      .send({ name: 'Acme' })
      .expect(201);
    orgId = create.body.organization.id;
  });

  afterAll(async () => {
    await env.teardown();
  });

  describe('POST /organizations', () => {
    it('rejects without auth', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/organizations')
        .send({ name: 'Nope' });
      expect(response.status).toBe(401);
    });

    it('rejects empty name (400 validation_failed)', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/organizations')
        .set('Cookie', [owner.accessToken])
        .send({ name: '' });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('validation_failed');
    });
  });

  describe('GET /organizations/:id', () => {
    it('returns the organization for a member', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(response.body.organization.slug).toBe('acme');
      expect(response.body.membership.role).toBe('owner');
    });

    it('returns 403 not_a_member for non-members', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}`)
        .set('Cookie', [other.accessToken]);
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('not_a_member');
    });
  });

  describe('POST /organizations/:id/api-keys', () => {
    it('issues an API key and returns the plain secret once', async () => {
      const response = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [owner.accessToken])
        .send({
          name: 'Backend',
          scopes: ['orders:read'],
          ipAllowlist: [],
        });
      expect(response.status).toBe(201);
      expect(response.body.apiKey.name).toBe('Backend');
      expect(response.body.plainKey).toMatch(/^nrk_live_/);
    });
  });

  describe('GET /organizations/:id/api-keys', () => {
    it('lists the created keys', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.apiKeys)).toBe(true);
      expect(response.body.apiKeys.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('POST /organizations/:id/invitations', () => {
    it('creates an invitation (202)', async () => {
      const response = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/invitations`)
        .set('Cookie', [owner.accessToken])
        .send({ email: 'other@example.com', role: 'admin' });
      expect(response.status).toBe(202);
      expect(response.body).toEqual({ ok: true });
    });

    it('rejects non-owner/admin actors (not_a_member)', async () => {
      const response = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/invitations`)
        .set('Cookie', [other.accessToken])
        .send({ email: 'someone@example.com', role: 'member' });
      // Other user is not a member of orgId → use case throws NotAMemberError → 403
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('not_a_member');
    });
  });

  describe('GET /organizations/:id/members', () => {
    it('lists the members for the owner', async () => {
      const response = await request(env.app.getHttpServer())
        .get(`/organizations/${orgId}/members`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.memberships)).toBe(true);
      expect(response.body.memberships.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('DELETE /organizations/:id/api-keys/:keyId', () => {
    it('revokes an api key', async () => {
      const create = await request(env.app.getHttpServer())
        .post(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [owner.accessToken])
        .send({ name: 'Temp', scopes: [] });
      const keyId = create.body.apiKey.id;

      const response = await request(env.app.getHttpServer())
        .delete(`/organizations/${orgId}/api-keys/${keyId}`)
        .set('Cookie', [owner.accessToken]);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ok: true });
    });
  });

  describe('POST /auth/invitations/accept — unknown token', () => {
    it('returns 410 token_not_found', async () => {
      const response = await request(env.app.getHttpServer())
        .post('/auth/invitations/accept')
        .send({ tokenPlain: 'does-not-exist', mode: 'existing-user' });
      expect(response.status).toBe(410);
      expect(response.body.error).toBe('token_not_found');
    });
  });
});
```

- [ ] **Step 2: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

Expected: ~10 new tests pass on top of the existing 133 = ~143 total.

- [ ] **Step 3: Commit**

```bash
git add apps/api/tests/auth/controllers/organizations-controller.test.ts
git commit -m "test(api): add integration tests for organization/members/api-keys/invitations"
```

---

## Task 10: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 9/9 successful.

- [ ] **Step 2: Full test matrix**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/auth test
pnpm --filter @repo/shared test
pnpm --filter @repo/db-prisma test
pnpm --filter @repo/db-mongoose test
pnpm --filter @repo/emails test
pnpm --filter @repo/core test
```

Expected counts: api ~143, auth 142 (141 + 1 GetOrganization suite with 3 tests = 144 — adjust), shared ~35, db-prisma 46, db-mongoose 46, emails 5, core 7.

- [ ] **Step 3: Plan complete**

`apps/api` now has 10 new authenticated endpoints covering org lifecycle, member management, API keys, and invitations. `AuthController` exposes the public `/auth/invitations/accept` endpoint. Global auth uses `AnyAuthGuard` so future endpoints can be session- or API-key-authenticated without code changes. Plan 5d-3 can add CSRF + throttler + helmet + CORS on top of this, and Plan 5d-4 can write the end-to-end happy path.
