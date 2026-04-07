# Plan 2b — Prisma Remaining Repositories + UnitOfWork Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the Prisma driver by implementing `PrismaSessionRepository`, `PrismaApiKeyRepository` (with JSON-encoded `scopes`/`ipAllowlist`), `PrismaVerificationTokenRepository` (with JSON-encoded `metadata`), and `PrismaUnitOfWork`. Each repository gets a shared contract suite and a Prisma runner.

**Architecture:** Same layering as Plan 2a. JSON arrays/objects are serialized at the mapper boundary so repository consumers always see native shapes. `PrismaUnitOfWork` wraps `prisma.$transaction` with a minimal contract (runs the callback, returns its result, propagates errors). Full cross-repo transaction participation (where every repo call inside the work callback uses the transactional client) is deferred — it will be added when `apps/api` wires the use cases; the in-memory `UnitOfWork` double used by `@repo/auth` already satisfies the contract tests.

**Tech Stack:** TypeScript 5.6, Vitest, Prisma 5.x, `@repo/core`, pnpm workspaces, turbo.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§7)

**Milestone:** `pnpm --filter @repo/db-prisma test` runs all six repository contract suites plus the UnitOfWork tests against real SQLite. `pnpm build` green. After this plan `@repo/db-prisma` is feature-complete and Plan 3 (Mongoose driver) can reuse the contract suites verbatim.

**Out of scope:** Any `apps/api` wiring, email rendering, HTTP layer. Plan 3+ concerns.

---

## Starting state assumptions

- `packages/db-prisma/` exists with schema, PrismaClient re-export, `buildPrismaTestEnv`, `resetDatabase`, and the first three repositories (`PrismaUserRepository`, `PrismaOrganizationRepository`, `PrismaMembershipRepository`) with their contract suites.
- `@repo/db-prisma` test run currently passes 20 tests.
- `@repo/auth` passes 138 tests.
- Monorepo builds 5/5.

Current `packages/db-prisma/src/index.ts` contains:

```ts
export * from './prisma-client.js';
export * from './repositories/prisma-user-repository.js';
export * from './repositories/prisma-organization-repository.js';
export * from './repositories/prisma-membership-repository.js';
```

---

## Task 1: Session mapper + `PrismaSessionRepository`

**Files:**
- Create: `packages/db-prisma/src/mappers/session-mapper.ts`
- Create: `packages/db-prisma/src/repositories/prisma-session-repository.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type { Session } from '@repo/core';
import type { Session as PrismaSession } from '@prisma/client';

export function toDomainSession(row: PrismaSession): Session {
  return {
    id: row.id,
    userId: row.userId,
    currentOrganizationId: row.currentOrganizationId,
    hashedRefreshToken: row.hashedRefreshToken,
    userAgent: row.userAgent,
    ip: row.ip,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}
```

- [ ] **Step 2: Repository**

```ts
import { ulid } from 'ulid';
import {
  SessionNotFoundError,
  type Id,
  type Session,
  type SessionRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import { toDomainSession } from '../mappers/session-mapper.js';

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<Session | null> {
    const row = await this.client.session.findUnique({ where: { id } });
    return row ? toDomainSession(row) : null;
  }

  async create(
    data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<Session> {
    const row = await this.client.session.create({
      data: {
        id: ulid(),
        userId: data.userId,
        currentOrganizationId: data.currentOrganizationId,
        hashedRefreshToken: data.hashedRefreshToken,
        userAgent: data.userAgent,
        ip: data.ip,
        expiresAt: data.expiresAt,
      },
    });
    return toDomainSession(row);
  }

  async update(
    id: Id,
    patch: Partial<Omit<Session, 'id' | 'createdAt'>>,
  ): Promise<Session> {
    try {
      const row = await this.client.session.update({
        where: { id },
        data: {
          ...(patch.userId !== undefined && { userId: patch.userId }),
          ...(patch.currentOrganizationId !== undefined && {
            currentOrganizationId: patch.currentOrganizationId,
          }),
          ...(patch.hashedRefreshToken !== undefined && {
            hashedRefreshToken: patch.hashedRefreshToken,
          }),
          ...(patch.userAgent !== undefined && { userAgent: patch.userAgent }),
          ...(patch.ip !== undefined && { ip: patch.ip }),
          ...(patch.expiresAt !== undefined && { expiresAt: patch.expiresAt }),
          ...(patch.lastUsedAt !== undefined && { lastUsedAt: patch.lastUsedAt }),
        },
      });
      return toDomainSession(row);
    } catch {
      throw new SessionNotFoundError();
    }
  }

  async touch(id: Id): Promise<void> {
    try {
      await this.client.session.update({
        where: { id },
        data: { lastUsedAt: new Date() },
      });
    } catch {
      throw new SessionNotFoundError();
    }
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.client.session.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.client.session.deleteMany({ where: { userId } });
  }

  async listByUser(userId: Id): Promise<Session[]> {
    const rows = await this.client.session.findMany({ where: { userId } });
    return rows.map(toDomainSession);
  }
}
```

- [ ] **Step 3: Update barrel**

Append to `packages/db-prisma/src/index.ts`:

```ts
export * from './repositories/prisma-session-repository.js';
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/db-prisma build
git add packages/db-prisma/src
git commit -m "feat(db-prisma): add PrismaSessionRepository"
```

---

## Task 2: Session repository contract suite + runner

**Files:**
- Create: `packages/db-prisma/tests/contract/session-repository.contract.ts`
- Create: `packages/db-prisma/tests/contract/session-repository.test.ts`

Sessions require an existing User (FK), so the suite seeds a user first.

- [ ] **Step 1: Contract suite**

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  SessionRepository,
  UserRepository,
} from '@repo/core';

export interface SessionRepositoryTestContext {
  users: UserRepository;
  sessions: SessionRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seedUser(ctx: SessionRepositoryTestContext, suffix = '') {
  return ctx.users.create({
    email: `sess${suffix}@example.com`,
    hashedPassword: null,
    name: `S${suffix}`,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
}

export function describeSessionRepositoryContract(
  label: string,
  buildContext: () => Promise<SessionRepositoryTestContext>,
): void {
  describe(`SessionRepository contract (${label})`, () => {
    let ctx: SessionRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds a session by id', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'hashed',
        userAgent: 'Mozilla/5.0',
        ip: '10.0.0.1',
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      expect(created.id).toBeTruthy();
      const fetched = await ctx.sessions.findById(created.id);
      expect(fetched?.hashedRefreshToken).toBe('hashed');
      expect(fetched?.userAgent).toBe('Mozilla/5.0');
      expect(fetched?.ip).toBe('10.0.0.1');
    });

    it('returns null for a missing session', async () => {
      expect(await ctx.sessions.findById('nope')).toBeNull();
    });

    it('updates currentOrganizationId and other fields via update', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'h1',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const updated = await ctx.sessions.update(created.id, {
        currentOrganizationId: 'org-2',
        hashedRefreshToken: 'h2',
      });
      expect(updated.currentOrganizationId).toBe('org-2');
      expect(updated.hashedRefreshToken).toBe('h2');
    });

    it('touches lastUsedAt', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'h',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const initial = created.lastUsedAt.getTime();
      await new Promise((resolve) => setTimeout(resolve, 10));
      await ctx.sessions.touch(created.id);
      const after = await ctx.sessions.findById(created.id);
      expect(after!.lastUsedAt.getTime()).toBeGreaterThan(initial);
    });

    it('deletes a single session', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.sessions.create({
        userId: user.id,
        currentOrganizationId: 'org-1',
        hashedRefreshToken: 'h',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await ctx.sessions.delete(created.id);
      expect(await ctx.sessions.findById(created.id)).toBeNull();
    });

    it('delete is idempotent on missing id', async () => {
      await expect(ctx.sessions.delete('nope')).resolves.toBeUndefined();
    });

    it('deletes all sessions for a user', async () => {
      const a = await seedUser(ctx, 'a');
      const b = await seedUser(ctx, 'b');
      for (const userId of [a.id, a.id, b.id]) {
        await ctx.sessions.create({
          userId,
          currentOrganizationId: 'o',
          hashedRefreshToken: 'h',
          userAgent: null,
          ip: null,
          expiresAt: new Date(Date.now() + 86_400_000),
        });
      }
      await ctx.sessions.deleteAllForUser(a.id);
      expect(await ctx.sessions.listByUser(a.id)).toEqual([]);
      expect((await ctx.sessions.listByUser(b.id)).length).toBe(1);
    });

    it('lists only the sessions of a specific user', async () => {
      const a = await seedUser(ctx, 'a');
      const b = await seedUser(ctx, 'b');
      await ctx.sessions.create({
        userId: a.id,
        currentOrganizationId: 'o',
        hashedRefreshToken: 'h1',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await ctx.sessions.create({
        userId: b.id,
        currentOrganizationId: 'o',
        hashedRefreshToken: 'h2',
        userAgent: null,
        ip: null,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      const listA = await ctx.sessions.listByUser(a.id);
      expect(listA).toHaveLength(1);
      expect(listA[0]!.hashedRefreshToken).toBe('h1');
    });
  });
}
```

- [ ] **Step 2: Runner**

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaSessionRepository } from '../../src/repositories/prisma-session-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeSessionRepositoryContract } from './session-repository.contract.js';

describeSessionRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    sessions: new PrismaSessionRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 3: Run + commit**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: Session contract tests pass.

```bash
git add packages/db-prisma/tests/contract
git commit -m "test(db-prisma): add SessionRepository contract suite and Prisma runner"
```

---

## Task 3: ApiKey mapper + `PrismaApiKeyRepository` (JSON-encoded arrays)

**Files:**
- Create: `packages/db-prisma/src/mappers/api-key-mapper.ts`
- Create: `packages/db-prisma/src/repositories/prisma-api-key-repository.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type { ApiKey } from '@repo/core';
import type { ApiKey as PrismaApiKey } from '@prisma/client';

export function toDomainApiKey(row: PrismaApiKey): ApiKey {
  return {
    id: row.id,
    organizationId: row.organizationId,
    createdByUserId: row.createdByUserId,
    name: row.name,
    prefix: row.prefix,
    hashedSecret: row.hashedSecret,
    scopes: parseStringArray(row.scopes),
    ipAllowlist: parseStringArray(row.ipAllowlist),
    expiresAt: row.expiresAt,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export function serializeStringArray(values: readonly string[]): string {
  return JSON.stringify([...values]);
}

function parseStringArray(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string');
    }
    return [];
  } catch {
    return [];
  }
}
```

- [ ] **Step 2: Repository**

```ts
import { ulid } from 'ulid';
import {
  type ApiKey,
  type ApiKeyRepository,
  type Id,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import {
  serializeStringArray,
  toDomainApiKey,
} from '../mappers/api-key-mapper.js';

export class PrismaApiKeyRepository implements ApiKeyRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<ApiKey | null> {
    const row = await this.client.apiKey.findUnique({ where: { id } });
    return row ? toDomainApiKey(row) : null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    const row = await this.client.apiKey.findUnique({ where: { prefix } });
    return row ? toDomainApiKey(row) : null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    const rows = await this.client.apiKey.findMany({
      where: { organizationId },
    });
    return rows.map(toDomainApiKey);
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    const row = await this.client.apiKey.create({
      data: {
        id: ulid(),
        organizationId: data.organizationId,
        createdByUserId: data.createdByUserId,
        name: data.name,
        prefix: data.prefix,
        hashedSecret: data.hashedSecret,
        scopes: serializeStringArray(data.scopes),
        ipAllowlist: serializeStringArray(data.ipAllowlist),
        expiresAt: data.expiresAt,
      },
    });
    return toDomainApiKey(row);
  }

  async touch(id: Id): Promise<void> {
    try {
      await this.client.apiKey.update({
        where: { id },
        data: { lastUsedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }

  async revoke(id: Id): Promise<void> {
    try {
      await this.client.apiKey.update({
        where: { id },
        data: { revokedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }
}
```

- [ ] **Step 3: Barrel + build + commit**

Append to `packages/db-prisma/src/index.ts`:

```ts
export * from './repositories/prisma-api-key-repository.js';
```

```bash
pnpm --filter @repo/db-prisma build
git add packages/db-prisma/src
git commit -m "feat(db-prisma): add PrismaApiKeyRepository with JSON-encoded arrays"
```

---

## Task 4: ApiKey repository contract suite + runner

ApiKeys require a User (createdByUserId) and an Organization (FK), so the suite seeds both.

**Files:**
- Create: `packages/db-prisma/tests/contract/api-key-repository.contract.ts`
- Create: `packages/db-prisma/tests/contract/api-key-repository.test.ts`

- [ ] **Step 1: Contract suite**

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApiKeyRepository,
  OrganizationRepository,
  UserRepository,
} from '@repo/core';

export interface ApiKeyRepositoryTestContext {
  users: UserRepository;
  organizations: OrganizationRepository;
  apiKeys: ApiKeyRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seedOwner(ctx: ApiKeyRepositoryTestContext, suffix = '') {
  const user = await ctx.users.create({
    email: `apikey${suffix}@example.com`,
    hashedPassword: null,
    name: `U${suffix}`,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org = await ctx.organizations.create({
    name: `Org${suffix}`,
    slug: `apikey${suffix || '-default'}`,
    isPersonal: false,
  });
  return { user, org };
}

export function describeApiKeyRepositoryContract(
  label: string,
  buildContext: () => Promise<ApiKeyRepositoryTestContext>,
): void {
  describe(`ApiKeyRepository contract (${label})`, () => {
    let ctx: ApiKeyRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates an api key with scopes and ipAllowlist round-tripped as arrays', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'Backend',
        prefix: 'nrk_live_abc',
        hashedSecret: 'hashed',
        scopes: ['orders:read', 'orders:write'],
        ipAllowlist: ['10.0.0.1', '10.0.0.2'],
        expiresAt: null,
      });

      expect(created.scopes).toEqual(['orders:read', 'orders:write']);
      expect(created.ipAllowlist).toEqual(['10.0.0.1', '10.0.0.2']);
      expect(created.lastUsedAt).toBeNull();
      expect(created.revokedAt).toBeNull();

      const fetched = await ctx.apiKeys.findById(created.id);
      expect(fetched?.scopes).toEqual(['orders:read', 'orders:write']);
      expect(fetched?.ipAllowlist).toEqual(['10.0.0.1', '10.0.0.2']);
    });

    it('persists empty arrays as empty arrays (not null)', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'Minimal',
        prefix: 'nrk_live_min',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      const fetched = await ctx.apiKeys.findById(created.id);
      expect(fetched?.scopes).toEqual([]);
      expect(fetched?.ipAllowlist).toEqual([]);
    });

    it('finds by prefix and returns null for unknown prefix', async () => {
      const { user, org } = await seedOwner(ctx);
      await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'K',
        prefix: 'nrk_live_find',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      expect((await ctx.apiKeys.findByPrefix('nrk_live_find'))?.name).toBe('K');
      expect(await ctx.apiKeys.findByPrefix('nope')).toBeNull();
    });

    it('lists by organization', async () => {
      const { user, org } = await seedOwner(ctx, 'one');
      const other = await seedOwner(ctx, 'two');
      await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'A1',
        prefix: 'p1',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'A2',
        prefix: 'p2',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      await ctx.apiKeys.create({
        organizationId: other.org.id,
        createdByUserId: other.user.id,
        name: 'B',
        prefix: 'p3',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      const list = await ctx.apiKeys.listByOrganization(org.id);
      expect(list).toHaveLength(2);
    });

    it('touches lastUsedAt', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'K',
        prefix: 'p',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      expect(created.lastUsedAt).toBeNull();
      await ctx.apiKeys.touch(created.id);
      const after = await ctx.apiKeys.findById(created.id);
      expect(after?.lastUsedAt).not.toBeNull();
    });

    it('revokes an api key', async () => {
      const { user, org } = await seedOwner(ctx);
      const created = await ctx.apiKeys.create({
        organizationId: org.id,
        createdByUserId: user.id,
        name: 'K',
        prefix: 'p',
        hashedSecret: 'h',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      });
      await ctx.apiKeys.revoke(created.id);
      const after = await ctx.apiKeys.findById(created.id);
      expect(after?.revokedAt).not.toBeNull();
    });

    it('touch and revoke are idempotent on missing id', async () => {
      await expect(ctx.apiKeys.touch('nope')).resolves.toBeUndefined();
      await expect(ctx.apiKeys.revoke('nope')).resolves.toBeUndefined();
    });
  });
}
```

- [ ] **Step 2: Runner**

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaApiKeyRepository } from '../../src/repositories/prisma-api-key-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeApiKeyRepositoryContract } from './api-key-repository.contract.js';

describeApiKeyRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    organizations: new PrismaOrganizationRepository(env.client),
    apiKeys: new PrismaApiKeyRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 3: Run + commit**

```bash
pnpm --filter @repo/db-prisma test
```

```bash
git add packages/db-prisma/tests/contract
git commit -m "test(db-prisma): add ApiKeyRepository contract suite and Prisma runner"
```

---

## Task 5: VerificationToken mapper + `PrismaVerificationTokenRepository`

**Files:**
- Create: `packages/db-prisma/src/mappers/verification-token-mapper.ts`
- Create: `packages/db-prisma/src/repositories/prisma-verification-token-repository.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type {
  VerificationPurpose,
  VerificationToken,
} from '@repo/core';
import type { VerificationToken as PrismaVerificationToken } from '@prisma/client';

export function toDomainVerificationToken(
  row: PrismaVerificationToken,
): VerificationToken {
  return {
    id: row.id,
    purpose: row.purpose as VerificationPurpose,
    hashedToken: row.hashedToken,
    userId: row.userId,
    email: row.email,
    organizationId: row.organizationId,
    metadata: parseMetadata(row.metadata),
    expiresAt: row.expiresAt,
    consumedAt: row.consumedAt,
    createdAt: row.createdAt,
  };
}

export function serializeMetadata(metadata: Record<string, unknown>): string {
  return JSON.stringify(metadata ?? {});
}

function parseMetadata(raw: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}
```

- [ ] **Step 2: Repository**

```ts
import { ulid } from 'ulid';
import {
  type Id,
  type VerificationPurpose,
  type VerificationToken,
  type VerificationTokenRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import {
  serializeMetadata,
  toDomainVerificationToken,
} from '../mappers/verification-token-mapper.js';

export class PrismaVerificationTokenRepository
  implements VerificationTokenRepository
{
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<VerificationToken | null> {
    const row = await this.client.verificationToken.findUnique({ where: { id } });
    return row ? toDomainVerificationToken(row) : null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    const row = await this.client.verificationToken.findUnique({
      where: { hashedToken: hash },
    });
    return row ? toDomainVerificationToken(row) : null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt'>,
  ): Promise<VerificationToken> {
    const row = await this.client.verificationToken.create({
      data: {
        id: ulid(),
        purpose: data.purpose,
        hashedToken: data.hashedToken,
        userId: data.userId,
        email: data.email,
        organizationId: data.organizationId,
        metadata: serializeMetadata(data.metadata),
        expiresAt: data.expiresAt,
      },
    });
    return toDomainVerificationToken(row);
  }

  async consume(id: Id): Promise<void> {
    try {
      await this.client.verificationToken.update({
        where: { id },
        data: { consumedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }

  async deleteExpired(): Promise<number> {
    const result = await this.client.verificationToken.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    return result.count;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    await this.client.verificationToken.deleteMany({
      where: {
        userId,
        purpose,
        consumedAt: null,
      },
    });
  }
}
```

- [ ] **Step 3: Barrel + build + commit**

Append to `packages/db-prisma/src/index.ts`:

```ts
export * from './repositories/prisma-verification-token-repository.js';
```

```bash
pnpm --filter @repo/db-prisma build
git add packages/db-prisma/src
git commit -m "feat(db-prisma): add PrismaVerificationTokenRepository"
```

---

## Task 6: VerificationToken contract suite + runner

**Files:**
- Create: `packages/db-prisma/tests/contract/verification-token-repository.contract.ts`
- Create: `packages/db-prisma/tests/contract/verification-token-repository.test.ts`

- [ ] **Step 1: Contract suite**

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

export interface VerificationTokenRepositoryTestContext {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seedUser(
  ctx: VerificationTokenRepositoryTestContext,
  suffix = '',
) {
  return ctx.users.create({
    email: `vt${suffix}@example.com`,
    hashedPassword: null,
    name: `V${suffix}`,
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
}

export function describeVerificationTokenRepositoryContract(
  label: string,
  buildContext: () => Promise<VerificationTokenRepositoryTestContext>,
): void {
  describe(`VerificationTokenRepository contract (${label})`, () => {
    let ctx: VerificationTokenRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds a verification token by hash', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'hashed-1',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: { foo: 'bar', count: 42 },
        expiresAt: new Date(Date.now() + 600_000),
      });

      expect(created.id).toBeTruthy();
      expect(created.metadata).toEqual({ foo: 'bar', count: 42 });

      const fetched = await ctx.verificationTokens.findByHashedToken('hashed-1');
      expect(fetched?.id).toBe(created.id);
      expect(fetched?.metadata).toEqual({ foo: 'bar', count: 42 });
      expect(fetched?.consumedAt).toBeNull();
    });

    it('returns null for unknown hashed token', async () => {
      expect(await ctx.verificationTokens.findByHashedToken('nope')).toBeNull();
    });

    it('persists empty metadata as empty object', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.verificationTokens.create({
        purpose: 'email_verification',
        hashedToken: 'h-empty',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      const fetched = await ctx.verificationTokens.findById(created.id);
      expect(fetched?.metadata).toEqual({});
    });

    it('stores invitation tokens with email and organizationId', async () => {
      const created = await ctx.verificationTokens.create({
        purpose: 'organization_invitation',
        hashedToken: 'invite-1',
        userId: null,
        email: 'invitee@example.com',
        organizationId: null,
        metadata: { role: 'admin' },
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      });
      expect(created.email).toBe('invitee@example.com');
      expect(created.userId).toBeNull();
      expect(created.metadata).toEqual({ role: 'admin' });
    });

    it('consumes a token', async () => {
      const user = await seedUser(ctx);
      const created = await ctx.verificationTokens.create({
        purpose: 'password_reset',
        hashedToken: 'h-reset',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      await ctx.verificationTokens.consume(created.id);
      const after = await ctx.verificationTokens.findById(created.id);
      expect(after?.consumedAt).not.toBeNull();
    });

    it('deletes expired tokens and returns the count', async () => {
      const user = await seedUser(ctx);
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'past-1',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() - 60_000),
      });
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'past-2',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() - 60_000),
      });
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'future',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });

      const deleted = await ctx.verificationTokens.deleteExpired();
      expect(deleted).toBe(2);
      expect(await ctx.verificationTokens.findByHashedToken('future')).not.toBeNull();
      expect(await ctx.verificationTokens.findByHashedToken('past-1')).toBeNull();
    });

    it('deletes only pending tokens by (user, purpose)', async () => {
      const user = await seedUser(ctx);
      // pending magic link — should be deleted
      await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'pending-magic',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      // consumed magic link — should survive
      const consumed = await ctx.verificationTokens.create({
        purpose: 'magic_link',
        hashedToken: 'consumed-magic',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });
      await ctx.verificationTokens.consume(consumed.id);
      // different purpose — should survive
      await ctx.verificationTokens.create({
        purpose: 'password_reset',
        hashedToken: 'other-purpose',
        userId: user.id,
        email: null,
        organizationId: null,
        metadata: {},
        expiresAt: new Date(Date.now() + 600_000),
      });

      await ctx.verificationTokens.deletePendingByUserAndPurpose(
        user.id,
        'magic_link',
      );

      expect(
        await ctx.verificationTokens.findByHashedToken('pending-magic'),
      ).toBeNull();
      expect(
        await ctx.verificationTokens.findByHashedToken('consumed-magic'),
      ).not.toBeNull();
      expect(
        await ctx.verificationTokens.findByHashedToken('other-purpose'),
      ).not.toBeNull();
    });

    it('consume is idempotent on missing id', async () => {
      await expect(ctx.verificationTokens.consume('nope')).resolves.toBeUndefined();
    });
  });
}
```

- [ ] **Step 2: Runner**

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { PrismaVerificationTokenRepository } from '../../src/repositories/prisma-verification-token-repository.js';
import { describeVerificationTokenRepositoryContract } from './verification-token-repository.contract.js';

describeVerificationTokenRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    verificationTokens: new PrismaVerificationTokenRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 3: Run + commit**

```bash
pnpm --filter @repo/db-prisma test
```

```bash
git add packages/db-prisma/tests/contract
git commit -m "test(db-prisma): add VerificationTokenRepository contract suite and Prisma runner"
```

---

## Task 7: `PrismaUnitOfWork` + tests

`PrismaUnitOfWork` wraps `prisma.$transaction` with a minimal contract: run the callback inside a transaction, return its result, propagate errors (aborting the transaction). Full cross-repo ctx propagation is deferred — this plan only verifies the top-level contract.

**Files:**
- Create: `packages/db-prisma/src/prisma-unit-of-work.ts`
- Create: `packages/db-prisma/tests/unit-of-work.test.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/db-prisma/tests/unit-of-work.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildPrismaTestEnv, type PrismaTestEnv } from './helpers/build-prisma-test-env.js';
import { PrismaUnitOfWork } from '../src/prisma-unit-of-work.js';

describe('PrismaUnitOfWork', () => {
  let env: PrismaTestEnv;
  let uow: PrismaUnitOfWork;

  beforeAll(async () => {
    env = await buildPrismaTestEnv();
    uow = new PrismaUnitOfWork(env.client);
  });

  beforeEach(async () => {
    await env.reset();
  });

  afterAll(async () => {
    await env.teardown();
  });

  it('runs the work callback and returns its result', async () => {
    const result = await uow.run(async (ctx) => {
      expect(ctx._tag).toBe('TransactionContext');
      return 'ok';
    });
    expect(result).toBe('ok');
  });

  it('propagates errors thrown inside the work callback', async () => {
    await expect(
      uow.run(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });

  it('allows nested async operations to complete', async () => {
    const result = await uow.run(async () => {
      const a = await Promise.resolve(1);
      const b = await Promise.resolve(2);
      return a + b;
    });
    expect(result).toBe(3);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

Run: `pnpm --filter @repo/db-prisma test`
Expected: FAIL — cannot resolve `prisma-unit-of-work.js`.

- [ ] **Step 3: Implement**

Create `packages/db-prisma/src/prisma-unit-of-work.ts`:

```ts
import type { TransactionContext, UnitOfWork } from '@repo/core';
import type { PrismaClient } from '@prisma/client';

/**
 * Wraps `prisma.$transaction` with the domain `UnitOfWork` contract.
 *
 * Note: repositories created with the base `PrismaClient` will NOT
 * automatically run inside this transaction. Cross-repo transactional
 * propagation requires the repositories to accept a `Prisma.TransactionClient`
 * at call time — that refactor is deferred until `apps/api` integrates the
 * use cases. The contract tested here is: the work callback runs, returns
 * its result, and thrown errors propagate.
 */
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(private readonly client: PrismaClient) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    return this.client.$transaction(async () => {
      return work({ _tag: 'TransactionContext' });
    });
  }
}
```

- [ ] **Step 4: Run — verify PASSES**

Run: `pnpm --filter @repo/db-prisma test`
Expected: all tests pass, including the 3 PrismaUnitOfWork tests.

- [ ] **Step 5: Update barrel**

Append to `packages/db-prisma/src/index.ts`:

```ts
export * from './prisma-unit-of-work.js';
```

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/db-prisma build
git add packages/db-prisma/src/prisma-unit-of-work.ts \
        packages/db-prisma/src/index.ts \
        packages/db-prisma/tests/unit-of-work.test.ts
git commit -m "feat(db-prisma): add PrismaUnitOfWork wrapping prisma.\$transaction"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 5/5 successful.

- [ ] **Step 2: Full db-prisma test run**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: all contract suites + UnitOfWork tests pass. After this plan you should see 6 repository contract test files plus `unit-of-work.test.ts`, for ~50 total assertions running against real SQLite.

- [ ] **Step 3: Confirm `@repo/auth` still works**

```bash
pnpm --filter @repo/auth test
```

Expected: 138 tests still green.

- [ ] **Step 4: Verify the barrel exports**

```bash
node --input-type=module --eval "import * as p from '@repo/db-prisma'; console.log(Object.keys(p).filter(k => !k.startsWith('_')).sort().join('\n'));"
```

Expected to include:

```
PrismaApiKeyRepository
PrismaClient
PrismaMembershipRepository
PrismaOrganizationRepository
PrismaSessionRepository
PrismaUnitOfWork
PrismaUserRepository
PrismaVerificationTokenRepository
```

- [ ] **Step 5: Plan complete**

`@repo/db-prisma` is feature-complete. All six repositories implement their `@repo/core` interfaces and are verified by contract suites that will be reused by Plan 3 (Mongoose driver). `PrismaUnitOfWork` satisfies the `UnitOfWork` contract for the top-level case; cross-repo tx propagation is a documented follow-up for when `apps/api` wires the use cases.
