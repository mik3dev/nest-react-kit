# Plan 2a — Prisma Driver Scaffold + First 3 Repositories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold `@repo/db-prisma`, define the Prisma schema for all six entities, set up a contract test infrastructure that runs against a fresh SQLite database per test file, and implement the first three repositories — `PrismaUserRepository`, `PrismaOrganizationRepository`, `PrismaMembershipRepository` — covered by contract tests.

**Architecture:** `@repo/db-prisma` depends on `@repo/core` and `@prisma/client`. Repositories accept a `PrismaClient` (or a transaction-bound delegate) in their constructor and translate between Prisma rows and domain entities. ULIDs are stored as `String @id`. Arrays (`scopes`, `ipAllowlist`) are JSON-encoded strings for SQLite/MySQL portability. The contract test suite is a parameterized factory function so Plan 3 (Mongoose) can plug in a second backend without duplication.

**Tech Stack:** TypeScript 5.6, Vitest, Prisma 5.x, ulid, `@repo/core`, pnpm workspaces, turbo.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§7 — Infrastructure: Prisma)

**Milestone:** `pnpm --filter @repo/db-prisma test` runs the User/Organization/Membership contract suites against a real SQLite database created per test file via `prisma db push`. `pnpm build` is green across the monorepo.

**Out of scope (in Plan 2b):** `PrismaSessionRepository`, `PrismaApiKeyRepository`, `PrismaVerificationTokenRepository`, `PrismaUnitOfWork`, final integration verification.

---

## File Structure

**Create in `packages/db-prisma/`:**

```
packages/db-prisma/
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── prisma/
│   └── schema.prisma
├── src/
│   ├── index.ts                                  barrel
│   ├── prisma-client.ts                          re-export of PrismaClient
│   ├── mappers/
│   │   ├── user-mapper.ts
│   │   ├── organization-mapper.ts
│   │   └── membership-mapper.ts
│   └── repositories/
│       ├── prisma-user-repository.ts
│       ├── prisma-organization-repository.ts
│       └── prisma-membership-repository.ts
└── tests/
    ├── helpers/
    │   ├── build-prisma-test-env.ts
    │   └── reset-database.ts
    └── contract/
        ├── user-repository.contract.ts            shared suite (no .test.)
        ├── organization-repository.contract.ts    shared suite
        ├── membership-repository.contract.ts      shared suite
        ├── user-repository.test.ts                runs the suite
        ├── organization-repository.test.ts        runs the suite
        └── membership-repository.test.ts          runs the suite
```

**Why split contract suites from runners:** the `*.contract.ts` file exports a function `describeUserRepositoryContract(buildEnv)` that defines the `describe`/`it` blocks. The `*.test.ts` runner imports it and calls it with the Prisma factory. Plan 3 (Mongoose) will add a second runner that calls the same suite with a Mongoose factory.

---

## Task 1: Scaffold `@repo/db-prisma` package

**Files:**
- Create: `packages/db-prisma/package.json`
- Create: `packages/db-prisma/tsconfig.json`
- Create: `packages/db-prisma/vitest.config.ts`
- Create: `packages/db-prisma/src/index.ts`
- Modify: `.gitignore` (add `**/prisma/*.db*`)

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "@repo/db-prisma",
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
    "clean": "rm -rf dist .turbo node_modules/.prisma",
    "prisma:generate": "prisma generate --schema=./prisma/schema.prisma",
    "prisma:push": "prisma db push --schema=./prisma/schema.prisma --skip-generate"
  },
  "dependencies": {
    "@prisma/client": "^5.22.0",
    "@repo/core": "workspace:*",
    "ulid": "^2.3.0"
  },
  "devDependencies": {
    "prisma": "^5.22.0",
    "typescript": "^5.6.3",
    "vitest": "^2.1.8",
    "@vitest/coverage-v8": "^2.1.8"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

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

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
    },
  },
});
```

- [ ] **Step 4: Create `src/index.ts` stub**

```ts
export {};
```

- [ ] **Step 5: Update root `.gitignore`**

Append the line:

```
**/prisma/*.db*
```

(Test SQLite files are written to `tmp/` paths; this rule only protects the dev `prisma/dev.db` we may add later.)

- [ ] **Step 6: Install + build**

```bash
pnpm install
pnpm --filter @repo/db-prisma build
```

Both should succeed. The Prisma client postinstall hook will run but the schema file does not exist yet, which is fine — `@prisma/client` is just installed at this stage.

- [ ] **Step 7: Commit**

```bash
git add packages/db-prisma .gitignore pnpm-lock.yaml
git commit -m "feat(db-prisma): scaffold @repo/db-prisma package"
```

---

## Task 2: Define the Prisma schema

**Files:**
- Create: `packages/db-prisma/prisma/schema.prisma`

- [ ] **Step 1: Create the schema**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

model User {
  id                  String    @id
  email               String    @unique
  hashedPassword      String?
  name                String
  emailVerifiedAt     DateTime?
  failedLoginAttempts Int       @default(0)
  lockedUntil         DateTime?
  createdAt           DateTime  @default(now())
  updatedAt           DateTime  @updatedAt

  memberships        Membership[]
  sessions           Session[]
  createdApiKeys     ApiKey[]            @relation("ApiKeyCreator")
  verificationTokens VerificationToken[]
}

model Organization {
  id         String   @id
  name       String
  slug       String   @unique
  isPersonal Boolean  @default(false)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  memberships        Membership[]
  apiKeys            ApiKey[]
  verificationTokens VerificationToken[]
}

model Membership {
  id             String   @id
  userId         String
  organizationId String
  role           String
  createdAt      DateTime @default(now())

  user         User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([userId, organizationId])
  @@index([organizationId])
}

model Session {
  id                    String   @id
  userId                String
  currentOrganizationId String
  hashedRefreshToken    String
  userAgent             String?
  ip                    String?
  expiresAt             DateTime
  createdAt             DateTime @default(now())
  lastUsedAt            DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
}

model ApiKey {
  id              String    @id
  organizationId  String
  createdByUserId String
  name            String
  prefix          String    @unique
  hashedSecret    String
  scopes          String
  ipAllowlist     String
  expiresAt       DateTime?
  lastUsedAt      DateTime?
  revokedAt       DateTime?
  createdAt       DateTime  @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  createdBy    User         @relation("ApiKeyCreator", fields: [createdByUserId], references: [id])

  @@index([organizationId])
}

model VerificationToken {
  id             String    @id
  purpose        String
  hashedToken    String    @unique
  userId         String?
  email          String?
  organizationId String?
  metadata       String    @default("{}")
  expiresAt      DateTime
  consumedAt     DateTime?
  createdAt      DateTime  @default(now())

  user         User?         @relation(fields: [userId], references: [id], onDelete: Cascade)
  organization Organization? @relation(fields: [organizationId], references: [id], onDelete: SetNull)

  @@index([purpose, expiresAt])
}
```

- [ ] **Step 2: Generate the Prisma client**

Run from the repo root:

```bash
pnpm --filter @repo/db-prisma exec prisma generate --schema=./prisma/schema.prisma
```

Expected: client generated into `packages/db-prisma/node_modules/.prisma/client`. No errors.

- [ ] **Step 3: Verify the build still passes**

```bash
pnpm --filter @repo/db-prisma build
```

Expected: green (no source files reference Prisma yet).

- [ ] **Step 4: Commit**

```bash
git add packages/db-prisma/prisma
git commit -m "feat(db-prisma): add schema with User, Organization, Membership, Session, ApiKey, VerificationToken"
```

---

## Task 3: Re-export `PrismaClient` from the package

**Files:**
- Create: `packages/db-prisma/src/prisma-client.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Create the wrapper**

Create `packages/db-prisma/src/prisma-client.ts`:

```ts
export { PrismaClient } from '@prisma/client';
export type { Prisma } from '@prisma/client';
```

- [ ] **Step 2: Update barrel**

Replace `packages/db-prisma/src/index.ts` with:

```ts
export * from './prisma-client.js';
```

- [ ] **Step 3: Build**

```bash
pnpm --filter @repo/db-prisma build
```

Expected: compiles successfully.

- [ ] **Step 4: Commit**

```bash
git add packages/db-prisma/src
git commit -m "feat(db-prisma): re-export PrismaClient from package"
```

---

## Task 4: Test infrastructure — `buildPrismaTestEnv` + `resetDatabase`

This task creates the helper functions that contract tests will call. Each test file gets its own fresh SQLite database in a temp directory, with the schema pushed via `prisma db push` once per file. Tests inside the file reset the database between cases.

**Files:**
- Create: `packages/db-prisma/tests/helpers/reset-database.ts`
- Create: `packages/db-prisma/tests/helpers/build-prisma-test-env.ts`

- [ ] **Step 1: Create `reset-database.ts`**

```ts
import type { PrismaClient } from '@prisma/client';

/**
 * Truncates every table managed by the schema. Must be called between
 * tests to keep them isolated. Order matters because of FK constraints.
 */
export async function resetDatabase(client: PrismaClient): Promise<void> {
  await client.verificationToken.deleteMany();
  await client.apiKey.deleteMany();
  await client.session.deleteMany();
  await client.membership.deleteMany();
  await client.organization.deleteMany();
  await client.user.deleteMany();
}
```

- [ ] **Step 2: Create `build-prisma-test-env.ts`**

```ts
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaClient } from '@prisma/client';

import { resetDatabase } from './reset-database.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SCHEMA_PATH = resolve(HERE, '../../prisma/schema.prisma');

export interface PrismaTestEnv {
  client: PrismaClient;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

/**
 * Creates a fresh SQLite database in a temp directory and pushes the
 * Prisma schema into it. Must be awaited once per test file (typically
 * in beforeAll). The returned `reset` should be called in beforeEach,
 * and `teardown` in afterAll.
 */
export async function buildPrismaTestEnv(): Promise<PrismaTestEnv> {
  const dir = mkdtempSync(join(tmpdir(), 'nrk-prisma-'));
  const dbPath = join(dir, 'test.db');
  const url = `file:${dbPath}`;

  execSync(
    `pnpm exec prisma db push --schema="${SCHEMA_PATH}" --skip-generate --accept-data-loss`,
    {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    },
  );

  const client = new PrismaClient({
    datasources: { db: { url } },
  });

  return {
    client,
    reset: () => resetDatabase(client),
    teardown: async () => {
      await client.$disconnect();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
```

- [ ] **Step 3: Smoke-test the helper**

There is nothing to commit yet — Task 5 will be the first test that exercises this helper. But verify it compiles by running:

```bash
pnpm --filter @repo/db-prisma build
```

Expected: green.

- [ ] **Step 4: Commit**

```bash
git add packages/db-prisma/tests/helpers
git commit -m "test(db-prisma): add buildPrismaTestEnv and resetDatabase helpers"
```

---

## Task 5: User mapper + `PrismaUserRepository`

Maps Prisma rows to the `User` domain entity (and back). The Prisma schema already matches the domain shape closely so the mapper is mostly identity.

**Files:**
- Create: `packages/db-prisma/src/mappers/user-mapper.ts`
- Create: `packages/db-prisma/src/repositories/prisma-user-repository.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Create the mapper**

```ts
import type { User } from '@repo/core';
import type { User as PrismaUser } from '@prisma/client';

export function toDomainUser(row: PrismaUser): User {
  return {
    id: row.id,
    email: row.email,
    hashedPassword: row.hashedPassword,
    name: row.name,
    emailVerifiedAt: row.emailVerifiedAt,
    failedLoginAttempts: row.failedLoginAttempts,
    lockedUntil: row.lockedUntil,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
```

- [ ] **Step 2: Create the repository**

Create `packages/db-prisma/src/repositories/prisma-user-repository.ts`:

```ts
import { ulid } from 'ulid';
import {
  UserNotFoundError,
  type Id,
  type User,
  type UserRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import { toDomainUser } from '../mappers/user-mapper.js';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<User | null> {
    const row = await this.client.user.findUnique({ where: { id } });
    return row ? toDomainUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.client.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    return row ? toDomainUser(row) : null;
  }

  async create(
    data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<User> {
    const row = await this.client.user.create({
      data: {
        id: ulid(),
        email: data.email.toLowerCase(),
        hashedPassword: data.hashedPassword,
        name: data.name,
        emailVerifiedAt: data.emailVerifiedAt,
        failedLoginAttempts: data.failedLoginAttempts,
        lockedUntil: data.lockedUntil,
      },
    });
    return toDomainUser(row);
  }

  async update(
    id: Id,
    patch: Partial<Omit<User, 'id' | 'createdAt'>>,
  ): Promise<User> {
    try {
      const row = await this.client.user.update({
        where: { id },
        data: {
          ...(patch.email !== undefined && { email: patch.email.toLowerCase() }),
          ...(patch.hashedPassword !== undefined && {
            hashedPassword: patch.hashedPassword,
          }),
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.emailVerifiedAt !== undefined && {
            emailVerifiedAt: patch.emailVerifiedAt,
          }),
          ...(patch.failedLoginAttempts !== undefined && {
            failedLoginAttempts: patch.failedLoginAttempts,
          }),
          ...(patch.lockedUntil !== undefined && {
            lockedUntil: patch.lockedUntil,
          }),
        },
      });
      return toDomainUser(row);
    } catch {
      throw new UserNotFoundError();
    }
  }

  async incrementFailedAttempts(id: Id): Promise<number> {
    try {
      const row = await this.client.user.update({
        where: { id },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      return row.failedLoginAttempts;
    } catch {
      throw new UserNotFoundError();
    }
  }

  async resetFailedAttempts(id: Id): Promise<void> {
    try {
      await this.client.user.update({
        where: { id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    } catch {
      throw new UserNotFoundError();
    }
  }
}
```

- [ ] **Step 3: Update barrel**

Replace `packages/db-prisma/src/index.ts` with:

```ts
export * from './prisma-client.js';
export * from './repositories/prisma-user-repository.js';
```

- [ ] **Step 4: Build**

```bash
pnpm --filter @repo/db-prisma build
```

Expected: green.

- [ ] **Step 5: Commit**

```bash
git add packages/db-prisma/src
git commit -m "feat(db-prisma): add PrismaUserRepository"
```

---

## Task 6: User repository contract suite + runner

The contract suite is a function that takes a factory (`() => Promise<{ users: UserRepository, reset, teardown }>`) and defines all the assertions. Plan 3 will reuse the same suite.

**Files:**
- Create: `packages/db-prisma/tests/contract/user-repository.contract.ts`
- Create: `packages/db-prisma/tests/contract/user-repository.test.ts`

- [ ] **Step 1: Create the contract suite**

Create `packages/db-prisma/tests/contract/user-repository.contract.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { UserRepository } from '@repo/core';

export interface UserRepositoryTestContext {
  users: UserRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

export function describeUserRepositoryContract(
  label: string,
  buildContext: () => Promise<UserRepositoryTestContext>,
): void {
  describe(`UserRepository contract (${label})`, () => {
    let ctx: UserRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('returns null when finding a missing user by id', async () => {
      expect(await ctx.users.findById('does-not-exist')).toBeNull();
    });

    it('returns null when finding a missing user by email', async () => {
      expect(await ctx.users.findByEmail('nope@example.com')).toBeNull();
    });

    it('creates and retrieves a user', async () => {
      const created = await ctx.users.create({
        email: 'miguel@example.com',
        hashedPassword: 'hash',
        name: 'Miguel',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });

      expect(created.id).toBeTruthy();
      expect(created.email).toBe('miguel@example.com');
      expect(created.createdAt).toBeInstanceOf(Date);

      const fetched = await ctx.users.findById(created.id);
      expect(fetched?.email).toBe('miguel@example.com');
    });

    it('lowercases the email on create', async () => {
      const created = await ctx.users.create({
        email: 'MIGUEL@Example.COM',
        hashedPassword: null,
        name: 'M',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      expect(created.email).toBe('miguel@example.com');
    });

    it('finds users by email case-insensitively', async () => {
      await ctx.users.create({
        email: 'CASE@example.com',
        hashedPassword: null,
        name: 'C',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      const found = await ctx.users.findByEmail('case@example.com');
      expect(found).not.toBeNull();
    });

    it('updates only the fields provided in the patch', async () => {
      const created = await ctx.users.create({
        email: 'a@b.com',
        hashedPassword: 'old',
        name: 'A',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      const updated = await ctx.users.update(created.id, {
        name: 'A2',
        hashedPassword: 'new',
      });
      expect(updated.name).toBe('A2');
      expect(updated.hashedPassword).toBe('new');
      expect(updated.email).toBe('a@b.com');
    });

    it('increments failed attempts and resets them', async () => {
      const created = await ctx.users.create({
        email: 'x@y.com',
        hashedPassword: 'h',
        name: 'X',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      expect(await ctx.users.incrementFailedAttempts(created.id)).toBe(1);
      expect(await ctx.users.incrementFailedAttempts(created.id)).toBe(2);
      await ctx.users.resetFailedAttempts(created.id);
      const fetched = await ctx.users.findById(created.id);
      expect(fetched?.failedLoginAttempts).toBe(0);
      expect(fetched?.lockedUntil).toBeNull();
    });

    it('allows clearing optional fields by setting them to null', async () => {
      const created = await ctx.users.create({
        email: 'lock@example.com',
        hashedPassword: 'h',
        name: 'L',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: new Date('2027-01-01T00:00:00.000Z'),
      });
      const updated = await ctx.users.update(created.id, { lockedUntil: null });
      expect(updated.lockedUntil).toBeNull();
    });
  });
}
```

- [ ] **Step 2: Create the Prisma runner**

Create `packages/db-prisma/tests/contract/user-repository.test.ts`:

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeUserRepositoryContract } from './user-repository.contract.js';

describeUserRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 3: Run the tests**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: 8 tests pass under "UserRepository contract (Prisma + SQLite)".

If `prisma db push` fails because the Prisma client wasn't generated, run `pnpm --filter @repo/db-prisma exec prisma generate --schema=./prisma/schema.prisma` and retry.

- [ ] **Step 4: Commit**

```bash
git add packages/db-prisma/tests/contract
git commit -m "test(db-prisma): add UserRepository contract suite and Prisma runner"
```

---

## Task 7: Organization mapper + `PrismaOrganizationRepository`

**Files:**
- Create: `packages/db-prisma/src/mappers/organization-mapper.ts`
- Create: `packages/db-prisma/src/repositories/prisma-organization-repository.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type { Organization } from '@repo/core';
import type { Organization as PrismaOrganization } from '@prisma/client';

export function toDomainOrganization(row: PrismaOrganization): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    isPersonal: row.isPersonal,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
```

- [ ] **Step 2: Repository**

```ts
import { ulid } from 'ulid';
import {
  OrganizationNotFoundError,
  type Id,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import { toDomainOrganization } from '../mappers/organization-mapper.js';

export class PrismaOrganizationRepository implements OrganizationRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<Organization | null> {
    const row = await this.client.organization.findUnique({ where: { id } });
    return row ? toDomainOrganization(row) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const row = await this.client.organization.findUnique({ where: { slug } });
    return row ? toDomainOrganization(row) : null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    const row = await this.client.organization.create({
      data: {
        id: ulid(),
        name: data.name,
        slug: data.slug,
        isPersonal: data.isPersonal,
      },
    });
    return toDomainOrganization(row);
  }

  async update(
    id: Id,
    patch: Partial<Omit<Organization, 'id' | 'createdAt'>>,
  ): Promise<Organization> {
    try {
      const row = await this.client.organization.update({
        where: { id },
        data: {
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.slug !== undefined && { slug: patch.slug }),
          ...(patch.isPersonal !== undefined && { isPersonal: patch.isPersonal }),
        },
      });
      return toDomainOrganization(row);
    } catch {
      throw new OrganizationNotFoundError();
    }
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.client.organization.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }
}
```

- [ ] **Step 3: Update barrel**

Append to `packages/db-prisma/src/index.ts`:

```ts
export * from './repositories/prisma-organization-repository.js';
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/db-prisma build
git add packages/db-prisma/src
git commit -m "feat(db-prisma): add PrismaOrganizationRepository"
```

---

## Task 8: Organization repository contract suite + runner

**Files:**
- Create: `packages/db-prisma/tests/contract/organization-repository.contract.ts`
- Create: `packages/db-prisma/tests/contract/organization-repository.test.ts`

- [ ] **Step 1: Contract suite**

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { OrganizationRepository } from '@repo/core';

export interface OrganizationRepositoryTestContext {
  organizations: OrganizationRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

export function describeOrganizationRepositoryContract(
  label: string,
  buildContext: () => Promise<OrganizationRepositoryTestContext>,
): void {
  describe(`OrganizationRepository contract (${label})`, () => {
    let ctx: OrganizationRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds an organization by id and slug', async () => {
      const created = await ctx.organizations.create({
        name: 'Acme',
        slug: 'acme',
        isPersonal: false,
      });
      expect(created.id).toBeTruthy();
      expect((await ctx.organizations.findById(created.id))?.slug).toBe('acme');
      expect((await ctx.organizations.findBySlug('acme'))?.id).toBe(created.id);
    });

    it('returns null for unknown id and slug', async () => {
      expect(await ctx.organizations.findById('nope')).toBeNull();
      expect(await ctx.organizations.findBySlug('nope')).toBeNull();
    });

    it('updates the name and slug', async () => {
      const created = await ctx.organizations.create({
        name: 'Old',
        slug: 'old',
        isPersonal: false,
      });
      const updated = await ctx.organizations.update(created.id, {
        name: 'New',
        slug: 'new',
      });
      expect(updated.name).toBe('New');
      expect(updated.slug).toBe('new');
    });

    it('marks personal vs non-personal correctly', async () => {
      const personal = await ctx.organizations.create({
        name: 'P',
        slug: 'p',
        isPersonal: true,
      });
      const team = await ctx.organizations.create({
        name: 'T',
        slug: 't',
        isPersonal: false,
      });
      expect((await ctx.organizations.findById(personal.id))?.isPersonal).toBe(true);
      expect((await ctx.organizations.findById(team.id))?.isPersonal).toBe(false);
    });

    it('deletes an organization', async () => {
      const created = await ctx.organizations.create({
        name: 'Bye',
        slug: 'bye',
        isPersonal: false,
      });
      await ctx.organizations.delete(created.id);
      expect(await ctx.organizations.findById(created.id)).toBeNull();
    });

    it('delete is idempotent on missing organizations', async () => {
      await expect(ctx.organizations.delete('does-not-exist')).resolves.toBeUndefined();
    });
  });
}
```

- [ ] **Step 2: Runner**

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { describeOrganizationRepositoryContract } from './organization-repository.contract.js';

describeOrganizationRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    organizations: new PrismaOrganizationRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 3: Run + commit**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: organization tests pass on top of the user tests.

```bash
git add packages/db-prisma/tests/contract
git commit -m "test(db-prisma): add OrganizationRepository contract suite and Prisma runner"
```

---

## Task 9: Membership mapper + `PrismaMembershipRepository`

**Files:**
- Create: `packages/db-prisma/src/mappers/membership-mapper.ts`
- Create: `packages/db-prisma/src/repositories/prisma-membership-repository.ts`
- Modify: `packages/db-prisma/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type { Membership, Role } from '@repo/core';
import type { Membership as PrismaMembership } from '@prisma/client';

export function toDomainMembership(row: PrismaMembership): Membership {
  return {
    id: row.id,
    userId: row.userId,
    organizationId: row.organizationId,
    role: row.role as Role,
    createdAt: row.createdAt,
  };
}
```

- [ ] **Step 2: Repository**

```ts
import { ulid } from 'ulid';
import {
  type Id,
  type Membership,
  type MembershipRepository,
  type Role,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import { toDomainMembership } from '../mappers/membership-mapper.js';

export class PrismaMembershipRepository implements MembershipRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<Membership | null> {
    const row = await this.client.membership.findUnique({ where: { id } });
    return row ? toDomainMembership(row) : null;
  }

  async findByUserAndOrg(
    userId: Id,
    organizationId: Id,
  ): Promise<Membership | null> {
    const row = await this.client.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
    return row ? toDomainMembership(row) : null;
  }

  async listByUser(userId: Id): Promise<Membership[]> {
    const rows = await this.client.membership.findMany({ where: { userId } });
    return rows.map(toDomainMembership);
  }

  async listByOrganization(organizationId: Id): Promise<Membership[]> {
    const rows = await this.client.membership.findMany({
      where: { organizationId },
    });
    return rows.map(toDomainMembership);
  }

  async create(
    data: Omit<Membership, 'id' | 'createdAt'>,
  ): Promise<Membership> {
    const row = await this.client.membership.create({
      data: {
        id: ulid(),
        userId: data.userId,
        organizationId: data.organizationId,
        role: data.role,
      },
    });
    return toDomainMembership(row);
  }

  async updateRole(id: Id, role: Role): Promise<Membership> {
    const row = await this.client.membership.update({
      where: { id },
      data: { role },
    });
    return toDomainMembership(row);
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.client.membership.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }

  async countOwners(organizationId: Id): Promise<number> {
    return this.client.membership.count({
      where: { organizationId, role: 'owner' },
    });
  }
}
```

- [ ] **Step 3: Barrel + build + commit**

Append to `packages/db-prisma/src/index.ts`:

```ts
export * from './repositories/prisma-membership-repository.js';
```

```bash
pnpm --filter @repo/db-prisma build
git add packages/db-prisma/src
git commit -m "feat(db-prisma): add PrismaMembershipRepository"
```

---

## Task 10: Membership repository contract suite + runner

**Files:**
- Create: `packages/db-prisma/tests/contract/membership-repository.contract.ts`
- Create: `packages/db-prisma/tests/contract/membership-repository.test.ts`

These tests need a User and Organization to exist before creating a Membership (FK constraint). The contract suite seeds them inline.

- [ ] **Step 1: Contract suite**

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  MembershipRepository,
  OrganizationRepository,
  UserRepository,
} from '@repo/core';

export interface MembershipRepositoryTestContext {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

async function seed(ctx: MembershipRepositoryTestContext, suffix = '') {
  const user = await ctx.users.create({
    email: `user${suffix}@example.com`,
    hashedPassword: 'h',
    name: 'U',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org = await ctx.organizations.create({
    name: `Org${suffix}`,
    slug: `org${suffix || '-default'}`,
    isPersonal: false,
  });
  return { user, org };
}

export function describeMembershipRepositoryContract(
  label: string,
  buildContext: () => Promise<MembershipRepositoryTestContext>,
): void {
  describe(`MembershipRepository contract (${label})`, () => {
    let ctx: MembershipRepositoryTestContext;

    beforeEach(async () => {
      if (!ctx) ctx = await buildContext();
      await ctx.reset();
    });

    afterAll(async () => {
      if (ctx) await ctx.teardown();
    });

    it('creates and finds a membership by id and (user, org)', async () => {
      const { user, org } = await seed(ctx);
      const created = await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'owner',
      });
      expect(created.id).toBeTruthy();
      expect((await ctx.memberships.findById(created.id))?.role).toBe('owner');
      expect((await ctx.memberships.findByUserAndOrg(user.id, org.id))?.id).toBe(
        created.id,
      );
    });

    it('returns null when membership is missing', async () => {
      expect(await ctx.memberships.findById('nope')).toBeNull();
      expect(await ctx.memberships.findByUserAndOrg('u', 'o')).toBeNull();
    });

    it('lists memberships by user and by organization', async () => {
      const { user, org } = await seed(ctx, '1');
      const second = await seed(ctx, '2');
      await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'owner',
      });
      await ctx.memberships.create({
        userId: user.id,
        organizationId: second.org.id,
        role: 'member',
      });
      await ctx.memberships.create({
        userId: second.user.id,
        organizationId: org.id,
        role: 'admin',
      });

      const byUser = await ctx.memberships.listByUser(user.id);
      expect(byUser).toHaveLength(2);

      const byOrg = await ctx.memberships.listByOrganization(org.id);
      expect(byOrg).toHaveLength(2);
    });

    it('updates a role', async () => {
      const { user, org } = await seed(ctx);
      const created = await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'member',
      });
      const updated = await ctx.memberships.updateRole(created.id, 'admin');
      expect(updated.role).toBe('admin');
    });

    it('deletes a membership', async () => {
      const { user, org } = await seed(ctx);
      const created = await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'member',
      });
      await ctx.memberships.delete(created.id);
      expect(await ctx.memberships.findById(created.id)).toBeNull();
    });

    it('counts owners per organization', async () => {
      const { user, org } = await seed(ctx, 'a');
      const u2 = await ctx.users.create({
        email: 'u2@example.com',
        hashedPassword: null,
        name: 'U2',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      const u3 = await ctx.users.create({
        email: 'u3@example.com',
        hashedPassword: null,
        name: 'U3',
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      await ctx.memberships.create({
        userId: user.id,
        organizationId: org.id,
        role: 'owner',
      });
      await ctx.memberships.create({
        userId: u2.id,
        organizationId: org.id,
        role: 'owner',
      });
      await ctx.memberships.create({
        userId: u3.id,
        organizationId: org.id,
        role: 'member',
      });
      expect(await ctx.memberships.countOwners(org.id)).toBe(2);
    });
  });
}
```

- [ ] **Step 2: Runner**

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaMembershipRepository } from '../../src/repositories/prisma-membership-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeMembershipRepositoryContract } from './membership-repository.contract.js';

describeMembershipRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    organizations: new PrismaOrganizationRepository(env.client),
    memberships: new PrismaMembershipRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 3: Run + commit**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: all three contract suites pass.

```bash
git add packages/db-prisma/tests/contract
git commit -m "test(db-prisma): add MembershipRepository contract suite and Prisma runner"
```

---

## Task 11: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 5/5 successful (now includes `@repo/db-prisma`).

- [ ] **Step 2: Full db-prisma test run**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: all contract suites pass against real SQLite databases.

- [ ] **Step 3: Confirm `@repo/auth` still works**

```bash
pnpm --filter @repo/auth test
```

Expected: still 138 tests green.

- [ ] **Step 4: Plan complete**

`@repo/db-prisma` exposes:
- `PrismaClient` (re-export)
- `PrismaUserRepository`
- `PrismaOrganizationRepository`
- `PrismaMembershipRepository`

The contract test infrastructure (`buildPrismaTestEnv`, `resetDatabase`, `describeXyzContract`) is in place. Plan 2b (`PrismaSession`, `PrismaApiKey`, `PrismaVerificationToken`, `PrismaUnitOfWork`) can begin.
