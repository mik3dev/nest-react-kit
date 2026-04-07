# Plan 1f — API Keys & Profile Use Cases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the final six use cases of `@repo/auth` with TDD: `IssueApiKey`, `RevokeApiKey`, `ListApiKeys`, `AuthenticateApiKey`, `UpdateUserProfile`, `ListUserSessions`. After this plan `@repo/auth` is feature-complete and ready for Plan 2 (Prisma driver).

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§5)

**Tech Stack:** TypeScript 5.6, Vitest, `@repo/core`, `@repo/auth`.

**Milestone:** All new tests green plus the 115 existing ones from Plans 1b/1c/1d/1e. After Plan 1f the `@repo/auth` barrel exposes 25 use cases.

**Out of scope:** Anything in `apps/api`, `apps/web`, or other packages.

---

## Conventions (same as prior plans)

- Use case files: `packages/auth/src/use-cases/<kebab-name>.ts`
- Tests: `packages/auth/tests/use-cases/<kebab-name>.test.ts`
- Append to `packages/auth/src/use-cases/index.ts`
- All imports `.js`
- TDD per task: failing test → fail → implement → pass → build → commit

**Current barrel state:** 19 use cases from Plans 1c/1d/1e.

**API key format used in this plan:** plain key is `${keyPrefix}${plainSecret}` where `keyPrefix` is provided as config (e.g. `"nrk_live_"`) and the use case reserves the next 16 characters of the plain token for indexing as the lookup `prefix`. The remaining characters are the secret to be hashed. Tests use the deterministic token generator so values are predictable (`token_1`, `token_2`, ...).

**ipAllowlist matching:** exact-match only (compare IP strings). CIDR support is intentionally out of scope — projects that need it can add it as a follow-up.

---

## Task 1: `IssueApiKey` use case

Validates that the actor is `owner` or `admin` of the target organization, mints a plain key + hashed secret, persists `ApiKey`, and returns the **plain secret exactly once** to the caller. Subsequent retrievals can only return the prefix.

**Files:**
- Create: `packages/auth/src/use-cases/issue-api-key.ts`
- Create: `packages/auth/tests/use-cases/issue-api-key.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/issue-api-key.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  NotAMemberError,
  OrganizationNotFoundError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { IssueApiKey } from '../../src/use-cases/issue-api-key.js';

const CONFIG = { keyPrefix: 'nrk_live_' };

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const ownerUser = await env.users.create({
    email: 'owner@example.com',
    hashedPassword: 'fake:pw',
    name: 'Owner',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  await env.memberships.create({
    userId: ownerUser.id,
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new IssueApiKey(
    {
      organizations: env.organizations,
      memberships: env.memberships,
      apiKeys: env.apiKeys,
    },
    { tokens: env.tokens, hasher: env.hasher, clock: env.clock },
    CONFIG,
  );
  return { env, useCase, org, ownerUser };
}

describe('IssueApiKey', () => {
  it('creates an api key and returns the plain secret exactly once', async () => {
    const { env, useCase, org, ownerUser } = await setup();
    const result = await useCase.execute({
      actorUserId: ownerUser.id,
      organizationId: org.id,
      name: 'Production backend',
      scopes: ['orders:read', 'orders:write'],
      ipAllowlist: ['10.0.0.1'],
      expiresAt: null,
    });

    expect(result.plainKey).toBe('nrk_live_token_1');
    expect(result.apiKey.prefix).toBe('nrk_live_token_1');
    expect(result.apiKey.hashedSecret).toBe('fake:nrk_live_token_1');
    expect(result.apiKey.organizationId).toBe(org.id);
    expect(result.apiKey.createdByUserId).toBe(ownerUser.id);
    expect(result.apiKey.name).toBe('Production backend');
    expect(result.apiKey.scopes).toEqual(['orders:read', 'orders:write']);
    expect(result.apiKey.ipAllowlist).toEqual(['10.0.0.1']);
    expect(result.apiKey.expiresAt).toBeNull();
    expect(result.apiKey.revokedAt).toBeNull();
    expect(env.apiKeys.apiKeys.size).toBe(1);
  });

  it('allows admin actors to issue keys', async () => {
    const { env, useCase, org } = await setup();
    const admin = await env.users.create({
      email: 'admin@example.com',
      hashedPassword: 'fake:pw',
      name: 'Admin',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: admin.id,
      organizationId: org.id,
      role: 'admin',
    });
    const result = await useCase.execute({
      actorUserId: admin.id,
      organizationId: org.id,
      name: 'Sandbox',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    expect(result.apiKey.id).toBeDefined();
  });

  it('rejects regular members', async () => {
    const { env, useCase, org } = await setup();
    const member = await env.users.create({
      email: 'member@example.com',
      hashedPassword: 'fake:pw',
      name: 'Member',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await env.memberships.create({
      userId: member.id,
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({
        actorUserId: member.id,
        organizationId: org.id,
        name: 'X',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws OrganizationNotFoundError for unknown org', async () => {
    const { useCase, ownerUser } = await setup();
    await expect(
      useCase.execute({
        actorUserId: ownerUser.id,
        organizationId: 'nope',
        name: 'X',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/issue-api-key.ts`:

```ts
import {
  NotAMemberError,
  OrganizationNotFoundError,
  type ApiKey,
  type ApiKeyRepository,
  type Clock,
  type Id,
  type MembershipRepository,
  type OrganizationRepository,
  type PasswordHasher,
  type TokenGenerator,
  type Timestamp,
} from '@repo/core';

export interface IssueApiKeyRepos {
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
}

export interface IssueApiKeyPorts {
  tokens: TokenGenerator;
  hasher: PasswordHasher;
  clock: Clock;
}

export interface IssueApiKeyConfig {
  keyPrefix: string;
}

export interface IssueApiKeyInput {
  actorUserId: Id;
  organizationId: Id;
  name: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: Timestamp | null;
}

export interface IssueApiKeyOutput {
  apiKey: ApiKey;
  plainKey: string;
}

export class IssueApiKey {
  constructor(
    private readonly repos: IssueApiKeyRepos,
    private readonly ports: IssueApiKeyPorts,
    private readonly config: IssueApiKeyConfig,
  ) {}

  async execute(input: IssueApiKeyInput): Promise<IssueApiKeyOutput> {
    const organization = await this.repos.organizations.findById(
      input.organizationId,
    );
    if (!organization) throw new OrganizationNotFoundError();

    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (
      !actorMembership ||
      (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')
    ) {
      throw new NotAMemberError();
    }

    const { plain } = this.ports.tokens.generate(32);
    const plainKey = `${this.config.keyPrefix}${plain}`;
    const hashedSecret = await this.ports.hasher.hash(plainKey);

    const apiKey = await this.repos.apiKeys.create({
      organizationId: organization.id,
      createdByUserId: input.actorUserId,
      name: input.name,
      prefix: plainKey,
      hashedSecret,
      scopes: input.scopes,
      ipAllowlist: input.ipAllowlist,
      expiresAt: input.expiresAt,
    });

    return { apiKey, plainKey };
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './issue-api-key.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/issue-api-key.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/issue-api-key.test.ts
git commit -m "feat(auth): add IssueApiKey use case"
```

---

## Task 2: `RevokeApiKey` use case

Marks an API key as revoked. Actor must be `owner` or `admin` of the same organization.

**Files:**
- Create: `packages/auth/src/use-cases/revoke-api-key.ts`
- Create: `packages/auth/tests/use-cases/revoke-api-key.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/revoke-api-key.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ApiKeyRevokedError, NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RevokeApiKey } from '../../src/use-cases/revoke-api-key.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'owner',
    organizationId: org.id,
    role: 'owner',
  });
  const apiKey = await env.apiKeys.create({
    organizationId: org.id,
    createdByUserId: 'owner',
    name: 'k',
    prefix: 'pfx',
    hashedSecret: 'h',
    scopes: [],
    ipAllowlist: [],
    expiresAt: null,
  });
  const useCase = new RevokeApiKey(
    { memberships: env.memberships, apiKeys: env.apiKeys },
    {},
    {},
  );
  return { env, useCase, org, apiKey };
}

describe('RevokeApiKey', () => {
  it('revokes an api key when actor is owner', async () => {
    const { env, useCase, org, apiKey } = await setup();
    await useCase.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      apiKeyId: apiKey.id,
    });
    const stored = await env.apiKeys.findById(apiKey.id);
    expect(stored?.revokedAt).not.toBeNull();
  });

  it('rejects member actors', async () => {
    const { env, useCase, org, apiKey } = await setup();
    await env.memberships.create({
      userId: 'member',
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({
        actorUserId: 'member',
        organizationId: org.id,
        apiKeyId: apiKey.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws ApiKeyRevokedError when the key belongs to a different organization', async () => {
    const { env, useCase, apiKey } = await setup();
    const other = await env.organizations.create({
      name: 'B',
      slug: 'b',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: 'owner',
      organizationId: other.id,
      role: 'owner',
    });
    await expect(
      useCase.execute({
        actorUserId: 'owner',
        organizationId: other.id,
        apiKeyId: apiKey.id,
      }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyRevokedError when the api key id does not exist', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner',
        organizationId: org.id,
        apiKeyId: 'nope',
      }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/revoke-api-key.ts`:

```ts
import {
  ApiKeyRevokedError,
  NotAMemberError,
  type ApiKeyRepository,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface RevokeApiKeyRepos {
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
}

export type RevokeApiKeyPorts = Record<string, never>;
export type RevokeApiKeyConfig = Record<string, never>;

export interface RevokeApiKeyInput {
  actorUserId: Id;
  organizationId: Id;
  apiKeyId: Id;
}

export class RevokeApiKey {
  constructor(
    private readonly repos: RevokeApiKeyRepos,
    private readonly _ports: RevokeApiKeyPorts,
    private readonly _config: RevokeApiKeyConfig,
  ) {}

  async execute(input: RevokeApiKeyInput): Promise<void> {
    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (
      !actorMembership ||
      (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')
    ) {
      throw new NotAMemberError();
    }

    const apiKey = await this.repos.apiKeys.findById(input.apiKeyId);
    if (!apiKey || apiKey.organizationId !== input.organizationId) {
      throw new ApiKeyRevokedError();
    }

    await this.repos.apiKeys.revoke(apiKey.id);
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './revoke-api-key.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/revoke-api-key.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/revoke-api-key.test.ts
git commit -m "feat(auth): add RevokeApiKey use case"
```

---

## Task 3: `ListApiKeys` use case

Returns the API keys for an organization. Actor must be a member with at least `admin` role (members cannot list keys, since seeing prefixes can leak info).

**Files:**
- Create: `packages/auth/src/use-cases/list-api-keys.ts`
- Create: `packages/auth/tests/use-cases/list-api-keys.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/list-api-keys.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListApiKeys } from '../../src/use-cases/list-api-keys.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'owner',
    organizationId: org.id,
    role: 'owner',
  });
  await env.apiKeys.create({
    organizationId: org.id,
    createdByUserId: 'owner',
    name: 'k1',
    prefix: 'p1',
    hashedSecret: 'h1',
    scopes: [],
    ipAllowlist: [],
    expiresAt: null,
  });
  await env.apiKeys.create({
    organizationId: org.id,
    createdByUserId: 'owner',
    name: 'k2',
    prefix: 'p2',
    hashedSecret: 'h2',
    scopes: ['orders:read'],
    ipAllowlist: [],
    expiresAt: null,
  });
  const useCase = new ListApiKeys(
    { memberships: env.memberships, apiKeys: env.apiKeys },
    {},
    {},
  );
  return { env, useCase, org };
}

describe('ListApiKeys', () => {
  it('returns all keys for the organization when actor is owner', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'owner',
      organizationId: org.id,
    });
    expect(result.apiKeys).toHaveLength(2);
  });

  it('allows admin actors', async () => {
    const { env, useCase, org } = await setup();
    await env.memberships.create({
      userId: 'admin',
      organizationId: org.id,
      role: 'admin',
    });
    const result = await useCase.execute({
      actorUserId: 'admin',
      organizationId: org.id,
    });
    expect(result.apiKeys).toHaveLength(2);
  });

  it('rejects regular members', async () => {
    const { env, useCase, org } = await setup();
    await env.memberships.create({
      userId: 'member',
      organizationId: org.id,
      role: 'member',
    });
    await expect(
      useCase.execute({ actorUserId: 'member', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects non-members', async () => {
    const { useCase, org } = await setup();
    await expect(
      useCase.execute({ actorUserId: 'stranger', organizationId: org.id }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/list-api-keys.ts`:

```ts
import {
  NotAMemberError,
  type ApiKey,
  type ApiKeyRepository,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface ListApiKeysRepos {
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
}

export type ListApiKeysPorts = Record<string, never>;
export type ListApiKeysConfig = Record<string, never>;

export interface ListApiKeysInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListApiKeysOutput {
  apiKeys: ApiKey[];
}

export class ListApiKeys {
  constructor(
    private readonly repos: ListApiKeysRepos,
    private readonly _ports: ListApiKeysPorts,
    private readonly _config: ListApiKeysConfig,
  ) {}

  async execute(input: ListApiKeysInput): Promise<ListApiKeysOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor || (actor.role !== 'owner' && actor.role !== 'admin')) {
      throw new NotAMemberError();
    }

    const apiKeys = await this.repos.apiKeys.listByOrganization(
      input.organizationId,
    );
    return { apiKeys };
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './list-api-keys.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/list-api-keys.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/list-api-keys.test.ts
git commit -m "feat(auth): add ListApiKeys use case"
```

---

## Task 4: `AuthenticateApiKey` use case

Looks up the API key by prefix (the entire plain key is stored as the prefix in our test setup), verifies the hash, checks revoked/expired/ipAllowlist, calls `touch`, and returns a `Principal`.

**Files:**
- Create: `packages/auth/src/use-cases/authenticate-api-key.ts`
- Create: `packages/auth/tests/use-cases/authenticate-api-key.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/authenticate-api-key.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  IpNotAllowedError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { IssueApiKey } from '../../src/use-cases/issue-api-key.js';
import { AuthenticateApiKey } from '../../src/use-cases/authenticate-api-key.js';

const ISSUE_CONFIG = { keyPrefix: 'nrk_live_' };

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'owner',
    organizationId: org.id,
    role: 'owner',
  });
  const issue = new IssueApiKey(
    {
      organizations: env.organizations,
      memberships: env.memberships,
      apiKeys: env.apiKeys,
    },
    { tokens: env.tokens, hasher: env.hasher, clock: env.clock },
    ISSUE_CONFIG,
  );
  const authenticate = new AuthenticateApiKey(
    { apiKeys: env.apiKeys },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  return { env, org, issue, authenticate };
}

describe('AuthenticateApiKey', () => {
  it('returns an api_key Principal on success', async () => {
    const { env, org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'Backend',
      scopes: ['orders:read'],
      ipAllowlist: [],
      expiresAt: null,
    });

    const principal = await authenticate.execute({
      plainKey: issued.plainKey,
      ip: '10.0.0.1',
    });

    expect(principal.type).toBe('api_key');
    if (principal.type !== 'api_key') throw new Error('expected api_key');
    expect(principal.apiKeyId).toBe(issued.apiKey.id);
    expect(principal.organizationId).toBe(org.id);
    expect(principal.scopes).toEqual(['orders:read']);

    const stored = await env.apiKeys.findById(issued.apiKey.id);
    expect(stored?.lastUsedAt).not.toBeNull();
  });

  it('throws ApiKeyRevokedError when the key is unknown', async () => {
    const { authenticate } = await setup();
    await expect(
      authenticate.execute({ plainKey: 'nrk_live_nope', ip: '1.2.3.4' }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyRevokedError when the secret does not match', async () => {
    const { env, authenticate, org } = await setup();
    // craft a stored key whose hashed secret will not match the plain
    await env.apiKeys.create({
      organizationId: org.id,
      createdByUserId: 'owner',
      name: 'tampered',
      prefix: 'nrk_live_tampered',
      hashedSecret: 'fake:something-else',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    await expect(
      authenticate.execute({
        plainKey: 'nrk_live_tampered',
        ip: '1.2.3.4',
      }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyRevokedError when the key was revoked', async () => {
    const { env, org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    await env.apiKeys.revoke(issued.apiKey.id);
    await expect(
      authenticate.execute({ plainKey: issued.plainKey, ip: '1.2.3.4' }),
    ).rejects.toBeInstanceOf(ApiKeyRevokedError);
  });

  it('throws ApiKeyExpiredError when the key has expired', async () => {
    const { env, org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: [],
      expiresAt: new Date(env.clock.now().getTime() + 60_000),
    });
    env.clock.advance(120_000);
    await expect(
      authenticate.execute({ plainKey: issued.plainKey, ip: '1.2.3.4' }),
    ).rejects.toBeInstanceOf(ApiKeyExpiredError);
  });

  it('throws IpNotAllowedError when the caller IP is not in the allowlist', async () => {
    const { org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: ['10.0.0.1'],
      expiresAt: null,
    });
    await expect(
      authenticate.execute({ plainKey: issued.plainKey, ip: '10.0.0.2' }),
    ).rejects.toBeInstanceOf(IpNotAllowedError);
  });

  it('allows requests when ipAllowlist is empty (any ip)', async () => {
    const { org, issue, authenticate } = await setup();
    const issued = await issue.execute({
      actorUserId: 'owner',
      organizationId: org.id,
      name: 'k',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
    });
    const principal = await authenticate.execute({
      plainKey: issued.plainKey,
      ip: '10.0.0.99',
    });
    expect(principal.type).toBe('api_key');
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/authenticate-api-key.ts`:

```ts
import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  IpNotAllowedError,
  type ApiKeyRepository,
  type Clock,
  type PasswordHasher,
} from '@repo/core';
import type { ApiKeyPrincipal } from '../authorization/principal.js';

export interface AuthenticateApiKeyRepos {
  apiKeys: ApiKeyRepository;
}

export interface AuthenticateApiKeyPorts {
  hasher: PasswordHasher;
  clock: Clock;
}

export type AuthenticateApiKeyConfig = Record<string, never>;

export interface AuthenticateApiKeyInput {
  plainKey: string;
  ip: string | null;
}

export class AuthenticateApiKey {
  constructor(
    private readonly repos: AuthenticateApiKeyRepos,
    private readonly ports: AuthenticateApiKeyPorts,
    private readonly _config: AuthenticateApiKeyConfig,
  ) {}

  async execute(input: AuthenticateApiKeyInput): Promise<ApiKeyPrincipal> {
    const apiKey = await this.repos.apiKeys.findByPrefix(input.plainKey);
    if (!apiKey) throw new ApiKeyRevokedError();

    const matches = await this.ports.hasher.verify(
      input.plainKey,
      apiKey.hashedSecret,
    );
    if (!matches) throw new ApiKeyRevokedError();

    if (apiKey.revokedAt) throw new ApiKeyRevokedError();
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new ApiKeyExpiredError();
    }

    if (apiKey.ipAllowlist.length > 0) {
      if (!input.ip || !apiKey.ipAllowlist.includes(input.ip)) {
        throw new IpNotAllowedError();
      }
    }

    await this.repos.apiKeys.touch(apiKey.id);

    return {
      type: 'api_key',
      apiKeyId: apiKey.id,
      organizationId: apiKey.organizationId,
      scopes: apiKey.scopes,
    };
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './authenticate-api-key.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/authenticate-api-key.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/authenticate-api-key.test.ts
git commit -m "feat(auth): add AuthenticateApiKey use case"
```

---

## Task 5: `UpdateUserProfile` use case

Updates the user's `name` (and only `name` for now — email changes belong to a separate flow because they require re-verification). Throws `UserNotFoundError` if the user is missing.

**Files:**
- Create: `packages/auth/src/use-cases/update-user-profile.ts`
- Create: `packages/auth/tests/use-cases/update-user-profile.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/update-user-profile.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { UpdateUserProfile } from '../../src/use-cases/update-user-profile.js';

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
  const useCase = new UpdateUserProfile(
    { users: env.users },
    {},
    {},
  );
  return { env, useCase, user };
}

describe('UpdateUserProfile', () => {
  it('updates the user name', async () => {
    const { env, useCase, user } = await setup();
    const result = await useCase.execute({ userId: user.id, name: 'Miguel A.' });
    expect(result.user.name).toBe('Miguel A.');
    const stored = await env.users.findById(user.id);
    expect(stored?.name).toBe('Miguel A.');
  });

  it('throws UserNotFoundError for an unknown id', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope', name: 'X' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/update-user-profile.ts`:

```ts
import {
  UserNotFoundError,
  type Id,
  type User,
  type UserRepository,
} from '@repo/core';

export interface UpdateUserProfileRepos {
  users: UserRepository;
}

export type UpdateUserProfilePorts = Record<string, never>;
export type UpdateUserProfileConfig = Record<string, never>;

export interface UpdateUserProfileInput {
  userId: Id;
  name: string;
}

export interface UpdateUserProfileOutput {
  user: User;
}

export class UpdateUserProfile {
  constructor(
    private readonly repos: UpdateUserProfileRepos,
    private readonly _ports: UpdateUserProfilePorts,
    private readonly _config: UpdateUserProfileConfig,
  ) {}

  async execute(
    input: UpdateUserProfileInput,
  ): Promise<UpdateUserProfileOutput> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    const updated = await this.repos.users.update(user.id, { name: input.name });
    return { user: updated };
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './update-user-profile.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/update-user-profile.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/update-user-profile.test.ts
git commit -m "feat(auth): add UpdateUserProfile use case"
```

---

## Task 6: `ListUserSessions` use case

Returns every active session for a user. Used by the "Devices" settings page in the SPA.

**Files:**
- Create: `packages/auth/src/use-cases/list-user-sessions.ts`
- Create: `packages/auth/tests/use-cases/list-user-sessions.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/list-user-sessions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListUserSessions } from '../../src/use-cases/list-user-sessions.js';

async function setup() {
  const env = buildTestEnv();
  await env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h1',
    userAgent: 'a',
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  await env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h2',
    userAgent: 'b',
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  await env.sessions.create({
    userId: 'u2',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h3',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  const useCase = new ListUserSessions(
    { sessions: env.sessions },
    {},
    {},
  );
  return { useCase };
}

describe('ListUserSessions', () => {
  it('returns only sessions belonging to the user', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute({ userId: 'u1' });
    expect(result.sessions).toHaveLength(2);
    expect(result.sessions.every((s) => s.userId === 'u1')).toBe(true);
  });

  it('returns an empty array when there are no sessions', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute({ userId: 'nobody' });
    expect(result.sessions).toEqual([]);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/list-user-sessions.ts`:

```ts
import type { Id, Session, SessionRepository } from '@repo/core';

export interface ListUserSessionsRepos {
  sessions: SessionRepository;
}

export type ListUserSessionsPorts = Record<string, never>;
export type ListUserSessionsConfig = Record<string, never>;

export interface ListUserSessionsInput {
  userId: Id;
}

export interface ListUserSessionsOutput {
  sessions: Session[];
}

export class ListUserSessions {
  constructor(
    private readonly repos: ListUserSessionsRepos,
    private readonly _ports: ListUserSessionsPorts,
    private readonly _config: ListUserSessionsConfig,
  ) {}

  async execute(
    input: ListUserSessionsInput,
  ): Promise<ListUserSessionsOutput> {
    const sessions = await this.repos.sessions.listByUser(input.userId);
    return { sessions };
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './list-user-sessions.js';`

Final barrel should contain all 25 use cases.

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/list-user-sessions.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/list-user-sessions.test.ts
git commit -m "feat(auth): add ListUserSessions use case"
```

---

## Task 7: Final verification

- [ ] **Step 1:** `pnpm build` — 4/4 green
- [ ] **Step 2:** `pnpm --filter @repo/auth test` — all tests pass (~135+)
- [ ] **Step 3:** Confirm the barrel exports 25 use case classes plus the authorization helpers.
- [ ] **Step 4:** `@repo/auth` is feature-complete. Plan 2 (Prisma driver + contract tests) can begin.
