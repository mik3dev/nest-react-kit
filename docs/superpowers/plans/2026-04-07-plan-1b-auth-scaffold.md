# Plan 1b — `@repo/auth` Scaffold and Test Doubles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold the `@repo/auth` package, define the `EmailSender` port, build the `Principal` type and scope-based authorization helpers (with TDD), and provide a complete set of in-memory test doubles that downstream plans will reuse to test every auth use case.

**Architecture:** `@repo/auth` depends only on `@repo/core`. It declares the `EmailSender` port (the only port unique to auth — all other ports live in `@repo/core`), the unified `Principal` type produced by guards, and the role→scopes authorization map. Test doubles live under `tests/doubles/` and are imported by use case tests in Plans 1c and 1d.

**Tech Stack:** TypeScript 5.6, Vitest, `@repo/core`, pnpm workspaces, turbo.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md`

**Milestone:** `pnpm --filter @repo/auth test` passes (authorization helper tests green). `pnpm --filter @repo/auth build` compiles. `pnpm build` green across the monorepo. Every test double implements its corresponding interface and has at least a sanity smoke test.

**Out of scope (moved to Plans 1c and 1d):** All use cases (`RegisterUser`, `LoginWithPassword`, `IssueApiKey`, etc.). This plan only produces the infrastructure that use cases will consume.

---

## File Structure

**Create in `packages/auth/`:**

Production code (`src/`):
- `package.json`, `tsconfig.json`, `vitest.config.ts`
- `src/index.ts` — barrel export
- `src/ports/email-sender.ts`
- `src/ports/index.ts`
- `src/authorization/principal.ts`
- `src/authorization/scopes.ts` — scope constants
- `src/authorization/role-scopes.ts` — `ROLE_SCOPES` map + `can()` function
- `src/authorization/index.ts`

Test doubles (`tests/doubles/`):
- `tests/doubles/in-memory-user-repository.ts`
- `tests/doubles/in-memory-organization-repository.ts`
- `tests/doubles/in-memory-membership-repository.ts`
- `tests/doubles/in-memory-session-repository.ts`
- `tests/doubles/in-memory-api-key-repository.ts`
- `tests/doubles/in-memory-verification-token-repository.ts`
- `tests/doubles/in-memory-unit-of-work.ts`
- `tests/doubles/fake-password-hasher.ts`
- `tests/doubles/deterministic-token-generator.ts`
- `tests/doubles/fixed-clock.ts`
- `tests/doubles/sequence-id-generator.ts`
- `tests/doubles/collecting-email-sender.ts`
- `tests/doubles/build-test-env.ts`
- `tests/doubles/index.ts`

Tests:
- `tests/authorization/role-scopes.test.ts`
- `tests/doubles/doubles.sanity.test.ts`

---

## Task 1: Scaffold `@repo/auth` package

**Files:**
- Create: `packages/auth/package.json`
- Create: `packages/auth/tsconfig.json`
- Create: `packages/auth/vitest.config.ts`
- Create: `packages/auth/src/index.ts`

- [ ] **Step 1: Create `package.json`**

Create `packages/auth/package.json`:

```json
{
  "name": "@repo/auth",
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
    "@repo/core": "workspace:*"
  },
  "devDependencies": {
    "typescript": "^5.6.3",
    "vitest": "^2.1.8",
    "@vitest/coverage-v8": "^2.1.8"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

Create `packages/auth/tsconfig.json`:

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

Create `packages/auth/vitest.config.ts`:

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

- [ ] **Step 4: Create barrel stub**

Create `packages/auth/src/index.ts`:

```ts
export {};
```

- [ ] **Step 5: Install and build**

Run: `pnpm install`
Expected: `@repo/auth` added to workspace, `@repo/core` resolved via `workspace:*`.

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully (empty output).

- [ ] **Step 6: Commit**

```bash
git add packages/auth pnpm-lock.yaml
git commit -m "feat(auth): scaffold @repo/auth package"
```

---

## Task 2: Define `EmailSender` port

**Files:**
- Create: `packages/auth/src/ports/email-sender.ts`
- Create: `packages/auth/src/ports/index.ts`
- Modify: `packages/auth/src/index.ts`

- [ ] **Step 1: Create the port**

Create `packages/auth/src/ports/email-sender.ts`:

```ts
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}
```

- [ ] **Step 2: Create ports barrel**

Create `packages/auth/src/ports/index.ts`:

```ts
export * from './email-sender.js';
```

- [ ] **Step 3: Update root barrel**

Replace `packages/auth/src/index.ts` with:

```ts
export * from './ports/index.js';
```

- [ ] **Step 4: Build and commit**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

```bash
git add packages/auth/src
git commit -m "feat(auth): add EmailSender port"
```

---

## Task 3: Define the `Principal` type

**Files:**
- Create: `packages/auth/src/authorization/principal.ts`
- Create: `packages/auth/src/authorization/index.ts`
- Modify: `packages/auth/src/index.ts`

- [ ] **Step 1: Create `principal.ts`**

Create `packages/auth/src/authorization/principal.ts`:

```ts
import type { Id, Role } from '@repo/core';

export interface UserPrincipal {
  type: 'user';
  userId: Id;
  sessionId: Id;
  organizationId: Id;
  role: Role;
}

export interface ApiKeyPrincipal {
  type: 'api_key';
  apiKeyId: Id;
  organizationId: Id;
  scopes: readonly string[];
}

export type Principal = UserPrincipal | ApiKeyPrincipal;
```

- [ ] **Step 2: Create authorization barrel**

Create `packages/auth/src/authorization/index.ts`:

```ts
export * from './principal.js';
```

- [ ] **Step 3: Update root barrel**

Replace `packages/auth/src/index.ts` with:

```ts
export * from './ports/index.js';
export * from './authorization/index.js';
```

- [ ] **Step 4: Build and commit**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

```bash
git add packages/auth/src
git commit -m "feat(auth): add Principal type (user + api_key)"
```

---

## Task 4: Scope constants and `ROLE_SCOPES` map with `can()` helper (TDD)

**Files:**
- Create: `packages/auth/src/authorization/scopes.ts`
- Create: `packages/auth/src/authorization/role-scopes.ts`
- Create: `packages/auth/tests/authorization/role-scopes.test.ts`
- Modify: `packages/auth/src/authorization/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/authorization/role-scopes.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  SCOPES,
  ROLE_SCOPES,
  can,
} from '../../src/authorization/index.js';
import type { Principal } from '../../src/authorization/index.js';

describe('SCOPES', () => {
  it('exposes the initial scope catalog', () => {
    expect(SCOPES.ORGANIZATION_READ).toBe('organization:read');
    expect(SCOPES.ORGANIZATION_WRITE).toBe('organization:write');
    expect(SCOPES.MEMBERS_READ).toBe('members:read');
    expect(SCOPES.MEMBERS_WRITE).toBe('members:write');
    expect(SCOPES.MEMBERS_INVITE).toBe('members:invite');
    expect(SCOPES.API_KEYS_READ).toBe('api_keys:read');
    expect(SCOPES.API_KEYS_WRITE).toBe('api_keys:write');
    expect(SCOPES.PROFILE_READ).toBe('profile:read');
    expect(SCOPES.PROFILE_WRITE).toBe('profile:write');
  });
});

describe('ROLE_SCOPES', () => {
  it('owner has every scope', () => {
    const ownerScopes = ROLE_SCOPES.owner;
    expect(ownerScopes).toContain('organization:read');
    expect(ownerScopes).toContain('organization:write');
    expect(ownerScopes).toContain('members:read');
    expect(ownerScopes).toContain('members:write');
    expect(ownerScopes).toContain('members:invite');
    expect(ownerScopes).toContain('api_keys:read');
    expect(ownerScopes).toContain('api_keys:write');
    expect(ownerScopes).toContain('profile:read');
    expect(ownerScopes).toContain('profile:write');
  });

  it('admin has every scope except organization:write', () => {
    const adminScopes = ROLE_SCOPES.admin;
    expect(adminScopes).toContain('organization:read');
    expect(adminScopes).not.toContain('organization:write');
    expect(adminScopes).toContain('members:read');
    expect(adminScopes).toContain('members:write');
    expect(adminScopes).toContain('members:invite');
    expect(adminScopes).toContain('api_keys:read');
    expect(adminScopes).toContain('api_keys:write');
  });

  it('member only has read scopes plus profile:write', () => {
    const memberScopes = ROLE_SCOPES.member;
    expect(memberScopes).toContain('organization:read');
    expect(memberScopes).toContain('members:read');
    expect(memberScopes).toContain('api_keys:read');
    expect(memberScopes).toContain('profile:read');
    expect(memberScopes).toContain('profile:write');
    expect(memberScopes).not.toContain('organization:write');
    expect(memberScopes).not.toContain('members:write');
    expect(memberScopes).not.toContain('members:invite');
    expect(memberScopes).not.toContain('api_keys:write');
  });
});

describe('can()', () => {
  const userOwner: Principal = {
    type: 'user',
    userId: 'u1',
    sessionId: 's1',
    organizationId: 'o1',
    role: 'owner',
  };

  const userMember: Principal = {
    type: 'user',
    userId: 'u2',
    sessionId: 's2',
    organizationId: 'o1',
    role: 'member',
  };

  const apiKey: Principal = {
    type: 'api_key',
    apiKeyId: 'k1',
    organizationId: 'o1',
    scopes: ['orders:read', 'orders:write'],
  };

  it('returns true when a user role includes the scope', () => {
    expect(can(userOwner, 'organization:write')).toBe(true);
    expect(can(userMember, 'profile:write')).toBe(true);
  });

  it('returns false when a user role does not include the scope', () => {
    expect(can(userMember, 'organization:write')).toBe(false);
    expect(can(userMember, 'api_keys:write')).toBe(false);
  });

  it('returns true when an api key has the explicit scope', () => {
    expect(can(apiKey, 'orders:read')).toBe(true);
  });

  it('returns false when an api key does not have the scope', () => {
    expect(can(apiKey, 'orders:delete')).toBe(false);
  });

  it('api keys are not granted scopes via role inheritance', () => {
    // an api key that does not list `organization:read` cannot read the org
    expect(can(apiKey, 'organization:read')).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — cannot resolve `SCOPES`, `ROLE_SCOPES`, `can`.

- [ ] **Step 3: Create `scopes.ts`**

Create `packages/auth/src/authorization/scopes.ts`:

```ts
export const SCOPES = {
  ORGANIZATION_READ: 'organization:read',
  ORGANIZATION_WRITE: 'organization:write',
  MEMBERS_READ: 'members:read',
  MEMBERS_WRITE: 'members:write',
  MEMBERS_INVITE: 'members:invite',
  API_KEYS_READ: 'api_keys:read',
  API_KEYS_WRITE: 'api_keys:write',
  PROFILE_READ: 'profile:read',
  PROFILE_WRITE: 'profile:write',
} as const;

export type KnownScope = (typeof SCOPES)[keyof typeof SCOPES];
```

- [ ] **Step 4: Create `role-scopes.ts`**

Create `packages/auth/src/authorization/role-scopes.ts`:

```ts
import type { Role } from '@repo/core';
import type { Principal } from './principal.js';
import { SCOPES } from './scopes.js';

export const ROLE_SCOPES: Readonly<Record<Role, readonly string[]>> = {
  owner: [
    SCOPES.ORGANIZATION_READ,
    SCOPES.ORGANIZATION_WRITE,
    SCOPES.MEMBERS_READ,
    SCOPES.MEMBERS_WRITE,
    SCOPES.MEMBERS_INVITE,
    SCOPES.API_KEYS_READ,
    SCOPES.API_KEYS_WRITE,
    SCOPES.PROFILE_READ,
    SCOPES.PROFILE_WRITE,
  ],
  admin: [
    SCOPES.ORGANIZATION_READ,
    SCOPES.MEMBERS_READ,
    SCOPES.MEMBERS_WRITE,
    SCOPES.MEMBERS_INVITE,
    SCOPES.API_KEYS_READ,
    SCOPES.API_KEYS_WRITE,
    SCOPES.PROFILE_READ,
    SCOPES.PROFILE_WRITE,
  ],
  member: [
    SCOPES.ORGANIZATION_READ,
    SCOPES.MEMBERS_READ,
    SCOPES.API_KEYS_READ,
    SCOPES.PROFILE_READ,
    SCOPES.PROFILE_WRITE,
  ],
};

export function can(principal: Principal, requiredScope: string): boolean {
  if (principal.type === 'api_key') {
    return principal.scopes.includes(requiredScope);
  }
  return ROLE_SCOPES[principal.role].includes(requiredScope);
}
```

- [ ] **Step 5: Update authorization barrel**

Replace `packages/auth/src/authorization/index.ts` with:

```ts
export * from './principal.js';
export * from './scopes.js';
export * from './role-scopes.js';
```

- [ ] **Step 6: Run the test — verify it PASSES**

Run: `pnpm --filter @repo/auth test`
Expected: all tests in `role-scopes.test.ts` pass.

- [ ] **Step 7: Build**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

- [ ] **Step 8: Commit**

```bash
git add packages/auth/src/authorization packages/auth/tests/authorization
git commit -m "feat(auth): add scopes catalog, role→scopes map and can() helper"
```

---

## Task 5: In-memory repository doubles

**Files:**
- Create: `packages/auth/tests/doubles/in-memory-user-repository.ts`
- Create: `packages/auth/tests/doubles/in-memory-organization-repository.ts`
- Create: `packages/auth/tests/doubles/in-memory-membership-repository.ts`
- Create: `packages/auth/tests/doubles/in-memory-session-repository.ts`
- Create: `packages/auth/tests/doubles/in-memory-api-key-repository.ts`
- Create: `packages/auth/tests/doubles/in-memory-verification-token-repository.ts`
- Create: `packages/auth/tests/doubles/in-memory-unit-of-work.ts`

All doubles live in `tests/doubles/` (not under `src/`) because they are test infrastructure. They import types from `@repo/core` and implement the repository interfaces exactly.

- [ ] **Step 1: `InMemoryUserRepository`**

Create `packages/auth/tests/doubles/in-memory-user-repository.ts`:

```ts
import type { Id, User, UserRepository } from '@repo/core';
import { UserNotFoundError } from '@repo/core';

export class InMemoryUserRepository implements UserRepository {
  readonly users = new Map<Id, User>();
  private seq = 0;

  async findById(id: Id): Promise<User | null> {
    return this.users.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === normalized) return user;
    }
    return null;
  }

  async create(
    data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<User> {
    this.seq += 1;
    const id = `user_${this.seq}`;
    const now = new Date();
    const user: User = { ...data, id, createdAt: now, updatedAt: now };
    this.users.set(id, user);
    return user;
  }

  async update(
    id: Id,
    patch: Partial<Omit<User, 'id' | 'createdAt'>>,
  ): Promise<User> {
    const existing = this.users.get(id);
    if (!existing) throw new UserNotFoundError();
    const updated: User = { ...existing, ...patch, updatedAt: new Date() };
    this.users.set(id, updated);
    return updated;
  }

  async incrementFailedAttempts(id: Id): Promise<number> {
    const existing = this.users.get(id);
    if (!existing) throw new UserNotFoundError();
    const next = existing.failedLoginAttempts + 1;
    this.users.set(id, {
      ...existing,
      failedLoginAttempts: next,
      updatedAt: new Date(),
    });
    return next;
  }

  async resetFailedAttempts(id: Id): Promise<void> {
    const existing = this.users.get(id);
    if (!existing) throw new UserNotFoundError();
    this.users.set(id, {
      ...existing,
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date(),
    });
  }
}
```

- [ ] **Step 2: `InMemoryOrganizationRepository`**

Create `packages/auth/tests/doubles/in-memory-organization-repository.ts`:

```ts
import type {
  Id,
  Organization,
  OrganizationRepository,
} from '@repo/core';
import { OrganizationNotFoundError } from '@repo/core';

export class InMemoryOrganizationRepository implements OrganizationRepository {
  readonly organizations = new Map<Id, Organization>();
  private seq = 0;

  async findById(id: Id): Promise<Organization | null> {
    return this.organizations.get(id) ?? null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    for (const org of this.organizations.values()) {
      if (org.slug === slug) return org;
    }
    return null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    this.seq += 1;
    const id = `org_${this.seq}`;
    const now = new Date();
    const org: Organization = { ...data, id, createdAt: now, updatedAt: now };
    this.organizations.set(id, org);
    return org;
  }

  async update(
    id: Id,
    patch: Partial<Omit<Organization, 'id' | 'createdAt'>>,
  ): Promise<Organization> {
    const existing = this.organizations.get(id);
    if (!existing) throw new OrganizationNotFoundError();
    const updated: Organization = {
      ...existing,
      ...patch,
      updatedAt: new Date(),
    };
    this.organizations.set(id, updated);
    return updated;
  }

  async delete(id: Id): Promise<void> {
    this.organizations.delete(id);
  }
}
```

- [ ] **Step 3: `InMemoryMembershipRepository`**

Create `packages/auth/tests/doubles/in-memory-membership-repository.ts`:

```ts
import type {
  Id,
  Membership,
  MembershipRepository,
  Role,
} from '@repo/core';

export class InMemoryMembershipRepository implements MembershipRepository {
  readonly memberships = new Map<Id, Membership>();
  private seq = 0;

  async findById(id: Id): Promise<Membership | null> {
    return this.memberships.get(id) ?? null;
  }

  async findByUserAndOrg(
    userId: Id,
    organizationId: Id,
  ): Promise<Membership | null> {
    for (const m of this.memberships.values()) {
      if (m.userId === userId && m.organizationId === organizationId) {
        return m;
      }
    }
    return null;
  }

  async listByUser(userId: Id): Promise<Membership[]> {
    return Array.from(this.memberships.values()).filter(
      (m) => m.userId === userId,
    );
  }

  async listByOrganization(organizationId: Id): Promise<Membership[]> {
    return Array.from(this.memberships.values()).filter(
      (m) => m.organizationId === organizationId,
    );
  }

  async create(
    data: Omit<Membership, 'id' | 'createdAt'>,
  ): Promise<Membership> {
    this.seq += 1;
    const id = `mem_${this.seq}`;
    const membership: Membership = { ...data, id, createdAt: new Date() };
    this.memberships.set(id, membership);
    return membership;
  }

  async updateRole(id: Id, role: Role): Promise<Membership> {
    const existing = this.memberships.get(id);
    if (!existing) throw new Error(`Membership ${id} not found`);
    const updated: Membership = { ...existing, role };
    this.memberships.set(id, updated);
    return updated;
  }

  async delete(id: Id): Promise<void> {
    this.memberships.delete(id);
  }

  async countOwners(organizationId: Id): Promise<number> {
    let count = 0;
    for (const m of this.memberships.values()) {
      if (m.organizationId === organizationId && m.role === 'owner') count += 1;
    }
    return count;
  }
}
```

- [ ] **Step 4: `InMemorySessionRepository`**

Create `packages/auth/tests/doubles/in-memory-session-repository.ts`:

```ts
import type { Id, Session, SessionRepository } from '@repo/core';
import { SessionNotFoundError } from '@repo/core';

export class InMemorySessionRepository implements SessionRepository {
  readonly sessions = new Map<Id, Session>();
  private seq = 0;

  async findById(id: Id): Promise<Session | null> {
    return this.sessions.get(id) ?? null;
  }

  async create(
    data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<Session> {
    this.seq += 1;
    const id = `sess_${this.seq}`;
    const now = new Date();
    const session: Session = {
      ...data,
      id,
      createdAt: now,
      lastUsedAt: now,
    };
    this.sessions.set(id, session);
    return session;
  }

  async update(
    id: Id,
    patch: Partial<Omit<Session, 'id' | 'createdAt'>>,
  ): Promise<Session> {
    const existing = this.sessions.get(id);
    if (!existing) throw new SessionNotFoundError();
    const updated: Session = { ...existing, ...patch };
    this.sessions.set(id, updated);
    return updated;
  }

  async touch(id: Id): Promise<void> {
    const existing = this.sessions.get(id);
    if (!existing) throw new SessionNotFoundError();
    this.sessions.set(id, { ...existing, lastUsedAt: new Date() });
  }

  async delete(id: Id): Promise<void> {
    this.sessions.delete(id);
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId) this.sessions.delete(id);
    }
  }

  async listByUser(userId: Id): Promise<Session[]> {
    return Array.from(this.sessions.values()).filter(
      (s) => s.userId === userId,
    );
  }
}
```

- [ ] **Step 5: `InMemoryApiKeyRepository`**

Create `packages/auth/tests/doubles/in-memory-api-key-repository.ts`:

```ts
import type { ApiKey, ApiKeyRepository, Id } from '@repo/core';

export class InMemoryApiKeyRepository implements ApiKeyRepository {
  readonly apiKeys = new Map<Id, ApiKey>();
  private seq = 0;

  async findById(id: Id): Promise<ApiKey | null> {
    return this.apiKeys.get(id) ?? null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    for (const key of this.apiKeys.values()) {
      if (key.prefix === prefix) return key;
    }
    return null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    return Array.from(this.apiKeys.values()).filter(
      (k) => k.organizationId === organizationId,
    );
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    this.seq += 1;
    const id = `key_${this.seq}`;
    const apiKey: ApiKey = {
      ...data,
      id,
      createdAt: new Date(),
      lastUsedAt: null,
      revokedAt: null,
    };
    this.apiKeys.set(id, apiKey);
    return apiKey;
  }

  async touch(id: Id): Promise<void> {
    const existing = this.apiKeys.get(id);
    if (!existing) return;
    this.apiKeys.set(id, { ...existing, lastUsedAt: new Date() });
  }

  async revoke(id: Id): Promise<void> {
    const existing = this.apiKeys.get(id);
    if (!existing) return;
    this.apiKeys.set(id, { ...existing, revokedAt: new Date() });
  }
}
```

- [ ] **Step 6: `InMemoryVerificationTokenRepository`**

Create `packages/auth/tests/doubles/in-memory-verification-token-repository.ts`:

```ts
import type {
  Id,
  VerificationPurpose,
  VerificationToken,
  VerificationTokenRepository,
} from '@repo/core';

export class InMemoryVerificationTokenRepository
  implements VerificationTokenRepository
{
  readonly tokens = new Map<Id, VerificationToken>();
  private seq = 0;

  async findById(id: Id): Promise<VerificationToken | null> {
    return this.tokens.get(id) ?? null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    for (const token of this.tokens.values()) {
      if (token.hashedToken === hash) return token;
    }
    return null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt'>,
  ): Promise<VerificationToken> {
    this.seq += 1;
    const id = `vt_${this.seq}`;
    const token: VerificationToken = {
      ...data,
      id,
      createdAt: new Date(),
      consumedAt: null,
    };
    this.tokens.set(id, token);
    return token;
  }

  async consume(id: Id): Promise<void> {
    const existing = this.tokens.get(id);
    if (!existing) return;
    this.tokens.set(id, { ...existing, consumedAt: new Date() });
  }

  async deleteExpired(): Promise<number> {
    const now = Date.now();
    let deleted = 0;
    for (const [id, token] of this.tokens.entries()) {
      if (token.expiresAt.getTime() <= now) {
        this.tokens.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    for (const [id, token] of this.tokens.entries()) {
      if (
        token.userId === userId &&
        token.purpose === purpose &&
        token.consumedAt === null
      ) {
        this.tokens.delete(id);
      }
    }
  }
}
```

- [ ] **Step 7: `InMemoryUnitOfWork`**

Create `packages/auth/tests/doubles/in-memory-unit-of-work.ts`:

```ts
import type { TransactionContext, UnitOfWork } from '@repo/core';

const NOOP_CTX: TransactionContext = { _tag: 'TransactionContext' };

export class InMemoryUnitOfWork implements UnitOfWork {
  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    return work(NOOP_CTX);
  }
}
```

The in-memory implementation does not actually isolate — it just runs the work callback with a noop context. Tests that need rollback behavior must verify that directly; the in-memory doubles cannot simulate a rollback because they apply mutations eagerly. This is an acceptable trade-off for use case unit tests.

- [ ] **Step 8: Build**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully. The test doubles are excluded from the build but should still type-check when vitest runs.

- [ ] **Step 9: Commit**

```bash
git add packages/auth/tests/doubles
git commit -m "test(auth): add in-memory repository doubles and UnitOfWork"
```

---

## Task 6: Port fakes

**Files:**
- Create: `packages/auth/tests/doubles/fake-password-hasher.ts`
- Create: `packages/auth/tests/doubles/deterministic-token-generator.ts`
- Create: `packages/auth/tests/doubles/fixed-clock.ts`
- Create: `packages/auth/tests/doubles/sequence-id-generator.ts`
- Create: `packages/auth/tests/doubles/collecting-email-sender.ts`

- [ ] **Step 1: `FakePasswordHasher`**

Create `packages/auth/tests/doubles/fake-password-hasher.ts`:

```ts
import type { PasswordHasher } from '@repo/core';

/**
 * Deterministic, reversible "hash" for use in unit tests only.
 * The hashed form is `fake:<plain>` — trivial to compare and debug.
 */
export class FakePasswordHasher implements PasswordHasher {
  async hash(plain: string): Promise<string> {
    return `fake:${plain}`;
  }

  async verify(plain: string, hashed: string): Promise<boolean> {
    return hashed === `fake:${plain}`;
  }
}
```

- [ ] **Step 2: `DeterministicTokenGenerator`**

Create `packages/auth/tests/doubles/deterministic-token-generator.ts`:

```ts
import type { GeneratedToken, TokenGenerator } from '@repo/core';

/**
 * Emits a predictable sequence of tokens. The plain token is `token_<n>`
 * and the hashed form is `hashed:token_<n>`.
 */
export class DeterministicTokenGenerator implements TokenGenerator {
  private seq = 0;

  generate(_bytes?: number): GeneratedToken {
    this.seq += 1;
    const plain = `token_${this.seq}`;
    return { plain, hashed: this.hash(plain) };
  }

  hash(plain: string): string {
    return `hashed:${plain}`;
  }
}
```

- [ ] **Step 3: `FixedClock`**

Create `packages/auth/tests/doubles/fixed-clock.ts`:

```ts
import type { Clock, Timestamp } from '@repo/core';

export class FixedClock implements Clock {
  constructor(private current: Timestamp) {}

  now(): Timestamp {
    return new Date(this.current);
  }

  set(next: Timestamp): void {
    this.current = new Date(next);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
```

- [ ] **Step 4: `SequenceIdGenerator`**

Create `packages/auth/tests/doubles/sequence-id-generator.ts`:

```ts
import type { Id, IdGenerator } from '@repo/core';

/**
 * Emits ids as `<prefix>_<n>` starting from 1. Useful for deterministic
 * assertions in use case tests. Note that the in-memory repositories
 * assign their own ids in `create()` so this generator is only consumed
 * when a use case must mint an id before calling `create`.
 */
export class SequenceIdGenerator implements IdGenerator {
  private seq = 0;
  constructor(private readonly prefix: string = 'id') {}

  generate(): Id {
    this.seq += 1;
    return `${this.prefix}_${this.seq}`;
  }
}
```

- [ ] **Step 5: `CollectingEmailSender`**

Create `packages/auth/tests/doubles/collecting-email-sender.ts`:

```ts
import type { EmailMessage, EmailSender } from '../../src/ports/email-sender.js';

export class CollectingEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push({ ...message });
  }

  lastTo(address: string): EmailMessage | undefined {
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      const msg = this.sent[i];
      if (msg && msg.to === address) return msg;
    }
    return undefined;
  }

  clear(): void {
    this.sent.length = 0;
  }
}
```

- [ ] **Step 6: Build**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

- [ ] **Step 7: Commit**

```bash
git add packages/auth/tests/doubles
git commit -m "test(auth): add port fakes (hasher, token, clock, id, email)"
```

---

## Task 7: `buildTestEnv` helper + doubles barrel

**Files:**
- Create: `packages/auth/tests/doubles/build-test-env.ts`
- Create: `packages/auth/tests/doubles/index.ts`

- [ ] **Step 1: Create the barrel**

Create `packages/auth/tests/doubles/index.ts`:

```ts
export * from './in-memory-user-repository.js';
export * from './in-memory-organization-repository.js';
export * from './in-memory-membership-repository.js';
export * from './in-memory-session-repository.js';
export * from './in-memory-api-key-repository.js';
export * from './in-memory-verification-token-repository.js';
export * from './in-memory-unit-of-work.js';
export * from './fake-password-hasher.js';
export * from './deterministic-token-generator.js';
export * from './fixed-clock.js';
export * from './sequence-id-generator.js';
export * from './collecting-email-sender.js';
export * from './build-test-env.js';
```

- [ ] **Step 2: Create the helper**

Create `packages/auth/tests/doubles/build-test-env.ts`:

```ts
import { CollectingEmailSender } from './collecting-email-sender.js';
import { DeterministicTokenGenerator } from './deterministic-token-generator.js';
import { FakePasswordHasher } from './fake-password-hasher.js';
import { FixedClock } from './fixed-clock.js';
import { InMemoryApiKeyRepository } from './in-memory-api-key-repository.js';
import { InMemoryMembershipRepository } from './in-memory-membership-repository.js';
import { InMemoryOrganizationRepository } from './in-memory-organization-repository.js';
import { InMemorySessionRepository } from './in-memory-session-repository.js';
import { InMemoryUnitOfWork } from './in-memory-unit-of-work.js';
import { InMemoryUserRepository } from './in-memory-user-repository.js';
import { InMemoryVerificationTokenRepository } from './in-memory-verification-token-repository.js';
import { SequenceIdGenerator } from './sequence-id-generator.js';

export interface TestEnv {
  users: InMemoryUserRepository;
  organizations: InMemoryOrganizationRepository;
  memberships: InMemoryMembershipRepository;
  sessions: InMemorySessionRepository;
  apiKeys: InMemoryApiKeyRepository;
  verificationTokens: InMemoryVerificationTokenRepository;
  uow: InMemoryUnitOfWork;
  hasher: FakePasswordHasher;
  tokens: DeterministicTokenGenerator;
  clock: FixedClock;
  ids: SequenceIdGenerator;
  emails: CollectingEmailSender;
}

export interface BuildTestEnvOptions {
  now?: Date;
  idPrefix?: string;
}

export function buildTestEnv(options: BuildTestEnvOptions = {}): TestEnv {
  const now = options.now ?? new Date('2026-04-07T12:00:00.000Z');
  return {
    users: new InMemoryUserRepository(),
    organizations: new InMemoryOrganizationRepository(),
    memberships: new InMemoryMembershipRepository(),
    sessions: new InMemorySessionRepository(),
    apiKeys: new InMemoryApiKeyRepository(),
    verificationTokens: new InMemoryVerificationTokenRepository(),
    uow: new InMemoryUnitOfWork(),
    hasher: new FakePasswordHasher(),
    tokens: new DeterministicTokenGenerator(),
    clock: new FixedClock(now),
    ids: new SequenceIdGenerator(options.idPrefix ?? 'id'),
    emails: new CollectingEmailSender(),
  };
}
```

- [ ] **Step 3: Build**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

- [ ] **Step 4: Commit**

```bash
git add packages/auth/tests/doubles/build-test-env.ts packages/auth/tests/doubles/index.ts
git commit -m "test(auth): add buildTestEnv helper and doubles barrel"
```

---

## Task 8: Doubles sanity test

**Files:**
- Create: `packages/auth/tests/doubles/doubles.sanity.test.ts`

- [ ] **Step 1: Write the sanity test**

Create `packages/auth/tests/doubles/doubles.sanity.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildTestEnv } from './build-test-env.js';

describe('buildTestEnv', () => {
  it('returns a fresh set of empty doubles', () => {
    const env = buildTestEnv();
    expect(env.users.users.size).toBe(0);
    expect(env.organizations.organizations.size).toBe(0);
    expect(env.memberships.memberships.size).toBe(0);
    expect(env.sessions.sessions.size).toBe(0);
    expect(env.apiKeys.apiKeys.size).toBe(0);
    expect(env.verificationTokens.tokens.size).toBe(0);
    expect(env.emails.sent).toEqual([]);
  });

  it('two calls produce independent instances', () => {
    const a = buildTestEnv();
    const b = buildTestEnv();
    expect(a.users).not.toBe(b.users);
    expect(a.clock).not.toBe(b.clock);
  });
});

describe('FakePasswordHasher', () => {
  it('round-trips a password', async () => {
    const { hasher } = buildTestEnv();
    const hashed = await hasher.hash('secret');
    expect(hashed).toBe('fake:secret');
    expect(await hasher.verify('secret', hashed)).toBe(true);
    expect(await hasher.verify('wrong', hashed)).toBe(false);
  });
});

describe('DeterministicTokenGenerator', () => {
  it('emits a predictable sequence', () => {
    const { tokens } = buildTestEnv();
    expect(tokens.generate()).toEqual({
      plain: 'token_1',
      hashed: 'hashed:token_1',
    });
    expect(tokens.generate()).toEqual({
      plain: 'token_2',
      hashed: 'hashed:token_2',
    });
    expect(tokens.hash('anything')).toBe('hashed:anything');
  });
});

describe('FixedClock', () => {
  it('returns the initial time and advances on demand', () => {
    const start = new Date('2026-04-07T00:00:00.000Z');
    const { clock } = buildTestEnv({ now: start });
    expect(clock.now().toISOString()).toBe('2026-04-07T00:00:00.000Z');
    clock.advance(60_000);
    expect(clock.now().toISOString()).toBe('2026-04-07T00:01:00.000Z');
    clock.set(new Date('2027-01-01T00:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('SequenceIdGenerator', () => {
  it('emits ids with the configured prefix', () => {
    const { ids } = buildTestEnv({ idPrefix: 'test' });
    expect(ids.generate()).toBe('test_1');
    expect(ids.generate()).toBe('test_2');
  });
});

describe('CollectingEmailSender', () => {
  it('stores sent messages and finds the last one by recipient', async () => {
    const { emails } = buildTestEnv();
    await emails.send({
      to: 'a@example.com',
      subject: 'A',
      html: '<p>A</p>',
      text: 'A',
    });
    await emails.send({
      to: 'b@example.com',
      subject: 'B1',
      html: '<p>B1</p>',
      text: 'B1',
    });
    await emails.send({
      to: 'b@example.com',
      subject: 'B2',
      html: '<p>B2</p>',
      text: 'B2',
    });
    expect(emails.sent).toHaveLength(3);
    expect(emails.lastTo('b@example.com')?.subject).toBe('B2');
    expect(emails.lastTo('nope@example.com')).toBeUndefined();
    emails.clear();
    expect(emails.sent).toHaveLength(0);
  });
});

describe('InMemoryUserRepository', () => {
  it('finds users by id and email (case-insensitive)', async () => {
    const { users } = buildTestEnv();
    const created = await users.create({
      email: 'Miguel@Example.com',
      hashedPassword: 'fake:pw',
      name: 'Miguel',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    expect((await users.findById(created.id))?.id).toBe(created.id);
    expect((await users.findByEmail('miguel@example.com'))?.id).toBe(created.id);
    expect((await users.findByEmail('MIGUEL@EXAMPLE.COM'))?.id).toBe(created.id);
  });

  it('increments and resets failed attempts', async () => {
    const { users } = buildTestEnv();
    const created = await users.create({
      email: 'a@b.com',
      hashedPassword: null,
      name: 'A',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    expect(await users.incrementFailedAttempts(created.id)).toBe(1);
    expect(await users.incrementFailedAttempts(created.id)).toBe(2);
    await users.resetFailedAttempts(created.id);
    expect((await users.findById(created.id))?.failedLoginAttempts).toBe(0);
  });
});

describe('InMemoryMembershipRepository', () => {
  it('counts owners per organization', async () => {
    const { memberships } = buildTestEnv();
    await memberships.create({
      userId: 'u1',
      organizationId: 'o1',
      role: 'owner',
    });
    await memberships.create({
      userId: 'u2',
      organizationId: 'o1',
      role: 'admin',
    });
    await memberships.create({
      userId: 'u3',
      organizationId: 'o1',
      role: 'owner',
    });
    expect(await memberships.countOwners('o1')).toBe(2);
    expect(await memberships.countOwners('o2')).toBe(0);
  });
});

describe('InMemoryVerificationTokenRepository', () => {
  it('deletes expired tokens', async () => {
    const { verificationTokens } = buildTestEnv();
    const past = new Date('2020-01-01T00:00:00.000Z');
    const future = new Date('2099-01-01T00:00:00.000Z');
    await verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: 'h1',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: past,
    });
    await verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: 'h2',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: future,
    });
    expect(await verificationTokens.deleteExpired()).toBe(1);
    expect(await verificationTokens.findByHashedToken('h2')).not.toBeNull();
    expect(await verificationTokens.findByHashedToken('h1')).toBeNull();
  });

  it('deletes pending tokens by user+purpose', async () => {
    const { verificationTokens } = buildTestEnv();
    const future = new Date('2099-01-01T00:00:00.000Z');
    await verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: 'a',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: future,
    });
    await verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: 'b',
      userId: 'u1',
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: future,
    });
    await verificationTokens.deletePendingByUserAndPurpose('u1', 'magic_link');
    expect(await verificationTokens.findByHashedToken('a')).toBeNull();
    expect(await verificationTokens.findByHashedToken('b')).not.toBeNull();
  });
});

describe('InMemoryUnitOfWork', () => {
  it('invokes the work callback and returns its result', async () => {
    const { uow } = buildTestEnv();
    const result = await uow.run(async (ctx) => {
      expect(ctx._tag).toBe('TransactionContext');
      return 42;
    });
    expect(result).toBe(42);
  });
});
```

- [ ] **Step 2: Run the tests**

Run: `pnpm --filter @repo/auth test`
Expected: all doubles sanity tests pass, plus the `role-scopes.test.ts` tests from Task 4 still green.

- [ ] **Step 3: Commit**

```bash
git add packages/auth/tests/doubles/doubles.sanity.test.ts
git commit -m "test(auth): add sanity tests for doubles and buildTestEnv"
```

---

## Task 9: Final verification

- [ ] **Step 1: Full monorepo build**

Run: `pnpm build`
Expected: 4/4 tasks successful (`@repo/core`, `@repo/auth`, `@repo/api`, `@repo/web`).

- [ ] **Step 2: Full `@repo/auth` test run**

Run: `pnpm --filter @repo/auth test`
Expected: all tests pass (role-scopes + doubles sanity).

- [ ] **Step 3: Verify the barrel exports**

Run (from repo root):

```bash
node --input-type=module --eval "import * as a from '@repo/auth'; console.log(Object.keys(a).sort().join('\n'));"
```

Expected output includes at minimum (order may vary):

```
ROLE_SCOPES
SCOPES
can
```

Type-only exports (`Principal`, `UserPrincipal`, `ApiKeyPrincipal`, `EmailSender`, `EmailMessage`) do not appear at runtime — this is expected.

- [ ] **Step 4: Confirm plan complete**

`@repo/auth` now has:
- The `EmailSender` port
- The `Principal` type
- The `SCOPES` catalog, `ROLE_SCOPES` map and `can()` helper (tested)
- In-memory doubles for all six repositories and `UnitOfWork`
- Fakes for `PasswordHasher`, `TokenGenerator`, `Clock`, `IdGenerator`, `EmailSender`
- `buildTestEnv()` helper
- Sanity tests covering every double

Plan 1c can now start implementing use cases on top of this foundation.
