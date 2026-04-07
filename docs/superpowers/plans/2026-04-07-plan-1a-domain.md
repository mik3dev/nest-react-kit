# Plan 1a — Domain Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename the monorepo scope to `@repo/*` and build the framework-free domain package `@repo/core` — entities, repository interfaces, ports, domain errors, and the `Email` value object — with Vitest configured and unit tests passing for all logic-bearing code.

**Architecture:** Clean layered design. `@repo/core` has zero runtime dependencies besides `zod` (for `Email` validation). No framework, no database, no HTTP. `ulid` is declared as a dependency so it is available to downstream packages but is not consumed inside `@repo/core` in this plan.

**Tech Stack:** TypeScript 5.6, Vitest, zod, ulid, pnpm workspaces, turbo.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md`

**Milestone:** `pnpm --filter @repo/core test` passes (Email VO tests green). `pnpm --filter @repo/core build` compiles with zero errors. `pnpm build` is green across the whole monorepo. All entity, repository, and port type definitions are exported from the `@repo/core` barrel.

**Out of scope (moved to Plan 1b):** `@repo/auth` package, `EmailSender` port, `Principal`, `role-scopes`, in-memory test doubles, and every auth use case.

---

## File Structure

**Rename existing:**
- `apps/api/package.json` → `name: @repo/api`
- `apps/web/package.json` → `name: @repo/web`
- `package.json` (root) → `name: nest-react-kit`

**Create in `packages/core/`:**
- `package.json`, `tsconfig.json`, `vitest.config.ts`
- `src/index.ts` — barrel export
- `src/ids.ts` — `Id` type + `IdGenerator` port
- `src/clock.ts` — `Timestamp` type + `Clock` port
- `src/email.ts` — `Email` value object + `InvalidEmailError`
- `src/errors.ts` — `DomainError` + all subclasses
- `src/entities/user.ts`
- `src/entities/organization.ts`
- `src/entities/membership.ts` (also exports `Role`)
- `src/entities/session.ts`
- `src/entities/api-key.ts`
- `src/entities/verification-token.ts` (also exports `VerificationPurpose`)
- `src/entities/index.ts` — entities barrel
- `src/repositories/user-repository.ts`
- `src/repositories/organization-repository.ts`
- `src/repositories/membership-repository.ts`
- `src/repositories/session-repository.ts`
- `src/repositories/api-key-repository.ts`
- `src/repositories/verification-token-repository.ts`
- `src/repositories/unit-of-work.ts` (`TransactionContext` + `UnitOfWork`)
- `src/repositories/index.ts` — repositories barrel
- `src/ports/password-hasher.ts`
- `src/ports/token-generator.ts` (`GeneratedToken` + `TokenGenerator`)
- `src/ports/index.ts` — ports barrel
- `tests/email.test.ts` — `Email` VO tests

---

## Task 1: Rename monorepo scope to `@repo/*`

**Files:**
- Modify: `package.json`
- Modify: `apps/api/package.json`
- Modify: `apps/web/package.json`

- [ ] **Step 1: Rename root package**

Edit `package.json`:

```json
{
  "name": "nest-react-kit",
  "version": "0.0.1",
  "private": true,
  "packageManager": "pnpm@9.12.0",
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint",
    "test": "turbo run test",
    "clean": "turbo run clean && rm -rf node_modules"
  },
  "devDependencies": {
    "turbo": "^2.3.3",
    "typescript": "^5.6.3",
    "prettier": "^3.3.3"
  },
  "engines": { "node": ">=20" }
}
```

- [ ] **Step 2: Rename api package**

Edit `apps/api/package.json` — change `"name": "@aw/api"` to `"name": "@repo/api"`.

- [ ] **Step 3: Rename web package**

Edit `apps/web/package.json` — change `"name": "@aw/web"` to `"name": "@repo/web"`.

- [ ] **Step 4: Reinstall and verify**

Run: `pnpm install`
Expected: no errors, lockfile updates with new names.

Run: `pnpm build`
Expected: both `@repo/api` and `@repo/web` build successfully.

- [ ] **Step 5: Commit**

```bash
git add package.json apps/api/package.json apps/web/package.json pnpm-lock.yaml
git commit -m "refactor: rename workspace scope to @repo and root to nest-react-kit"
```

---

## Task 2: Scaffold `@repo/core` package

**Files:**
- Create: `packages/core/package.json`
- Create: `packages/core/tsconfig.json`
- Create: `packages/core/vitest.config.ts`
- Create: `packages/core/src/index.ts`

- [ ] **Step 1: Create package.json**

Create `packages/core/package.json`:

```json
{
  "name": "@repo/core",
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
    "ulid": "^2.3.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "typescript": "^5.6.3",
    "vitest": "^2.1.8",
    "@vitest/coverage-v8": "^2.1.8"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

Create `packages/core/tsconfig.json`:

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

- [ ] **Step 3: Create vitest config**

Create `packages/core/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
```

- [ ] **Step 4: Create index.ts stub**

Create `packages/core/src/index.ts`:

```ts
export {};
```

- [ ] **Step 5: Install and verify**

Run: `pnpm install`
Expected: `@repo/core` added to workspace, dependencies installed.

Run: `pnpm --filter @repo/core build`
Expected: compiles without errors (empty output expected).

- [ ] **Step 6: Commit**

```bash
git add packages/core pnpm-lock.yaml
git commit -m "feat(core): scaffold @repo/core package"
```

---

## Task 3: Define `Id` and `IdGenerator` port

**Files:**
- Create: `packages/core/src/ids.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: Create ids.ts**

Create `packages/core/src/ids.ts`:

```ts
export type Id = string;

export interface IdGenerator {
  generate(): Id;
}
```

- [ ] **Step 2: Export from barrel**

Edit `packages/core/src/index.ts`:

```ts
export * from './ids.js';
```

- [ ] **Step 3: Verify build**

Run: `pnpm --filter @repo/core build`
Expected: compiles successfully.

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/ids.ts packages/core/src/index.ts
git commit -m "feat(core): add Id type and IdGenerator port"
```

---

## Task 4: Define `Clock` port

**Files:**
- Create: `packages/core/src/clock.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: Create clock.ts**

Create `packages/core/src/clock.ts`:

```ts
export type Timestamp = Date;

export interface Clock {
  now(): Timestamp;
}
```

- [ ] **Step 2: Export from barrel**

Edit `packages/core/src/index.ts`:

```ts
export * from './ids.js';
export * from './clock.js';
```

- [ ] **Step 3: Verify and commit**

Run: `pnpm --filter @repo/core build`
Expected: compiles successfully.

```bash
git add packages/core/src/clock.ts packages/core/src/index.ts
git commit -m "feat(core): add Clock port and Timestamp type"
```

---

## Task 5: Define `Email` value object with zod validation

**Files:**
- Create: `packages/core/src/email.ts`
- Create: `packages/core/tests/email.test.ts`
- Modify: `packages/core/src/index.ts`
- Modify: `packages/core/tsconfig.json` (include tests)

- [ ] **Step 1: Write the failing test**

Create `packages/core/tests/email.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Email, InvalidEmailError } from '../src/email.js';

describe('Email', () => {
  it('accepts a valid email', () => {
    const email = Email.create('miguel@example.com');
    expect(email.value).toBe('miguel@example.com');
  });

  it('lowercases the email', () => {
    const email = Email.create('Miguel@Example.COM');
    expect(email.value).toBe('miguel@example.com');
  });

  it('rejects an invalid email', () => {
    expect(() => Email.create('not-an-email')).toThrow(InvalidEmailError);
  });

  it('rejects empty string', () => {
    expect(() => Email.create('')).toThrow(InvalidEmailError);
  });

  it('is equal when values match', () => {
    expect(Email.create('a@b.com').equals(Email.create('A@B.COM'))).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter @repo/core test`
Expected: FAIL — module `../src/email.js` not found.

- [ ] **Step 3: Implement Email value object**

Create `packages/core/src/email.ts`:

```ts
import { z } from 'zod';

export class InvalidEmailError extends Error {
  readonly code = 'invalid_email';
  constructor(value: string) {
    super(`Invalid email: ${value}`);
    this.name = 'InvalidEmailError';
  }
}

const schema = z.string().email();

export class Email {
  private constructor(public readonly value: string) {}

  static create(raw: string): Email {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new InvalidEmailError(raw);
    return new Email(parsed.data.toLowerCase());
  }

  equals(other: Email): boolean {
    return this.value === other.value;
  }
}
```

- [ ] **Step 4: Update barrel**

Edit `packages/core/src/index.ts`:

```ts
export * from './ids.js';
export * from './clock.js';
export * from './email.js';
```

- [ ] **Step 5: Update tsconfig to allow tests to import source**

No changes needed — the test imports from `../src/email.js` and tsconfig's `include` covers `src/**/*`. The test runs via Vitest which uses its own resolver.

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @repo/core test`
Expected: 5 tests pass.

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/email.ts packages/core/src/index.ts packages/core/tests/email.test.ts
git commit -m "feat(core): add Email value object with zod validation"
```

---

## Task 6: Define domain errors

**Files:**
- Create: `packages/core/src/errors.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: Create errors.ts**

Create `packages/core/src/errors.ts`:

```ts
export abstract class DomainError extends Error {
  abstract readonly code: string;
  constructor(message?: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class InvalidCredentialsError extends DomainError {
  readonly code = 'invalid_credentials';
}
export class EmailAlreadyRegisteredError extends DomainError {
  readonly code = 'email_already_registered';
}
export class UserNotFoundError extends DomainError {
  readonly code = 'user_not_found';
}
export class UserLockedError extends DomainError {
  readonly code = 'account_locked';
  constructor(public readonly unlockAt: Date) {
    super('Account locked');
  }
}
export class EmailNotVerifiedError extends DomainError {
  readonly code = 'email_not_verified';
}
export class TokenExpiredError extends DomainError {
  readonly code = 'token_expired';
}
export class TokenAlreadyConsumedError extends DomainError {
  readonly code = 'token_already_consumed';
}
export class TokenNotFoundError extends DomainError {
  readonly code = 'token_not_found';
}
export class NotAMemberError extends DomainError {
  readonly code = 'not_a_member';
}
export class InsufficientScopeError extends DomainError {
  readonly code = 'insufficient_scope';
  constructor(public readonly required: string) {
    super(`Missing scope: ${required}`);
  }
}
export class ApiKeyRevokedError extends DomainError {
  readonly code = 'api_key_revoked';
}
export class ApiKeyExpiredError extends DomainError {
  readonly code = 'api_key_expired';
}
export class IpNotAllowedError extends DomainError {
  readonly code = 'ip_not_allowed';
}
export class OrganizationSlugTakenError extends DomainError {
  readonly code = 'organization_slug_taken';
}
export class CannotRemoveLastOwnerError extends DomainError {
  readonly code = 'cannot_remove_last_owner';
}
export class SessionNotFoundError extends DomainError {
  readonly code = 'session_not_found';
}
export class SessionExpiredError extends DomainError {
  readonly code = 'session_expired';
}
export class OrganizationNotFoundError extends DomainError {
  readonly code = 'organization_not_found';
}
```

- [ ] **Step 2: Export from barrel**

Edit `packages/core/src/index.ts` to add:

```ts
export * from './errors.js';
```

- [ ] **Step 3: Verify and commit**

Run: `pnpm --filter @repo/core build`
Expected: compiles successfully.

```bash
git add packages/core/src/errors.ts packages/core/src/index.ts
git commit -m "feat(core): add domain error hierarchy"
```

---

## Task 7: Define entity interfaces

**Files:**
- Create: `packages/core/src/entities/user.ts`
- Create: `packages/core/src/entities/organization.ts`
- Create: `packages/core/src/entities/membership.ts`
- Create: `packages/core/src/entities/session.ts`
- Create: `packages/core/src/entities/api-key.ts`
- Create: `packages/core/src/entities/verification-token.ts`
- Create: `packages/core/src/entities/index.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: Create User entity**

Create `packages/core/src/entities/user.ts`:

```ts
import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface User {
  id: Id;
  email: string;
  hashedPassword: string | null;
  name: string;
  emailVerifiedAt: Timestamp | null;
  failedLoginAttempts: number;
  lockedUntil: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

- [ ] **Step 2: Create Organization entity**

Create `packages/core/src/entities/organization.ts`:

```ts
import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface Organization {
  id: Id;
  name: string;
  slug: string;
  isPersonal: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

- [ ] **Step 3: Create Membership entity**

Create `packages/core/src/entities/membership.ts`:

```ts
import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export type Role = 'owner' | 'admin' | 'member';

export interface Membership {
  id: Id;
  userId: Id;
  organizationId: Id;
  role: Role;
  createdAt: Timestamp;
}
```

- [ ] **Step 4: Create Session entity**

Create `packages/core/src/entities/session.ts`:

```ts
import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface Session {
  id: Id;
  userId: Id;
  currentOrganizationId: Id;
  hashedRefreshToken: string;
  userAgent: string | null;
  ip: string | null;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  lastUsedAt: Timestamp;
}
```

- [ ] **Step 5: Create ApiKey entity**

Create `packages/core/src/entities/api-key.ts`:

```ts
import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface ApiKey {
  id: Id;
  organizationId: Id;
  createdByUserId: Id;
  name: string;
  prefix: string;
  hashedSecret: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: Timestamp | null;
  lastUsedAt: Timestamp | null;
  revokedAt: Timestamp | null;
  createdAt: Timestamp;
}
```

- [ ] **Step 6: Create VerificationToken entity**

Create `packages/core/src/entities/verification-token.ts`:

```ts
import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export type VerificationPurpose =
  | 'email_verification'
  | 'password_reset'
  | 'magic_link'
  | 'organization_invitation';

export interface VerificationToken {
  id: Id;
  purpose: VerificationPurpose;
  hashedToken: string;
  userId: Id | null;
  email: string | null;
  organizationId: Id | null;
  metadata: Record<string, unknown>;
  expiresAt: Timestamp;
  consumedAt: Timestamp | null;
  createdAt: Timestamp;
}
```

- [ ] **Step 7: Create entities barrel**

Create `packages/core/src/entities/index.ts`:

```ts
export * from './user.js';
export * from './organization.js';
export * from './membership.js';
export * from './session.js';
export * from './api-key.js';
export * from './verification-token.js';
```

- [ ] **Step 8: Update root barrel**

Edit `packages/core/src/index.ts` to add:

```ts
export * from './entities/index.js';
```

- [ ] **Step 9: Build and commit**

Run: `pnpm --filter @repo/core build`
Expected: compiles successfully.

```bash
git add packages/core/src/entities packages/core/src/index.ts
git commit -m "feat(core): add entity interfaces"
```

---

## Task 8: Define repository interfaces

**Files:**
- Create: `packages/core/src/repositories/user-repository.ts`
- Create: `packages/core/src/repositories/organization-repository.ts`
- Create: `packages/core/src/repositories/membership-repository.ts`
- Create: `packages/core/src/repositories/session-repository.ts`
- Create: `packages/core/src/repositories/api-key-repository.ts`
- Create: `packages/core/src/repositories/verification-token-repository.ts`
- Create: `packages/core/src/repositories/unit-of-work.ts`
- Create: `packages/core/src/repositories/index.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: UserRepository**

Create `packages/core/src/repositories/user-repository.ts`:

```ts
import type { Id } from '../ids.js';
import type { User } from '../entities/user.js';

export interface UserRepository {
  findById(id: Id): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  create(data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User>;
  update(id: Id, patch: Partial<Omit<User, 'id' | 'createdAt'>>): Promise<User>;
  incrementFailedAttempts(id: Id): Promise<number>;
  resetFailedAttempts(id: Id): Promise<void>;
}
```

- [ ] **Step 2: OrganizationRepository**

Create `packages/core/src/repositories/organization-repository.ts`:

```ts
import type { Id } from '../ids.js';
import type { Organization } from '../entities/organization.js';

export interface OrganizationRepository {
  findById(id: Id): Promise<Organization | null>;
  findBySlug(slug: string): Promise<Organization | null>;
  create(data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>): Promise<Organization>;
  update(id: Id, patch: Partial<Omit<Organization, 'id' | 'createdAt'>>): Promise<Organization>;
  delete(id: Id): Promise<void>;
}
```

- [ ] **Step 3: MembershipRepository**

Create `packages/core/src/repositories/membership-repository.ts`:

```ts
import type { Id } from '../ids.js';
import type { Membership, Role } from '../entities/membership.js';

export interface MembershipRepository {
  findById(id: Id): Promise<Membership | null>;
  findByUserAndOrg(userId: Id, orgId: Id): Promise<Membership | null>;
  listByUser(userId: Id): Promise<Membership[]>;
  listByOrganization(orgId: Id): Promise<Membership[]>;
  create(data: Omit<Membership, 'id' | 'createdAt'>): Promise<Membership>;
  updateRole(id: Id, role: Role): Promise<Membership>;
  delete(id: Id): Promise<void>;
  countOwners(orgId: Id): Promise<number>;
}
```

- [ ] **Step 4: SessionRepository**

Create `packages/core/src/repositories/session-repository.ts`:

```ts
import type { Id } from '../ids.js';
import type { Session } from '../entities/session.js';

export interface SessionRepository {
  findById(id: Id): Promise<Session | null>;
  create(data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>): Promise<Session>;
  update(id: Id, patch: Partial<Omit<Session, 'id' | 'createdAt'>>): Promise<Session>;
  touch(id: Id): Promise<void>;
  delete(id: Id): Promise<void>;
  deleteAllForUser(userId: Id): Promise<void>;
  listByUser(userId: Id): Promise<Session[]>;
}
```

- [ ] **Step 5: ApiKeyRepository**

Create `packages/core/src/repositories/api-key-repository.ts`:

```ts
import type { Id } from '../ids.js';
import type { ApiKey } from '../entities/api-key.js';

export interface ApiKeyRepository {
  findById(id: Id): Promise<ApiKey | null>;
  findByPrefix(prefix: string): Promise<ApiKey | null>;
  listByOrganization(orgId: Id): Promise<ApiKey[]>;
  create(data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>): Promise<ApiKey>;
  touch(id: Id): Promise<void>;
  revoke(id: Id): Promise<void>;
}
```

- [ ] **Step 6: VerificationTokenRepository**

Create `packages/core/src/repositories/verification-token-repository.ts`:

```ts
import type { Id } from '../ids.js';
import type {
  VerificationToken,
  VerificationPurpose,
} from '../entities/verification-token.js';

export interface VerificationTokenRepository {
  findById(id: Id): Promise<VerificationToken | null>;
  findByHashedToken(hash: string): Promise<VerificationToken | null>;
  create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt'>,
  ): Promise<VerificationToken>;
  consume(id: Id): Promise<void>;
  deleteExpired(): Promise<number>;
  deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void>;
}
```

- [ ] **Step 7: UnitOfWork**

Create `packages/core/src/repositories/unit-of-work.ts`:

```ts
export interface TransactionContext {
  readonly _tag: 'TransactionContext';
}

export interface UnitOfWork {
  run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T>;
}
```

- [ ] **Step 8: Repositories barrel**

Create `packages/core/src/repositories/index.ts`:

```ts
export * from './user-repository.js';
export * from './organization-repository.js';
export * from './membership-repository.js';
export * from './session-repository.js';
export * from './api-key-repository.js';
export * from './verification-token-repository.js';
export * from './unit-of-work.js';
```

- [ ] **Step 9: Update root barrel**

Edit `packages/core/src/index.ts` to add:

```ts
export * from './repositories/index.js';
```

- [ ] **Step 10: Build and commit**

Run: `pnpm --filter @repo/core build`
Expected: compiles successfully.

```bash
git add packages/core/src/repositories packages/core/src/index.ts
git commit -m "feat(core): add repository interfaces and UnitOfWork"
```

---

## Task 9: Define remaining ports (`PasswordHasher`, `TokenGenerator`)

**Files:**
- Create: `packages/core/src/ports/password-hasher.ts`
- Create: `packages/core/src/ports/token-generator.ts`
- Create: `packages/core/src/ports/index.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: PasswordHasher**

Create `packages/core/src/ports/password-hasher.ts`:

```ts
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hashed: string): Promise<boolean>;
}
```

- [ ] **Step 2: TokenGenerator**

Create `packages/core/src/ports/token-generator.ts`:

```ts
export interface GeneratedToken {
  plain: string;
  hashed: string;
}

export interface TokenGenerator {
  generate(bytes?: number): GeneratedToken;
  hash(plain: string): string;
}
```

- [ ] **Step 3: Ports barrel**

Create `packages/core/src/ports/index.ts`:

```ts
export * from './password-hasher.js';
export * from './token-generator.js';
```

- [ ] **Step 4: Update root barrel**

Edit `packages/core/src/index.ts` to add:

```ts
export * from './ports/index.js';
```

- [ ] **Step 5: Build and commit**

Run: `pnpm --filter @repo/core build`
Expected: compiles successfully.

```bash
git add packages/core/src/ports packages/core/src/index.ts
git commit -m "feat(core): add PasswordHasher and TokenGenerator ports"
```

---

## Task 10: Final verification of the whole package

**Files:**
- None (verification only)

- [ ] **Step 1: Run tests**

Run: `pnpm --filter @repo/core test`
Expected: the 5 `Email` tests pass. No other tests exist yet.

- [ ] **Step 2: Run build across the whole monorepo**

Run: `pnpm build`
Expected: `@repo/core`, `@repo/api`, and `@repo/web` all build successfully.

- [ ] **Step 3: Verify the barrel exports everything**

Run: `node --input-type=module --eval "import * as c from '@repo/core'; console.log(Object.keys(c).sort().join('\n'));"` from the repo root.

Expected output includes at minimum (order may vary):

```
ApiKeyRevokedError
ApiKeyExpiredError
CannotRemoveLastOwnerError
DomainError
Email
EmailAlreadyRegisteredError
EmailNotVerifiedError
InsufficientScopeError
InvalidCredentialsError
InvalidEmailError
IpNotAllowedError
NotAMemberError
OrganizationNotFoundError
OrganizationSlugTakenError
SessionExpiredError
SessionNotFoundError
TokenAlreadyConsumedError
TokenExpiredError
TokenNotFoundError
UserLockedError
UserNotFoundError
```

Type-only exports (`User`, `Organization`, `UserRepository`, etc.) will not appear in `Object.keys` output because they are erased at build time — this is expected. Verify they are usable by compiling a scratch TS check (step 4).

- [ ] **Step 4: Type-level smoke check**

Create a scratch file `packages/core/tests/type-smoke.test-d.ts`:

```ts
import { describe, it, expectTypeOf } from 'vitest';
import type {
  User,
  Organization,
  Membership,
  Role,
  Session,
  ApiKey,
  VerificationToken,
  VerificationPurpose,
  UserRepository,
  OrganizationRepository,
  MembershipRepository,
  SessionRepository,
  ApiKeyRepository,
  VerificationTokenRepository,
  UnitOfWork,
  TransactionContext,
  PasswordHasher,
  TokenGenerator,
  GeneratedToken,
  IdGenerator,
  Id,
  Clock,
  Timestamp,
} from '../src/index.js';

describe('type smoke', () => {
  it('all types are importable from the barrel', () => {
    expectTypeOf<Id>().toEqualTypeOf<string>();
    expectTypeOf<Timestamp>().toEqualTypeOf<Date>();
    expectTypeOf<Role>().toEqualTypeOf<'owner' | 'admin' | 'member'>();
    expectTypeOf<VerificationPurpose>().toEqualTypeOf<
      'email_verification' | 'password_reset' | 'magic_link' | 'organization_invitation'
    >();
  });
});
```

Run: `pnpm --filter @repo/core test`
Expected: 6 tests pass (5 Email + 1 type smoke).

- [ ] **Step 5: Commit the type smoke test**

```bash
git add packages/core/tests/type-smoke.test-d.ts
git commit -m "test(core): add type-level smoke check for barrel exports"
```

- [ ] **Step 6: Confirm plan complete**

The `@repo/core` package is ready. Plan 1b (`@repo/auth` use cases) can now be generated with full knowledge of the final shape of the domain.
