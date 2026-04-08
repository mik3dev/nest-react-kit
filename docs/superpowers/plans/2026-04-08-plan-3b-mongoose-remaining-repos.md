# Plan 3b — Mongoose Remaining Repositories + UnitOfWork Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the Mongoose driver. First, relocate the remaining three contract suites (Session, ApiKey, VerificationToken) from `@repo/db-prisma` into `@repo/core/testing`. Then implement `MongooseSessionRepository`, `MongooseApiKeyRepository`, `MongooseVerificationTokenRepository`, and `MongooseUnitOfWork` (using `session.withTransaction`), each covered by the shared contract suites.

**Architecture:** Same pattern as Plan 3a. Mongoose schemas with string `_id` (ULID), arrays and objects stored natively (no JSON encoding — Mongo has first-class support). Repositories obtain their model via `connection.model(...)` in the constructor so each test file's connection gets its own registration. `MongooseUnitOfWork` opens a Mongo session, wraps the callback in `session.withTransaction`, returns the result. Same deferred-propagation caveat as `PrismaUnitOfWork` — cross-repo ctx passing is resolved when `apps/api` wires the use cases.

**Tech Stack:** TypeScript 5.6, Vitest, Mongoose 8.x, `mongodb-memory-server`, `@repo/core`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§7)

**Milestone:** `pnpm --filter @repo/db-mongoose test` runs all six contract suites plus `MongooseUnitOfWork` tests against in-memory Mongo. `pnpm --filter @repo/db-prisma test` still passes. `pnpm build` is 6/6. After this plan the Mongoose driver is feature-complete and the boilerplate supports switching drivers via an environment variable (to be wired in Plan 4, `apps/api`).

---

## Starting state

- `@repo/db-mongoose` has User, Organization, Membership repositories + contract runners (Plan 3a) — 20 tests passing.
- `@repo/core/testing` exposes 3 contract suites (User, Organization, Membership).
- `@repo/db-prisma` has all 6 repository contract files: the first 3 (User/Organization/Membership) import from `@repo/core/testing`, but the last 3 (Session/ApiKey/VerificationToken) still live locally in `packages/db-prisma/tests/contract/*.contract.ts`.
- `@repo/db-prisma` has 46 tests passing. `@repo/auth` has 138 passing. Monorepo builds 6/6.

---

## Task 0: Relocate the remaining 3 contract suites into `@repo/core/testing`

**Files:**
- Create: `packages/core/src/testing/contract/session-repository.contract.ts`
- Create: `packages/core/src/testing/contract/api-key-repository.contract.ts`
- Create: `packages/core/src/testing/contract/verification-token-repository.contract.ts`
- Modify: `packages/core/src/testing/index.ts`
- Delete: `packages/db-prisma/tests/contract/session-repository.contract.ts`
- Delete: `packages/db-prisma/tests/contract/api-key-repository.contract.ts`
- Delete: `packages/db-prisma/tests/contract/verification-token-repository.contract.ts`
- Modify: `packages/db-prisma/tests/contract/session-repository.test.ts`
- Modify: `packages/db-prisma/tests/contract/api-key-repository.test.ts`
- Modify: `packages/db-prisma/tests/contract/verification-token-repository.test.ts`

- [ ] **Step 1: Copy the three contract files**

For each of the three files at `packages/db-prisma/tests/contract/<name>.contract.ts`, copy the file verbatim to `packages/core/src/testing/contract/<name>.contract.ts`. Do not modify content.

- [ ] **Step 2: Update the `testing` barrel**

Edit `packages/core/src/testing/index.ts` to also export the three new contract files:

```ts
export * from './contract/user-repository.contract.js';
export * from './contract/organization-repository.contract.js';
export * from './contract/membership-repository.contract.js';
export * from './contract/session-repository.contract.js';
export * from './contract/api-key-repository.contract.js';
export * from './contract/verification-token-repository.contract.js';
```

- [ ] **Step 3: Delete the old contract suite files from db-prisma**

```
packages/db-prisma/tests/contract/session-repository.contract.ts
packages/db-prisma/tests/contract/api-key-repository.contract.ts
packages/db-prisma/tests/contract/verification-token-repository.contract.ts
```

- [ ] **Step 4: Update the three Prisma runner files**

Edit `packages/db-prisma/tests/contract/session-repository.test.ts` — change the import so it reads exactly:

```ts
import { describeSessionRepositoryContract } from '@repo/core/testing';

import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaSessionRepository } from '../../src/repositories/prisma-session-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';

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

Edit `packages/db-prisma/tests/contract/api-key-repository.test.ts`:

```ts
import { describeApiKeyRepositoryContract } from '@repo/core/testing';

import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaApiKeyRepository } from '../../src/repositories/prisma-api-key-repository.js';
import { PrismaOrganizationRepository } from '../../src/repositories/prisma-organization-repository.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';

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

Edit `packages/db-prisma/tests/contract/verification-token-repository.test.ts`:

```ts
import { describeVerificationTokenRepositoryContract } from '@repo/core/testing';

import { buildPrismaTestEnv } from '../helpers/build-prisma-test-env.js';
import { PrismaUserRepository } from '../../src/repositories/prisma-user-repository.js';
import { PrismaVerificationTokenRepository } from '../../src/repositories/prisma-verification-token-repository.js';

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

- [ ] **Step 5: Build core + verify Prisma regression**

```bash
pnpm install
pnpm --filter @repo/core build
pnpm --filter @repo/db-prisma test
```

Expected: install is a no-op, core builds, Prisma still shows 46 tests passing.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/testing packages/db-prisma/tests/contract
git commit -m "refactor(core): relocate Session, ApiKey, VerificationToken contract suites to @repo/core/testing"
```

---

## Task 1: Session schema + mapper + `MongooseSessionRepository`

**Files:**
- Create: `packages/db-mongoose/src/schemas/session.schema.ts`
- Create: `packages/db-mongoose/src/mappers/session-mapper.ts`
- Create: `packages/db-mongoose/src/repositories/mongoose-session-repository.ts`
- Modify: `packages/db-mongoose/src/schemas/index.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Schema**

Create `packages/db-mongoose/src/schemas/session.schema.ts`:

```ts
import { Schema, model, type Model } from 'mongoose';

export interface SessionDoc {
  _id: string;
  userId: string;
  currentOrganizationId: string;
  hashedRefreshToken: string;
  userAgent: string | null;
  ip: string | null;
  expiresAt: Date;
  createdAt: Date;
  lastUsedAt: Date;
}

const sessionSchema = new Schema<SessionDoc>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    currentOrganizationId: { type: String, required: true },
    hashedRefreshToken: { type: String, required: true },
    userAgent: { type: String, default: null },
    ip: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastUsedAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

export function sessionModel(): Model<SessionDoc> {
  return model<SessionDoc>('Session', sessionSchema, 'sessions', {
    overwriteModels: true,
  });
}
```

- [ ] **Step 2: Mapper**

Create `packages/db-mongoose/src/mappers/session-mapper.ts`:

```ts
import type { Session } from '@repo/core';
import type { SessionDoc } from '../schemas/session.schema.js';

export function toDomainSession(doc: SessionDoc): Session {
  return {
    id: doc._id,
    userId: doc.userId,
    currentOrganizationId: doc.currentOrganizationId,
    hashedRefreshToken: doc.hashedRefreshToken,
    userAgent: doc.userAgent,
    ip: doc.ip,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    lastUsedAt: doc.lastUsedAt,
  };
}
```

- [ ] **Step 3: Repository**

Create `packages/db-mongoose/src/repositories/mongoose-session-repository.ts`:

```ts
import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  SessionNotFoundError,
  type Id,
  type Session,
  type SessionRepository,
} from '@repo/core';

import { sessionModel, type SessionDoc } from '../schemas/session.schema.js';
import { toDomainSession } from '../mappers/session-mapper.js';

export class MongooseSessionRepository implements SessionRepository {
  private readonly model: Model<SessionDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<SessionDoc>(
      'Session',
      sessionModel().schema,
      'sessions',
    );
  }

  async findById(id: Id): Promise<Session | null> {
    const doc = await this.model.findById(id).lean<SessionDoc | null>();
    return doc ? toDomainSession(doc) : null;
  }

  async create(
    data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<Session> {
    const now = new Date();
    const created = await this.model.create({
      _id: ulid(),
      userId: data.userId,
      currentOrganizationId: data.currentOrganizationId,
      hashedRefreshToken: data.hashedRefreshToken,
      userAgent: data.userAgent,
      ip: data.ip,
      expiresAt: data.expiresAt,
      createdAt: now,
      lastUsedAt: now,
    });
    return toDomainSession(created.toObject());
  }

  async update(
    id: Id,
    patch: Partial<Omit<Session, 'id' | 'createdAt'>>,
  ): Promise<Session> {
    const $set: Record<string, unknown> = {};
    if (patch.userId !== undefined) $set.userId = patch.userId;
    if (patch.currentOrganizationId !== undefined) {
      $set.currentOrganizationId = patch.currentOrganizationId;
    }
    if (patch.hashedRefreshToken !== undefined) {
      $set.hashedRefreshToken = patch.hashedRefreshToken;
    }
    if (patch.userAgent !== undefined) $set.userAgent = patch.userAgent;
    if (patch.ip !== undefined) $set.ip = patch.ip;
    if (patch.expiresAt !== undefined) $set.expiresAt = patch.expiresAt;
    if (patch.lastUsedAt !== undefined) $set.lastUsedAt = patch.lastUsedAt;

    const doc = await this.model
      .findByIdAndUpdate(id, { $set }, { new: true })
      .lean<SessionDoc | null>();

    if (!doc) throw new SessionNotFoundError();
    return toDomainSession(doc);
  }

  async touch(id: Id): Promise<void> {
    const doc = await this.model
      .findByIdAndUpdate(id, { $set: { lastUsedAt: new Date() } }, { new: true })
      .lean<SessionDoc | null>();
    if (!doc) throw new SessionNotFoundError();
  }

  async delete(id: Id): Promise<void> {
    await this.model.deleteOne({ _id: id });
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.model.deleteMany({ userId });
  }

  async listByUser(userId: Id): Promise<Session[]> {
    const docs = await this.model.find({ userId }).lean<SessionDoc[]>();
    return docs.map(toDomainSession);
  }
}
```

- [ ] **Step 4: Update barrels**

Append to `packages/db-mongoose/src/schemas/index.ts`:

```ts
export * from './session.schema.js';
```

Append to `packages/db-mongoose/src/index.ts`:

```ts
export * from './repositories/mongoose-session-repository.js';
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add MongooseSessionRepository"
```

---

## Task 2: Session repository runner

**Files:**
- Create: `packages/db-mongoose/tests/contract/session-repository.test.ts`

- [ ] **Step 1: Runner**

```ts
import { describeSessionRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseSessionRepository } from '../../src/repositories/mongoose-session-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeSessionRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      sessions: new MongooseSessionRepository(env.connection),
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

Expected: the 8 session contract tests pass on top of the existing 20.

```bash
git add packages/db-mongoose/tests/contract
git commit -m "test(db-mongoose): add SessionRepository contract runner"
```

---

## Task 3: ApiKey schema + mapper + `MongooseApiKeyRepository`

Mongoose stores arrays natively — `scopes` and `ipAllowlist` are plain `[String]` fields, no JSON encoding.

**Files:**
- Create: `packages/db-mongoose/src/schemas/api-key.schema.ts`
- Create: `packages/db-mongoose/src/mappers/api-key-mapper.ts`
- Create: `packages/db-mongoose/src/repositories/mongoose-api-key-repository.ts`
- Modify: `packages/db-mongoose/src/schemas/index.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Schema**

Create `packages/db-mongoose/src/schemas/api-key.schema.ts`:

```ts
import { Schema, model, type Model } from 'mongoose';

export interface ApiKeyDoc {
  _id: string;
  organizationId: string;
  createdByUserId: string;
  name: string;
  prefix: string;
  hashedSecret: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

const apiKeySchema = new Schema<ApiKeyDoc>(
  {
    _id: { type: String, required: true },
    organizationId: { type: String, required: true, index: true },
    createdByUserId: { type: String, required: true },
    name: { type: String, required: true },
    prefix: { type: String, required: true, unique: true, index: true },
    hashedSecret: { type: String, required: true },
    scopes: { type: [String], required: true, default: [] },
    ipAllowlist: { type: [String], required: true, default: [] },
    expiresAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

export function apiKeyModel(): Model<ApiKeyDoc> {
  return model<ApiKeyDoc>('ApiKey', apiKeySchema, 'apiKeys', {
    overwriteModels: true,
  });
}
```

- [ ] **Step 2: Mapper**

Create `packages/db-mongoose/src/mappers/api-key-mapper.ts`:

```ts
import type { ApiKey } from '@repo/core';
import type { ApiKeyDoc } from '../schemas/api-key.schema.js';

export function toDomainApiKey(doc: ApiKeyDoc): ApiKey {
  return {
    id: doc._id,
    organizationId: doc.organizationId,
    createdByUserId: doc.createdByUserId,
    name: doc.name,
    prefix: doc.prefix,
    hashedSecret: doc.hashedSecret,
    scopes: [...doc.scopes],
    ipAllowlist: [...doc.ipAllowlist],
    expiresAt: doc.expiresAt,
    lastUsedAt: doc.lastUsedAt,
    revokedAt: doc.revokedAt,
    createdAt: doc.createdAt,
  };
}
```

- [ ] **Step 3: Repository**

Create `packages/db-mongoose/src/repositories/mongoose-api-key-repository.ts`:

```ts
import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  type ApiKey,
  type ApiKeyRepository,
  type Id,
} from '@repo/core';

import { apiKeyModel, type ApiKeyDoc } from '../schemas/api-key.schema.js';
import { toDomainApiKey } from '../mappers/api-key-mapper.js';

export class MongooseApiKeyRepository implements ApiKeyRepository {
  private readonly model: Model<ApiKeyDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<ApiKeyDoc>(
      'ApiKey',
      apiKeyModel().schema,
      'apiKeys',
    );
  }

  async findById(id: Id): Promise<ApiKey | null> {
    const doc = await this.model.findById(id).lean<ApiKeyDoc | null>();
    return doc ? toDomainApiKey(doc) : null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    const doc = await this.model.findOne({ prefix }).lean<ApiKeyDoc | null>();
    return doc ? toDomainApiKey(doc) : null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    const docs = await this.model
      .find({ organizationId })
      .lean<ApiKeyDoc[]>();
    return docs.map(toDomainApiKey);
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    const created = await this.model.create({
      _id: ulid(),
      organizationId: data.organizationId,
      createdByUserId: data.createdByUserId,
      name: data.name,
      prefix: data.prefix,
      hashedSecret: data.hashedSecret,
      scopes: [...data.scopes],
      ipAllowlist: [...data.ipAllowlist],
      expiresAt: data.expiresAt,
      createdAt: new Date(),
    });
    return toDomainApiKey(created.toObject());
  }

  async touch(id: Id): Promise<void> {
    await this.model.findByIdAndUpdate(id, { $set: { lastUsedAt: new Date() } });
  }

  async revoke(id: Id): Promise<void> {
    await this.model.findByIdAndUpdate(id, { $set: { revokedAt: new Date() } });
  }
}
```

- [ ] **Step 4: Update barrels**

Append to `packages/db-mongoose/src/schemas/index.ts`:

```ts
export * from './api-key.schema.js';
```

Append to `packages/db-mongoose/src/index.ts`:

```ts
export * from './repositories/mongoose-api-key-repository.js';
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add MongooseApiKeyRepository"
```

---

## Task 4: ApiKey repository runner

**Files:**
- Create: `packages/db-mongoose/tests/contract/api-key-repository.test.ts`

- [ ] **Step 1: Runner**

```ts
import { describeApiKeyRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseApiKeyRepository } from '../../src/repositories/mongoose-api-key-repository.js';
import { MongooseOrganizationRepository } from '../../src/repositories/mongoose-organization-repository.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';

describeApiKeyRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      organizations: new MongooseOrganizationRepository(env.connection),
      apiKeys: new MongooseApiKeyRepository(env.connection),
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

```bash
git add packages/db-mongoose/tests/contract
git commit -m "test(db-mongoose): add ApiKeyRepository contract runner"
```

---

## Task 5: VerificationToken schema + mapper + `MongooseVerificationTokenRepository`

Mongoose stores `metadata` natively as a `Mixed` type (a plain object). No JSON encoding.

**Files:**
- Create: `packages/db-mongoose/src/schemas/verification-token.schema.ts`
- Create: `packages/db-mongoose/src/mappers/verification-token-mapper.ts`
- Create: `packages/db-mongoose/src/repositories/mongoose-verification-token-repository.ts`
- Modify: `packages/db-mongoose/src/schemas/index.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Schema**

Create `packages/db-mongoose/src/schemas/verification-token.schema.ts`:

```ts
import { Schema, model, type Model } from 'mongoose';

export type VerificationPurposeValue =
  | 'email_verification'
  | 'password_reset'
  | 'magic_link'
  | 'organization_invitation';

export interface VerificationTokenDoc {
  _id: string;
  purpose: VerificationPurposeValue;
  hashedToken: string;
  userId: string | null;
  email: string | null;
  organizationId: string | null;
  metadata: Record<string, unknown>;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

const verificationTokenSchema = new Schema<VerificationTokenDoc>(
  {
    _id: { type: String, required: true },
    purpose: {
      type: String,
      required: true,
      enum: [
        'email_verification',
        'password_reset',
        'magic_link',
        'organization_invitation',
      ],
    },
    hashedToken: { type: String, required: true, unique: true, index: true },
    userId: { type: String, default: null, index: true },
    email: { type: String, default: null },
    organizationId: { type: String, default: null },
    metadata: { type: Schema.Types.Mixed, required: true, default: {} },
    expiresAt: { type: Date, required: true, index: true },
    consumedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false, minimize: false },
);

export function verificationTokenModel(): Model<VerificationTokenDoc> {
  return model<VerificationTokenDoc>(
    'VerificationToken',
    verificationTokenSchema,
    'verificationTokens',
    { overwriteModels: true },
  );
}
```

The `minimize: false` option is critical — it tells Mongoose NOT to drop empty objects, so an empty `metadata: {}` is persisted as `{}` instead of being removed entirely.

- [ ] **Step 2: Mapper**

Create `packages/db-mongoose/src/mappers/verification-token-mapper.ts`:

```ts
import type { VerificationPurpose, VerificationToken } from '@repo/core';
import type { VerificationTokenDoc } from '../schemas/verification-token.schema.js';

export function toDomainVerificationToken(
  doc: VerificationTokenDoc,
): VerificationToken {
  return {
    id: doc._id,
    purpose: doc.purpose as VerificationPurpose,
    hashedToken: doc.hashedToken,
    userId: doc.userId,
    email: doc.email,
    organizationId: doc.organizationId,
    metadata: { ...(doc.metadata ?? {}) },
    expiresAt: doc.expiresAt,
    consumedAt: doc.consumedAt,
    createdAt: doc.createdAt,
  };
}
```

- [ ] **Step 3: Repository**

Create `packages/db-mongoose/src/repositories/mongoose-verification-token-repository.ts`:

```ts
import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  type Id,
  type VerificationPurpose,
  type VerificationToken,
  type VerificationTokenRepository,
} from '@repo/core';

import {
  verificationTokenModel,
  type VerificationTokenDoc,
} from '../schemas/verification-token.schema.js';
import { toDomainVerificationToken } from '../mappers/verification-token-mapper.js';

export class MongooseVerificationTokenRepository
  implements VerificationTokenRepository
{
  private readonly model: Model<VerificationTokenDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<VerificationTokenDoc>(
      'VerificationToken',
      verificationTokenModel().schema,
      'verificationTokens',
    );
  }

  async findById(id: Id): Promise<VerificationToken | null> {
    const doc = await this.model
      .findById(id)
      .lean<VerificationTokenDoc | null>();
    return doc ? toDomainVerificationToken(doc) : null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    const doc = await this.model
      .findOne({ hashedToken: hash })
      .lean<VerificationTokenDoc | null>();
    return doc ? toDomainVerificationToken(doc) : null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt'>,
  ): Promise<VerificationToken> {
    const created = await this.model.create({
      _id: ulid(),
      purpose: data.purpose,
      hashedToken: data.hashedToken,
      userId: data.userId,
      email: data.email,
      organizationId: data.organizationId,
      metadata: { ...data.metadata },
      expiresAt: data.expiresAt,
      createdAt: new Date(),
    });
    return toDomainVerificationToken(created.toObject());
  }

  async consume(id: Id): Promise<void> {
    await this.model.findByIdAndUpdate(id, {
      $set: { consumedAt: new Date() },
    });
  }

  async deleteExpired(): Promise<number> {
    const result = await this.model.deleteMany({
      expiresAt: { $lte: new Date() },
    });
    return result.deletedCount ?? 0;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    await this.model.deleteMany({
      userId,
      purpose,
      consumedAt: null,
    });
  }
}
```

- [ ] **Step 4: Update barrels**

Append to `packages/db-mongoose/src/schemas/index.ts`:

```ts
export * from './verification-token.schema.js';
```

Append to `packages/db-mongoose/src/index.ts`:

```ts
export * from './repositories/mongoose-verification-token-repository.js';
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src
git commit -m "feat(db-mongoose): add MongooseVerificationTokenRepository"
```

---

## Task 6: VerificationToken repository runner

**Files:**
- Create: `packages/db-mongoose/tests/contract/verification-token-repository.test.ts`

- [ ] **Step 1: Runner**

```ts
import { describeVerificationTokenRepositoryContract } from '@repo/core/testing';

import { buildMongooseTestEnv } from '../helpers/build-mongoose-test-env.js';
import { MongooseUserRepository } from '../../src/repositories/mongoose-user-repository.js';
import { MongooseVerificationTokenRepository } from '../../src/repositories/mongoose-verification-token-repository.js';

describeVerificationTokenRepositoryContract(
  'Mongoose + in-memory replica set',
  async () => {
    const env = await buildMongooseTestEnv();
    return {
      users: new MongooseUserRepository(env.connection),
      verificationTokens: new MongooseVerificationTokenRepository(env.connection),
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

```bash
git add packages/db-mongoose/tests/contract
git commit -m "test(db-mongoose): add VerificationTokenRepository contract runner"
```

---

## Task 7: `MongooseUnitOfWork` + tests

Same minimal contract as `PrismaUnitOfWork`: run the callback inside a Mongo transaction, return its result, propagate errors. Uses `session.withTransaction` on a Mongoose session obtained from the connection.

**Files:**
- Create: `packages/db-mongoose/src/mongoose-unit-of-work.ts`
- Create: `packages/db-mongoose/tests/unit-of-work.test.ts`
- Modify: `packages/db-mongoose/src/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/db-mongoose/tests/unit-of-work.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  buildMongooseTestEnv,
  type MongooseTestEnv,
} from './helpers/build-mongoose-test-env.js';
import { MongooseUnitOfWork } from '../src/mongoose-unit-of-work.js';

describe('MongooseUnitOfWork', () => {
  let env: MongooseTestEnv;
  let uow: MongooseUnitOfWork;

  beforeAll(async () => {
    env = await buildMongooseTestEnv();
    uow = new MongooseUnitOfWork(env.connection);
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

  it('propagates errors thrown inside the callback', async () => {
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

```bash
pnpm --filter @repo/db-mongoose test
```

Expected: FAIL — cannot resolve `mongoose-unit-of-work.js`.

- [ ] **Step 3: Implement**

Create `packages/db-mongoose/src/mongoose-unit-of-work.ts`:

```ts
import type { Connection } from 'mongoose';

import type { TransactionContext, UnitOfWork } from '@repo/core';

/**
 * Wraps `session.withTransaction` with the domain `UnitOfWork` contract.
 *
 * Note: repositories instantiated against the base connection will NOT
 * automatically run inside this session. Cross-repo transactional
 * propagation requires repositories to accept a `ClientSession` at call
 * time — that refactor is deferred until `apps/api` wires the use cases.
 * The contract tested here is: the work callback runs, returns its result,
 * and thrown errors propagate.
 */
export class MongooseUnitOfWork implements UnitOfWork {
  constructor(private readonly connection: Connection) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let captured: T | undefined;
      let captureSet = false;
      await session.withTransaction(async () => {
        captured = await work({ _tag: 'TransactionContext' });
        captureSet = true;
      });
      if (!captureSet) {
        throw new Error('MongooseUnitOfWork: work callback did not complete');
      }
      return captured as T;
    } finally {
      await session.endSession();
    }
  }
}
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/db-mongoose test
```

Expected: all tests pass including the 3 new `MongooseUnitOfWork` tests.

- [ ] **Step 5: Update barrel**

Append to `packages/db-mongoose/src/index.ts`:

```ts
export * from './mongoose-unit-of-work.js';
```

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/db-mongoose build
git add packages/db-mongoose/src/mongoose-unit-of-work.ts \
        packages/db-mongoose/src/index.ts \
        packages/db-mongoose/tests/unit-of-work.test.ts
git commit -m "feat(db-mongoose): add MongooseUnitOfWork wrapping session.withTransaction"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 6/6 successful.

- [ ] **Step 2: Full db-mongoose test run**

```bash
pnpm --filter @repo/db-mongoose test
```

Expected: all 6 contract suites pass + UnitOfWork tests. Same test count as `@repo/db-prisma` in Plan 2b (~46 tests from the suites, plus 3 UoW = ~49).

- [ ] **Step 3: Full db-prisma regression**

```bash
pnpm --filter @repo/db-prisma test
```

Expected: still 46 tests green after the Task 0 relocation.

- [ ] **Step 4: `@repo/auth` regression**

```bash
pnpm --filter @repo/auth test
```

Expected: still 138 tests green.

- [ ] **Step 5: Verify the Mongoose barrel exports**

```bash
node --input-type=module --eval "import * as m from '@repo/db-mongoose'; console.log(Object.keys(m).filter(k => !k.startsWith('_')).sort().join('\n'));"
```

Expected to include at minimum:

```
MongooseApiKeyRepository
MongooseMembershipRepository
MongooseOrganizationRepository
MongooseSessionRepository
MongooseUnitOfWork
MongooseUserRepository
MongooseVerificationTokenRepository
```

- [ ] **Step 6: Plan complete**

Both database drivers are now feature-complete. The next plan can build `packages/emails` (react-email templates) or jump straight to `apps/api` NestJS wiring, which is where the two drivers get plugged in behind a `DB_DRIVER` environment variable.
