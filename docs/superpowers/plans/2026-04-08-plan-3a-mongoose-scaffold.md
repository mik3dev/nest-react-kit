# Plan 3a — Mongoose Driver Scaffold + First 3 Repositories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Relocate the repository contract suites from `@repo/db-prisma` into `@repo/core` (since they describe the domain contract, not a Prisma contract), scaffold `@repo/db-mongoose`, define Mongoose schemas with ULID string `_id`s, set up a contract test infrastructure based on `mongodb-memory-server` (single-node replica set), and implement the first three repositories — `MongooseUserRepository`, `MongooseOrganizationRepository`, `MongooseMembershipRepository` — verified against the shared contract suites.

**Architecture:** `@repo/core` exposes the contract suites via a subpath export `@repo/core/testing` so downstream driver packages can import them without bloating the main bundle. `@repo/db-mongoose` depends on `@repo/core` and `mongoose`. Models use `_id: String` (not `ObjectId`) so IDs are portable with the Prisma driver. Arrays are stored natively (Mongo has first-class array support), no JSON encoding. Tests boot an in-memory Mongo replica set once per test file.

**Tech Stack:** TypeScript 5.6, Vitest, Mongoose 8.x, `mongodb-memory-server`, ulid, `@repo/core`, pnpm workspaces, turbo.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§7 — Mongoose)

**Milestone:** `pnpm --filter @repo/db-mongoose test` runs the User/Organization/Membership contract suites against an in-memory Mongo replica set. `pnpm --filter @repo/db-prisma test` still passes (now importing the relocated suites). `pnpm build` is 6/6 green (`core`, `auth`, `db-prisma`, `db-mongoose`, `api`, `web`).

**Out of scope (Plan 3b):** `MongooseSessionRepository`, `MongooseApiKeyRepository`, `MongooseVerificationTokenRepository`, `MongooseUnitOfWork`.

---

## Task 0: Relocate contract suites into `@repo/core/testing`

The contract suites (`*.contract.ts`) currently live in `packages/db-prisma/tests/contract/`. They describe the behaviour of `@repo/core` repository interfaces — nothing about them is Prisma-specific. Move them to `packages/core/src/testing/contract/` and expose them via a subpath export so `@repo/db-prisma` and `@repo/db-mongoose` both import from `@repo/core/testing`.

**Files:**
- Create: `packages/core/src/testing/contract/user-repository.contract.ts`
- Create: `packages/core/src/testing/contract/organization-repository.contract.ts`
- Create: `packages/core/src/testing/contract/membership-repository.contract.ts`
- Create: `packages/core/src/testing/index.ts`
- Modify: `packages/core/package.json` (add `./testing` subpath export, add `vitest` as a peer dep)
- Modify: `packages/core/tsconfig.json` (include `testing` sources in the build)
- Delete: `packages/db-prisma/tests/contract/user-repository.contract.ts`
- Delete: `packages/db-prisma/tests/contract/organization-repository.contract.ts`
- Delete: `packages/db-prisma/tests/contract/membership-repository.contract.ts`
- Modify: `packages/db-prisma/tests/contract/user-repository.test.ts`
- Modify: `packages/db-prisma/tests/contract/organization-repository.test.ts`
- Modify: `packages/db-prisma/tests/contract/membership-repository.test.ts`

- [ ] **Step 1: Copy the three contract files into `packages/core/src/testing/contract/`**

For each of the three files at `packages/db-prisma/tests/contract/<name>.contract.ts`, copy the file verbatim to `packages/core/src/testing/contract/<name>.contract.ts`. **Do not modify the content** — the imports already reference `@repo/core` types, which remains correct.

- [ ] **Step 2: Create the `testing` barrel**

Create `packages/core/src/testing/index.ts`:

```ts
export * from './contract/user-repository.contract.js';
export * from './contract/organization-repository.contract.js';
export * from './contract/membership-repository.contract.js';
```

- [ ] **Step 3: Expose the subpath export**

Edit `packages/core/package.json` — extend the `exports` map:

```json
{
  "exports": {
    ".": "./src/index.ts",
    "./testing": "./src/testing/index.ts"
  }
}
```

Also add `vitest` to `devDependencies` (if not already present) because the contract files import `describe`/`it`/`expect` from it:

```json
{
  "devDependencies": {
    "typescript": "^5.6.3",
    "vitest": "^2.1.8",
    "@vitest/coverage-v8": "^2.1.8"
  }
}
```

(It probably already is; verify and leave it alone if so.)

- [ ] **Step 4: Include `testing` in the build**

Edit `packages/core/tsconfig.json` — the current `include` should already be `["src/**/*"]`, which already covers `src/testing/**/*`. Leave it. Just make sure `exclude` does not drop anything from `src/testing/`.

- [ ] **Step 5: Delete the old contract suite files**

Remove:
```
packages/db-prisma/tests/contract/user-repository.contract.ts
packages/db-prisma/tests/contract/organization-repository.contract.ts
packages/db-prisma/tests/contract/membership-repository.contract.ts
```

- [ ] **Step 6: Update the three Prisma runner files to import from `@repo/core/testing`**

Edit `packages/db-prisma/tests/contract/user-repository.test.ts`. Replace the import of `describeUserRepositoryContract` so it reads:

```ts
import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { describeUserRepositoryContract } from '@repo/core/testing';

describeUserRepositoryContract('Prisma + SQLite', async () => {
  const env = await buildPrismaTestEnv();
  return {
    users: new PrismaUserRepository(env.client),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

Do the same rewrite for `organization-repository.test.ts` (import `describeOrganizationRepositoryContract`) and `membership-repository.test.ts` (import `describeMembershipRepositoryContract`). All three runners now import exclusively from `@repo/core/testing` and no longer reference the deleted local `.contract.ts` files.

- [ ] **Step 7: Reinstall and verify**

```bash
pnpm install
pnpm --filter @repo/core build
pnpm --filter @repo/db-prisma test
```

Expected: install is a no-op (only `package.json` changed, no new deps). `core` builds. `db-prisma` runs its 3 relocated contract suites against SQLite and still shows 20 tests passing.

If the test runner fails to resolve `@repo/core/testing`, verify that `packages/core/package.json` has the `exports` map exactly as shown in Step 3 and that pnpm install has completed.

- [ ] **Step 8: Commit**

```bash
git add packages/core packages/db-prisma pnpm-lock.yaml
git commit -m "refactor(core): move repository contract suites into @repo/core/testing"
```

---

## Task 1: Scaffold `@repo/db-mongoose` package

**Files:**
- Create: `packages/db-mongoose/package.json`
- Create: `packages/db-mongoose/tsconfig.json`
- Create: `packages/db-mongoose/vitest.config.ts`
- Create: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "@repo/db-mongoose",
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
    "@repo/core": "workspace:*",
    "mongoose": "^8.8.3",
    "ulid": "^2.3.0"
  },
  "devDependencies": {
    "mongodb-memory-server": "^10.1.2",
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
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: 'forks',
    poolOptions: {
      forks: { singleFork: true },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
    },
  },
});
```

Notes on the config:
- `testTimeout` and `hookTimeout` are generous because `mongodb-memory-server` downloads a Mongo binary on first run and spins up a replica set (~3–10s).
- `pool: 'forks'` with `singleFork: true` serialises all test files in a single worker, avoiding port collisions and reducing the number of Mongo instances we start. Each file still starts its own in-memory server inside the single worker.

- [ ] **Step 4: Create barrel stub**

```ts
export {};
```

- [ ] **Step 5: Install + build**

```bash
pnpm install
pnpm --filter @repo/db-mongoose build
```

The first `pnpm install` will download the `mongodb-memory-server` helper package (not the Mongo binary itself — that happens at test time).

- [ ] **Step 6: Commit**

```bash
git add packages/db-mongoose pnpm-lock.yaml
git commit -m "feat(db-mongoose): scaffold @repo/db-mongoose package"
```

---

## Task 2: Define Mongoose schemas

Schemas follow the same shape as the domain entities. Key choices:
- `_id: { type: String, required: true }` — we supply a ULID, not an `ObjectId`.
- `{ timestamps: true }` adds `createdAt`/`updatedAt` automatically for entities that need them (User, Organization).
- For entities where we manage timestamps manually (Session, ApiKey, VerificationToken, Membership) we define them explicitly.
- Arrays and objects are stored natively — no JSON encoding.
- Cross-entity references are strings (no `ObjectId` populate).

**Files:**
- Create: `packages/db-mongoose/src/schemas/user.schema.ts`
- Create: `packages/db-mongoose/src/schemas/organization.schema.ts`
- Create: `packages/db-mongoose/src/schemas/membership.schema.ts`
- Create: `packages/db-mongoose/src/schemas/index.ts`

- [ ] **Step 1: User schema**

Create `packages/db-mongoose/src/schemas/user.schema.ts`:

```ts
import { Schema, model, type Model } from 'mongoose';

export interface UserDoc {
  _id: string;
  email: string;
  hashedPassword: string | null;
  name: string;
  emailVerifiedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    _id: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    hashedPassword: { type: String, default: null },
    name: { type: String, required: true },
    emailVerifiedAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true, _id: false, versionKey: false },
);

export function userModel(connectionName?: string): Model<UserDoc> {
  return model<UserDoc>('User', userSchema, 'users', {
    overwriteModels: true,
  });
}
```

Note: `model(..., { overwriteModels: true })` lets us re-register the model across multiple connections during tests without triggering Mongoose's "model already compiled" error. For production the model is registered once per connection.

- [ ] **Step 2: Organization schema**

Create `packages/db-mongoose/src/schemas/organization.schema.ts`:

```ts
import { Schema, model, type Model } from 'mongoose';

export interface OrganizationDoc {
  _id: string;
  name: string;
  slug: string;
  isPersonal: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<OrganizationDoc>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true, index: true },
    isPersonal: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, _id: false, versionKey: false },
);

export function organizationModel(): Model<OrganizationDoc> {
  return model<OrganizationDoc>('Organization', organizationSchema, 'organizations', {
    overwriteModels: true,
  });
}
```

- [ ] **Step 3: Membership schema**

Create `packages/db-mongoose/src/schemas/membership.schema.ts`:

```ts
import { Schema, model, type Model } from 'mongoose';

export interface MembershipDoc {
  _id: string;
  userId: string;
  organizationId: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: Date;
}

const membershipSchema = new Schema<MembershipDoc>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    organizationId: { type: String, required: true, index: true },
    role: { type: String, required: true, enum: ['owner', 'admin', 'member'] },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

membershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });

export function membershipModel(): Model<MembershipDoc> {
  return model<MembershipDoc>('Membership', membershipSchema, 'memberships', {
    overwriteModels: true,
  });
}
```

- [ ] **Step 4: Barrel**

Create `packages/db-mongoose/src/schemas/index.ts`:

```ts
export * from './user.schema.js';
export * from './organization.schema.js';
export * from './membership.schema.js';
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add User, Organization, Membership schemas"
```

---

## Task 3: Test infrastructure — `buildMongooseTestEnv`

Boots an in-memory Mongo replica set (single node) per test file using `mongodb-memory-server`. Exposes a Mongoose connection, a reset function that drops all collections, and a teardown function that stops the server.

**Files:**
- Create: `packages/db-mongoose/tests/helpers/build-mongoose-test-env.ts`
- Create: `packages/db-mongoose/tests/helpers/reset-database.ts`

- [ ] **Step 1: `reset-database.ts`**

```ts
import type { Connection } from 'mongoose';

/**
 * Drops every collection managed by the schemas. Must be called between
 * tests to keep them isolated.
 */
export async function resetDatabase(connection: Connection): Promise<void> {
  const collections = await connection.db?.listCollections().toArray();
  if (!collections) return;
  for (const { name } of collections) {
    await connection.db?.collection(name).deleteMany({});
  }
}
```

- [ ] **Step 2: `build-mongoose-test-env.ts`**

```ts
import mongoose, { type Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

import { resetDatabase } from './reset-database.js';

export interface MongooseTestEnv {
  connection: Connection;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

/**
 * Boots a single-node Mongo replica set in-memory and opens a Mongoose
 * connection to it. The replica set is required because use cases that
 * rely on transactions need one (Mongo does not support multi-document
 * transactions on standalone servers).
 *
 * Call once per test file (typically in beforeAll). Use `reset` in
 * beforeEach and `teardown` in afterAll.
 */
export async function buildMongooseTestEnv(): Promise<MongooseTestEnv> {
  const server = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = server.getUri();

  const connection = mongoose.createConnection(uri, {
    directConnection: true,
  });
  await connection.asPromise();

  return {
    connection,
    reset: () => resetDatabase(connection),
    teardown: async () => {
      await connection.close();
      await server.stop();
    },
  };
}
```

Note on `mongodb-memory-server`: the first run downloads the Mongo binary to a cache directory (`~/.cache/mongodb-binaries` by default). Subsequent runs are fast. The helper `MongoMemoryReplSet.create` returns a fully-initiated replica set — no manual `rs.initiate()` is needed.

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/tests/helpers
git commit -m "test(db-mongoose): add buildMongooseTestEnv with mongodb-memory-server replica set"
```

---

## Task 4: User mapper + `MongooseUserRepository`

**Files:**
- Create: `packages/db-mongoose/src/mappers/user-mapper.ts`
- Create: `packages/db-mongoose/src/repositories/mongoose-user-repository.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Mapper**

Create `packages/db-mongoose/src/mappers/user-mapper.ts`:

```ts
import type { User } from '@repo/core';
import type { UserDoc } from '../schemas/user.schema.js';

export function toDomainUser(doc: UserDoc): User {
  return {
    id: doc._id,
    email: doc.email,
    hashedPassword: doc.hashedPassword,
    name: doc.name,
    emailVerifiedAt: doc.emailVerifiedAt,
    failedLoginAttempts: doc.failedLoginAttempts,
    lockedUntil: doc.lockedUntil,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
```

- [ ] **Step 2: Repository**

Create `packages/db-mongoose/src/repositories/mongoose-user-repository.ts`:

```ts
import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  UserNotFoundError,
  type Id,
  type User,
  type UserRepository,
} from '@repo/core';

import { userModel, type UserDoc } from '../schemas/user.schema.js';
import { toDomainUser } from '../mappers/user-mapper.js';

export class MongooseUserRepository implements UserRepository {
  private readonly model: Model<UserDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<UserDoc>(
      'User',
      userModel().schema,
      'users',
    );
  }

  async findById(id: Id): Promise<User | null> {
    const doc = await this.model.findById(id).lean<UserDoc | null>();
    return doc ? toDomainUser(doc) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const doc = await this.model
      .findOne({ email: email.toLowerCase() })
      .lean<UserDoc | null>();
    return doc ? toDomainUser(doc) : null;
  }

  async create(
    data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<User> {
    const now = new Date();
    const created = await this.model.create({
      _id: ulid(),
      email: data.email.toLowerCase(),
      hashedPassword: data.hashedPassword,
      name: data.name,
      emailVerifiedAt: data.emailVerifiedAt,
      failedLoginAttempts: data.failedLoginAttempts,
      lockedUntil: data.lockedUntil,
      createdAt: now,
      updatedAt: now,
    });
    return toDomainUser(created.toObject());
  }

  async update(
    id: Id,
    patch: Partial<Omit<User, 'id' | 'createdAt'>>,
  ): Promise<User> {
    const $set: Record<string, unknown> = {};
    if (patch.email !== undefined) $set.email = patch.email.toLowerCase();
    if (patch.hashedPassword !== undefined) $set.hashedPassword = patch.hashedPassword;
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.emailVerifiedAt !== undefined) $set.emailVerifiedAt = patch.emailVerifiedAt;
    if (patch.failedLoginAttempts !== undefined) $set.failedLoginAttempts = patch.failedLoginAttempts;
    if (patch.lockedUntil !== undefined) $set.lockedUntil = patch.lockedUntil;

    const doc = await this.model
      .findByIdAndUpdate(id, { $set }, { new: true, timestamps: true })
      .lean<UserDoc | null>();

    if (!doc) throw new UserNotFoundError();
    return toDomainUser(doc);
  }

  async incrementFailedAttempts(id: Id): Promise<number> {
    const doc = await this.model
      .findByIdAndUpdate(
        id,
        { $inc: { failedLoginAttempts: 1 } },
        { new: true, timestamps: true },
      )
      .lean<UserDoc | null>();
    if (!doc) throw new UserNotFoundError();
    return doc.failedLoginAttempts;
  }

  async resetFailedAttempts(id: Id): Promise<void> {
    const doc = await this.model
      .findByIdAndUpdate(
        id,
        { $set: { failedLoginAttempts: 0, lockedUntil: null } },
        { new: true, timestamps: true },
      )
      .lean<UserDoc | null>();
    if (!doc) throw new UserNotFoundError();
  }
}
```

- [ ] **Step 3: Update barrel**

Replace `packages/db-mongoose/src/index.ts` with:

```ts
export * from './schemas/index.js';
export * from './repositories/mongoose-user-repository.js';
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add MongooseUserRepository"
```

---

## Task 5: User repository runner (reusing `@repo/core/testing`)

**Files:**
- Create: `packages/db-mongoose/tests/contract/user-repository.test.ts`

- [ ] **Step 1: Runner**

```ts
import { describeUserRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeUserRepositoryContract('Mongoose + in-memory replica set', async () => {
  const env = await buildMongooseTestEnv();
  return {
    users: new MongooseUserRepository(env.connection),
    reset: env.reset,
    teardown: env.teardown,
  };
});
```

- [ ] **Step 2: Run the tests**

```bash
pnpm --filter @repo/db-mongoose test
```

Expected: the 8 user contract tests pass under "UserRepository contract (Mongoose + in-memory replica set)".

First run will take longer (maybe 30–60s) because `mongodb-memory-server` downloads the Mongo binary. Subsequent runs are fast.

If the download stalls or fails, the subagent should report BLOCKED rather than silently retrying.

- [ ] **Step 3: Commit**

```bash
git add packages/db-mongoose/tests/contract
git commit -m "test(db-mongoose): add UserRepository contract runner against in-memory Mongo"
```

---

## Task 6: Organization mapper + `MongooseOrganizationRepository`

**Files:**
- Create: `packages/db-mongoose/src/mappers/organization-mapper.ts`
- Create: `packages/db-mongoose/src/repositories/mongoose-organization-repository.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type { Organization } from '@repo/core';
import type { OrganizationDoc } from '../schemas/organization.schema.js';

export function toDomainOrganization(doc: OrganizationDoc): Organization {
  return {
    id: doc._id,
    name: doc.name,
    slug: doc.slug,
    isPersonal: doc.isPersonal,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
```

- [ ] **Step 2: Repository**

```ts
import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  OrganizationNotFoundError,
  type Id,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';

import {
  organizationModel,
  type OrganizationDoc,
} from '../schemas/organization.schema.js';
import { toDomainOrganization } from '../mappers/organization-mapper.js';

export class MongooseOrganizationRepository implements OrganizationRepository {
  private readonly model: Model<OrganizationDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<OrganizationDoc>(
      'Organization',
      organizationModel().schema,
      'organizations',
    );
  }

  async findById(id: Id): Promise<Organization | null> {
    const doc = await this.model.findById(id).lean<OrganizationDoc | null>();
    return doc ? toDomainOrganization(doc) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const doc = await this.model.findOne({ slug }).lean<OrganizationDoc | null>();
    return doc ? toDomainOrganization(doc) : null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    const now = new Date();
    const created = await this.model.create({
      _id: ulid(),
      name: data.name,
      slug: data.slug,
      isPersonal: data.isPersonal,
      createdAt: now,
      updatedAt: now,
    });
    return toDomainOrganization(created.toObject());
  }

  async update(
    id: Id,
    patch: Partial<Omit<Organization, 'id' | 'createdAt'>>,
  ): Promise<Organization> {
    const $set: Record<string, unknown> = {};
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.slug !== undefined) $set.slug = patch.slug;
    if (patch.isPersonal !== undefined) $set.isPersonal = patch.isPersonal;

    const doc = await this.model
      .findByIdAndUpdate(id, { $set }, { new: true, timestamps: true })
      .lean<OrganizationDoc | null>();

    if (!doc) throw new OrganizationNotFoundError();
    return toDomainOrganization(doc);
  }

  async delete(id: Id): Promise<void> {
    await this.model.deleteOne({ _id: id });
  }
}
```

- [ ] **Step 3: Barrel + build + commit**

Append to `packages/db-mongoose/src/index.ts`:

```ts
export * from './repositories/mongoose-organization-repository.js';
```

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add MongooseOrganizationRepository"
```

---

## Task 7: Organization repository runner

**Files:**
- Create: `packages/db-mongoose/tests/contract/organization-repository.test.ts`

- [ ] **Step 1: Runner**

```ts
import { describeOrganizationRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';

describeOrganizationRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      organizations: new MongooseOrganizationRepository(env.connection),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
```

- [ ] **Step 2: Run + commit**

```bash
pnpm --filter @repo/db-mongoose test
git add packages/db-mongoose/tests/contract
git commit -m "test(db-mongoose): add OrganizationRepository contract runner"
```

---

## Task 8: Membership mapper + `MongooseMembershipRepository`

**Files:**
- Create: `packages/db-mongoose/src/mappers/membership-mapper.ts`
- Create: `packages/db-mongoose/src/repositories/mongoose-membership-repository.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Mapper**

```ts
import type { Membership, Role } from '@repo/core';
import type { MembershipDoc } from '../schemas/membership.schema.js';

export function toDomainMembership(doc: MembershipDoc): Membership {
  return {
    id: doc._id,
    userId: doc.userId,
    organizationId: doc.organizationId,
    role: doc.role as Role,
    createdAt: doc.createdAt,
  };
}
```

- [ ] **Step 2: Repository**

```ts
import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  type Id,
  type Membership,
  type MembershipRepository,
  type Role,
} from '@repo/core';

import {
  membershipModel,
  type MembershipDoc,
} from '../schemas/membership.schema.js';
import { toDomainMembership } from '../mappers/membership-mapper.js';

export class MongooseMembershipRepository implements MembershipRepository {
  private readonly model: Model<MembershipDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<MembershipDoc>(
      'Membership',
      membershipModel().schema,
      'memberships',
    );
  }

  async findById(id: Id): Promise<Membership | null> {
    const doc = await this.model.findById(id).lean<MembershipDoc | null>();
    return doc ? toDomainMembership(doc) : null;
  }

  async findByUserAndOrg(
    userId: Id,
    organizationId: Id,
  ): Promise<Membership | null> {
    const doc = await this.model
      .findOne({ userId, organizationId })
      .lean<MembershipDoc | null>();
    return doc ? toDomainMembership(doc) : null;
  }

  async listByUser(userId: Id): Promise<Membership[]> {
    const docs = await this.model.find({ userId }).lean<MembershipDoc[]>();
    return docs.map(toDomainMembership);
  }

  async listByOrganization(organizationId: Id): Promise<Membership[]> {
    const docs = await this.model
      .find({ organizationId })
      .lean<MembershipDoc[]>();
    return docs.map(toDomainMembership);
  }

  async create(
    data: Omit<Membership, 'id' | 'createdAt'>,
  ): Promise<Membership> {
    const created = await this.model.create({
      _id: ulid(),
      userId: data.userId,
      organizationId: data.organizationId,
      role: data.role,
      createdAt: new Date(),
    });
    return toDomainMembership(created.toObject());
  }

  async updateRole(id: Id, role: Role): Promise<Membership> {
    const doc = await this.model
      .findByIdAndUpdate(id, { $set: { role } }, { new: true })
      .lean<MembershipDoc | null>();
    if (!doc) throw new Error(`Membership ${id} not found`);
    return toDomainMembership(doc);
  }

  async delete(id: Id): Promise<void> {
    await this.model.deleteOne({ _id: id });
  }

  async countOwners(organizationId: Id): Promise<number> {
    return this.model.countDocuments({ organizationId, role: 'owner' });
  }
}
```

- [ ] **Step 3: Barrel + build + commit**

Append to `packages/db-mongoose/src/index.ts`:

```ts
export * from './repositories/mongoose-membership-repository.js';
```

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add MongooseMembershipRepository"
```

---

## Task 9: Membership repository runner

**Files:**
- Create: `packages/db-mongoose/tests/contract/membership-repository.test.ts`

- [ ] **Step 1: Runner**

```ts
import { describeMembershipRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseMembershipRepository } from '../../src/repositories/mongoose-membership-repository.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeMembershipRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      organizations: new MongooseOrganizationRepository(env.connection),
      memberships: new MongooseMembershipRepository(env.connection),
      reset: env.reset,
      teardown: env.teardown,
    };
  },
);
```

- [ ] **Step 2: Run + commit**

```bash
pnpm --filter @repo/db-mongoose test
```

Expected: all 3 contract suites pass against in-memory Mongo.

```bash
git add packages/db-mongoose/tests/contract
git commit -m "test(db-mongoose): add MembershipRepository contract runner"
```

---

## Task 10: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 6/6 successful (includes `@repo/db-mongoose`).

- [ ] **Step 2: Full db-mongoose test run**

```bash
pnpm --filter @repo/db-mongoose test
```

Expected: 20 tests pass (same contract suites `@repo/db-prisma` runs, just with a Mongoose backend).

- [ ] **Step 3: Full db-prisma test run (regression)**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: still 46 tests green (all Plan 2 tests) after the contract suite relocation.

- [ ] **Step 4: `@repo/auth` regression check**

```bash
pnpm --filter @repo/auth test
```

Expected: still 138 tests green.

- [ ] **Step 5: Plan complete**

`@repo/db-mongoose` has the first three repositories (User, Organization, Membership) passing the shared contract suites against a real in-memory Mongo replica set. Plan 3b adds the remaining three repositories and `MongooseUnitOfWork`.
