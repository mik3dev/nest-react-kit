# Plan 1c — Identity & Session Use Cases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the six identity and session use cases of `@repo/auth` with full TDD coverage: `RegisterUser`, `LoginWithPassword`, `RefreshSession`, `Logout`, `LogoutAllSessions`, `ChangePassword`.

**Architecture:** Each use case is a class with a single `execute()` method, receiving dependencies via constructor. Use cases depend only on `@repo/core` (repositories, ports, errors) and, when needed, on the `EmailSender` port from `@repo/auth`. Tests use `buildTestEnv()` from `tests/doubles/` to wire everything.

**Tech Stack:** TypeScript 5.6, Vitest, `@repo/core`, `@repo/auth`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§5 — Use cases)

**Milestone:** `pnpm --filter @repo/auth test` passes with 6 new use case test files (in addition to the existing 22 tests from Plan 1b). `pnpm --filter @repo/auth build` compiles.

**Out of scope (in Plan 1d):** `RequestMagicLink`, `ConsumeMagicLink`, `RequestEmailVerification`, `ConfirmEmailVerification`, `RequestPasswordReset`, `ConsumePasswordReset`.

---

## Conventions used in every task

**Use case file location:** `packages/auth/src/use-cases/<kebab-name>.ts`
**Test file location:** `packages/auth/tests/use-cases/<kebab-name>.test.ts`

**Each use case follows this shape:**

```ts
export interface SomeUseCaseConfig { /* primitives only */ }
export interface SomeUseCaseInput  { /* primitives only */ }
export interface SomeUseCaseOutput { /* primitives + domain objects */ }

export class SomeUseCase {
  constructor(
    private readonly repos: { /* repos used */ },
    private readonly ports: { /* ports used */ },
    private readonly config: SomeUseCaseConfig,
  ) {}

  async execute(input: SomeUseCaseInput): Promise<SomeUseCaseOutput> { /* ... */ }
}
```

**TDD flow per task:** write the failing test → run and see it fail → implement → run and see it pass → build → commit.

**Barrel discipline:** every new use case is re-exported from `packages/auth/src/use-cases/index.ts` and that file is re-exported from `packages/auth/src/index.ts`.

**Existing state at the start of Plan 1c:**
- `packages/auth/src/index.ts` currently exports `./ports/index.js` and `./authorization/index.js`.
- There is no `use-cases/` directory yet. You create it in Task 1.
- `packages/auth/tests/use-cases/` does not exist. You create it in Task 1.

---

## Task 1: `RegisterUser` use case

Registers a new user, creates their personal organization, and adds an owner membership — all in a transaction via `UnitOfWork`. Sends no email in this plan (email verification is triggered separately by `RequestEmailVerification` in Plan 1d).

**Files:**
- Create: `packages/auth/src/use-cases/register-user.ts`
- Create: `packages/auth/src/use-cases/index.ts`
- Create: `packages/auth/tests/use-cases/register-user.test.ts`
- Modify: `packages/auth/src/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/register-user.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { EmailAlreadyRegisteredError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

function makeUseCase(env = buildTestEnv()) {
  const useCase = new RegisterUser(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  return { env, useCase };
}

describe('RegisterUser', () => {
  it('creates a user, personal organization and owner membership', async () => {
    const { env, useCase } = makeUseCase();
    const { user, organization, membership } = await useCase.execute({
      email: 'Miguel@Example.com',
      password: 'correct-horse-battery',
      name: 'Miguel',
    });

    expect(user.email).toBe('miguel@example.com');
    expect(user.name).toBe('Miguel');
    expect(user.hashedPassword).toBe('fake:correct-horse-battery');
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.failedLoginAttempts).toBe(0);
    expect(user.lockedUntil).toBeNull();

    expect(organization.isPersonal).toBe(true);
    expect(organization.name).toBe("Miguel's workspace");
    expect(organization.slug).toMatch(/^miguel/);

    expect(membership.userId).toBe(user.id);
    expect(membership.organizationId).toBe(organization.id);
    expect(membership.role).toBe('owner');

    expect(env.users.users.size).toBe(1);
    expect(env.organizations.organizations.size).toBe(1);
    expect(env.memberships.memberships.size).toBe(1);
  });

  it('normalises the email to lowercase before storing', async () => {
    const { env, useCase } = makeUseCase();
    await useCase.execute({
      email: 'UPPER@Example.COM',
      password: 'pw-at-least-8',
      name: 'Upper',
    });
    const stored = await env.users.findByEmail('upper@example.com');
    expect(stored).not.toBeNull();
  });

  it('rejects a duplicate email', async () => {
    const { useCase } = makeUseCase();
    await useCase.execute({
      email: 'dup@example.com',
      password: 'pw-at-least-8',
      name: 'Dup',
    });
    await expect(
      useCase.execute({
        email: 'dup@example.com',
        password: 'another-pw',
        name: 'Dup 2',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('rejects a duplicate email even when case differs', async () => {
    const { useCase } = makeUseCase();
    await useCase.execute({
      email: 'dup@example.com',
      password: 'pw-at-least-8',
      name: 'Dup',
    });
    await expect(
      useCase.execute({
        email: 'DUP@example.com',
        password: 'other-pw',
        name: 'Dup 2',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('generates unique slugs when the first choice is taken', async () => {
    const { env, useCase } = makeUseCase();
    await useCase.execute({
      email: 'miguel@one.com',
      password: 'pw-at-least-8',
      name: 'Miguel',
    });
    await useCase.execute({
      email: 'miguel@two.com',
      password: 'pw-at-least-8',
      name: 'Miguel',
    });
    const slugs = Array.from(env.organizations.organizations.values()).map(
      (o) => o.slug,
    );
    expect(new Set(slugs).size).toBe(2);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `../../src/use-cases/register-user.js` cannot be resolved.

- [ ] **Step 3: Implement `RegisterUser`**

Create `packages/auth/src/use-cases/register-user.ts`:

```ts
import {
  EmailAlreadyRegisteredError,
  type Clock,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
  type PasswordHasher,
  type UnitOfWork,
  type User,
  type UserRepository,
} from '@repo/core';

export interface RegisterUserRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  uow: UnitOfWork;
}

export interface RegisterUserPorts {
  hasher: PasswordHasher;
  clock: Clock;
}

export type RegisterUserConfig = Record<string, never>;

export interface RegisterUserInput {
  email: string;
  password: string;
  name: string;
}

export interface RegisterUserOutput {
  user: User;
  organization: Organization;
  membership: Membership;
}

export class RegisterUser {
  constructor(
    private readonly repos: RegisterUserRepos,
    private readonly ports: RegisterUserPorts,
    private readonly _config: RegisterUserConfig,
  ) {}

  async execute(input: RegisterUserInput): Promise<RegisterUserOutput> {
    const email = input.email.toLowerCase().trim();
    const existing = await this.repos.users.findByEmail(email);
    if (existing) throw new EmailAlreadyRegisteredError();

    const hashedPassword = await this.ports.hasher.hash(input.password);

    return this.repos.uow.run(async () => {
      const user = await this.repos.users.create({
        email,
        hashedPassword,
        name: input.name,
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });

      const slug = await this.pickAvailableSlug(input.name);
      const organization = await this.repos.organizations.create({
        name: `${input.name}'s workspace`,
        slug,
        isPersonal: true,
      });

      const membership = await this.repos.memberships.create({
        userId: user.id,
        organizationId: organization.id,
        role: 'owner',
      });

      return { user, organization, membership };
    });
  }

  private async pickAvailableSlug(name: string): Promise<string> {
    const base = slugify(name) || 'workspace';
    let candidate = base;
    let attempt = 1;
    while (await this.repos.organizations.findBySlug(candidate)) {
      attempt += 1;
      candidate = `${base}-${attempt}`;
    }
    return candidate;
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
```

- [ ] **Step 4: Create the use-cases barrel and update root barrel**

Create `packages/auth/src/use-cases/index.ts`:

```ts
export * from './register-user.js';
```

Replace `packages/auth/src/index.ts` with:

```ts
export * from './ports/index.js';
export * from './authorization/index.js';
export * from './use-cases/index.js';
```

- [ ] **Step 5: Run the test — verify it PASSES**

Run: `pnpm --filter @repo/auth test`
Expected: 5 new tests pass, plus the existing 22 from Plan 1b.

- [ ] **Step 6: Build**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

- [ ] **Step 7: Commit**

```bash
git add packages/auth/src/use-cases/register-user.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/src/index.ts \
        packages/auth/tests/use-cases/register-user.test.ts
git commit -m "feat(auth): add RegisterUser use case"
```

---

## Task 2: `LoginWithPassword` use case

Verifies credentials, enforces lockout after N failed attempts, creates a `Session` bound to the user's personal organization (first membership), and returns a plain refresh token. Does **not** issue a JWT — that is an HTTP-layer concern.

**Files:**
- Create: `packages/auth/src/use-cases/login-with-password.ts`
- Create: `packages/auth/tests/use-cases/login-with-password.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/login-with-password.test.ts`:

```ts
import { beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidCredentialsError,
  NotAMemberError,
  UserLockedError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { LoginWithPassword } from '../../src/use-cases/login-with-password.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

const CONFIG = {
  maxFailedAttempts: 3,
  lockoutMinutes: 15,
  refreshTtlDays: 30,
};

async function setup(): Promise<{
  env: TestEnv;
  useCase: LoginWithPassword;
}> {
  const env = buildTestEnv();
  const register = new RegisterUser(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  await register.execute({
    email: 'miguel@example.com',
    password: 'correct-horse',
    name: 'Miguel',
  });
  const useCase = new LoginWithPassword(
    {
      users: env.users,
      memberships: env.memberships,
      sessions: env.sessions,
    },
    {
      hasher: env.hasher,
      tokens: env.tokens,
      clock: env.clock,
    },
    CONFIG,
  );
  return { env, useCase };
}

describe('LoginWithPassword', () => {
  let env: TestEnv;
  let useCase: LoginWithPassword;

  beforeEach(async () => {
    ({ env, useCase } = await setup());
  });

  it('creates a session and returns the plain refresh token on success', async () => {
    const result = await useCase.execute({
      email: 'miguel@example.com',
      password: 'correct-horse',
      userAgent: 'test-agent',
      ip: '10.0.0.1',
    });

    expect(result.refreshTokenPlain).toMatch(/^token_/);
    expect(result.session.userId).toBe(result.user.id);
    expect(result.session.userAgent).toBe('test-agent');
    expect(result.session.ip).toBe('10.0.0.1');
    expect(result.session.hashedRefreshToken).toBe(
      `hashed:${result.refreshTokenPlain}`,
    );
    // refresh ttl = 30 days = 30 * 86_400_000 ms after fixed clock
    expect(result.session.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      30 * 86_400_000,
    );
    expect(result.currentOrganizationId).toBe(
      result.session.currentOrganizationId,
    );
  });

  it('resets failed attempts on successful login', async () => {
    // one bad attempt first
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'wrong',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);

    await useCase.execute({
      email: 'miguel@example.com',
      password: 'correct-horse',
      userAgent: null,
      ip: null,
    });

    const stored = await env.users.findByEmail('miguel@example.com');
    expect(stored?.failedLoginAttempts).toBe(0);
  });

  it('is case-insensitive on email', async () => {
    const result = await useCase.execute({
      email: 'MIGUEL@EXAMPLE.COM',
      password: 'correct-horse',
      userAgent: null,
      ip: null,
    });
    expect(result.user.email).toBe('miguel@example.com');
  });

  it('throws InvalidCredentialsError for unknown email', async () => {
    await expect(
      useCase.execute({
        email: 'nope@example.com',
        password: 'whatever',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws InvalidCredentialsError for wrong password', async () => {
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'wrong',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('increments failed attempts on bad password', async () => {
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'bad-1',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'bad-2',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    const stored = await env.users.findByEmail('miguel@example.com');
    expect(stored?.failedLoginAttempts).toBe(2);
  });

  it('locks the account after reaching maxFailedAttempts', async () => {
    for (let i = 0; i < CONFIG.maxFailedAttempts; i += 1) {
      await expect(
        useCase.execute({
          email: 'miguel@example.com',
          password: 'bad',
          userAgent: null,
          ip: null,
        }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    const stored = await env.users.findByEmail('miguel@example.com');
    expect(stored?.lockedUntil).not.toBeNull();

    // even with correct password while locked, reject
    await expect(
      useCase.execute({
        email: 'miguel@example.com',
        password: 'correct-horse',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(UserLockedError);
  });

  it('allows login again once the lockout has elapsed', async () => {
    for (let i = 0; i < CONFIG.maxFailedAttempts; i += 1) {
      await expect(
        useCase.execute({
          email: 'miguel@example.com',
          password: 'bad',
          userAgent: null,
          ip: null,
        }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }

    env.clock.advance((CONFIG.lockoutMinutes + 1) * 60_000);

    const result = await useCase.execute({
      email: 'miguel@example.com',
      password: 'correct-horse',
      userAgent: null,
      ip: null,
    });
    expect(result.session).toBeDefined();
  });

  it('rejects with InvalidCredentialsError for passwordless-only accounts', async () => {
    // create a user directly without a password
    await env.users.create({
      email: 'passwordless@example.com',
      hashedPassword: null,
      name: 'Passwordless',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    // grant membership so we don't hit NotAMemberError by accident
    const personal = await env.organizations.create({
      name: 'PL',
      slug: 'pl',
      isPersonal: true,
    });
    await env.memberships.create({
      userId: (await env.users.findByEmail('passwordless@example.com'))!.id,
      organizationId: personal.id,
      role: 'owner',
    });

    await expect(
      useCase.execute({
        email: 'passwordless@example.com',
        password: 'anything',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('throws NotAMemberError if the user has no memberships', async () => {
    await env.users.create({
      email: 'orphan@example.com',
      hashedPassword: 'fake:pw',
      name: 'Orphan',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        email: 'orphan@example.com',
        password: 'pw',
        userAgent: null,
        ip: null,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `login-with-password.js` cannot be resolved.

- [ ] **Step 3: Implement `LoginWithPassword`**

Create `packages/auth/src/use-cases/login-with-password.ts`:

```ts
import {
  InvalidCredentialsError,
  NotAMemberError,
  UserLockedError,
  type Clock,
  type MembershipRepository,
  type PasswordHasher,
  type Session,
  type SessionRepository,
  type TokenGenerator,
  type User,
  type UserRepository,
} from '@repo/core';

export interface LoginWithPasswordRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  sessions: SessionRepository;
}

export interface LoginWithPasswordPorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
}

export interface LoginWithPasswordConfig {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  refreshTtlDays: number;
}

export interface LoginWithPasswordInput {
  email: string;
  password: string;
  userAgent: string | null;
  ip: string | null;
}

export interface LoginWithPasswordOutput {
  user: User;
  session: Session;
  refreshTokenPlain: string;
  currentOrganizationId: string;
}

export class LoginWithPassword {
  constructor(
    private readonly repos: LoginWithPasswordRepos,
    private readonly ports: LoginWithPasswordPorts,
    private readonly config: LoginWithPasswordConfig,
  ) {}

  async execute(
    input: LoginWithPasswordInput,
  ): Promise<LoginWithPasswordOutput> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repos.users.findByEmail(email);
    if (!user) throw new InvalidCredentialsError();

    if (user.lockedUntil && user.lockedUntil.getTime() > this.ports.clock.now().getTime()) {
      throw new UserLockedError(user.lockedUntil);
    }

    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(input.password, user.hashedPassword);
    if (!ok) {
      const attempts = await this.repos.users.incrementFailedAttempts(user.id);
      if (attempts >= this.config.maxFailedAttempts) {
        const unlockAt = new Date(
          this.ports.clock.now().getTime() + this.config.lockoutMinutes * 60_000,
        );
        await this.repos.users.update(user.id, { lockedUntil: unlockAt });
      }
      throw new InvalidCredentialsError();
    }

    await this.repos.users.resetFailedAttempts(user.id);

    const memberships = await this.repos.memberships.listByUser(user.id);
    if (memberships.length === 0) throw new NotAMemberError();
    const primary = memberships.find((m) => m.role === 'owner') ?? memberships[0]!;

    const refresh = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.refreshTtlDays * 86_400_000,
    );
    const session = await this.repos.sessions.create({
      userId: user.id,
      currentOrganizationId: primary.organizationId,
      hashedRefreshToken: refresh.hashed,
      userAgent: input.userAgent,
      ip: input.ip,
      expiresAt,
    });

    return {
      user,
      session,
      refreshTokenPlain: refresh.plain,
      currentOrganizationId: session.currentOrganizationId,
    };
  }
}
```

- [ ] **Step 4: Update the use-cases barrel**

Edit `packages/auth/src/use-cases/index.ts` to add:

```ts
export * from './login-with-password.js';
```

Final contents:

```ts
export * from './register-user.js';
export * from './login-with-password.js';
```

- [ ] **Step 5: Run the test — verify it PASSES**

Run: `pnpm --filter @repo/auth test`
Expected: all new tests pass plus everything from earlier.

- [ ] **Step 6: Build**

Run: `pnpm --filter @repo/auth build`
Expected: compiles successfully.

- [ ] **Step 7: Commit**

```bash
git add packages/auth/src/use-cases/login-with-password.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/login-with-password.test.ts
git commit -m "feat(auth): add LoginWithPassword use case with lockout"
```

---

## Task 3: `RefreshSession` use case

Given a plain refresh token, validates it against the stored session, rotates `lastUsedAt`, and returns the session (the caller emits a new access JWT).

**Files:**
- Create: `packages/auth/src/use-cases/refresh-session.ts`
- Create: `packages/auth/tests/use-cases/refresh-session.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/refresh-session.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  SessionExpiredError,
  SessionNotFoundError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RefreshSession } from '../../src/use-cases/refresh-session.js';

function setup() {
  const env = buildTestEnv();
  const useCase = new RefreshSession(
    { sessions: env.sessions },
    { tokens: env.tokens, clock: env.clock },
    {},
  );
  return { env, useCase };
}

async function seedSession(env: ReturnType<typeof buildTestEnv>) {
  const refresh = env.tokens.generate();
  const session = await env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: refresh.hashed,
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  return { session, refresh };
}

describe('RefreshSession', () => {
  it('returns the session when the refresh token matches', async () => {
    const { env, useCase } = setup();
    const { session, refresh } = await seedSession(env);

    const result = await useCase.execute({
      sessionId: session.id,
      refreshTokenPlain: refresh.plain,
    });

    expect(result.session.id).toBe(session.id);
    expect(result.session.userId).toBe('u1');
    expect(result.session.currentOrganizationId).toBe('o1');
  });

  it('touches the session so lastUsedAt advances', async () => {
    const { env, useCase } = setup();
    const { session, refresh } = await seedSession(env);
    const before = env.sessions.sessions.get(session.id)!.lastUsedAt.getTime();

    env.clock.advance(5_000);
    await useCase.execute({
      sessionId: session.id,
      refreshTokenPlain: refresh.plain,
    });

    const after = env.sessions.sessions.get(session.id)!.lastUsedAt.getTime();
    expect(after).toBeGreaterThanOrEqual(before);
  });

  it('throws SessionNotFoundError for an unknown session id', async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute({
        sessionId: 'does-not-exist',
        refreshTokenPlain: 'whatever',
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws SessionNotFoundError when the refresh token does not match', async () => {
    const { env, useCase } = setup();
    const { session } = await seedSession(env);
    await expect(
      useCase.execute({
        sessionId: session.id,
        refreshTokenPlain: 'wrong',
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws SessionExpiredError when the session has expired', async () => {
    const { env, useCase } = setup();
    const { session, refresh } = await seedSession(env);
    env.clock.advance(2 * 86_400_000);
    await expect(
      useCase.execute({
        sessionId: session.id,
        refreshTokenPlain: refresh.plain,
      }),
    ).rejects.toBeInstanceOf(SessionExpiredError);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `refresh-session.js` missing.

- [ ] **Step 3: Implement `RefreshSession`**

Create `packages/auth/src/use-cases/refresh-session.ts`:

```ts
import {
  SessionExpiredError,
  SessionNotFoundError,
  type Clock,
  type Session,
  type SessionRepository,
  type TokenGenerator,
} from '@repo/core';

export interface RefreshSessionRepos {
  sessions: SessionRepository;
}

export interface RefreshSessionPorts {
  tokens: TokenGenerator;
  clock: Clock;
}

export type RefreshSessionConfig = Record<string, never>;

export interface RefreshSessionInput {
  sessionId: string;
  refreshTokenPlain: string;
}

export interface RefreshSessionOutput {
  session: Session;
}

export class RefreshSession {
  constructor(
    private readonly repos: RefreshSessionRepos,
    private readonly ports: RefreshSessionPorts,
    private readonly _config: RefreshSessionConfig,
  ) {}

  async execute(input: RefreshSessionInput): Promise<RefreshSessionOutput> {
    const session = await this.repos.sessions.findById(input.sessionId);
    if (!session) throw new SessionNotFoundError();

    const expectedHash = this.ports.tokens.hash(input.refreshTokenPlain);
    if (expectedHash !== session.hashedRefreshToken) {
      throw new SessionNotFoundError();
    }

    if (session.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new SessionExpiredError();
    }

    await this.repos.sessions.touch(session.id);
    const refreshed = await this.repos.sessions.findById(session.id);
    return { session: refreshed ?? session };
  }
}
```

- [ ] **Step 4: Update the use-cases barrel**

Add to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './refresh-session.js';
```

- [ ] **Step 5: Run the test — verify it PASSES**

Run: `pnpm --filter @repo/auth test`
Expected: all new tests pass.

- [ ] **Step 6: Build and commit**

```bash
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/refresh-session.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/refresh-session.test.ts
git commit -m "feat(auth): add RefreshSession use case"
```

---

## Task 4: `Logout` use case

Deletes a single session. Idempotent — no error if the session does not exist.

**Files:**
- Create: `packages/auth/src/use-cases/logout.ts`
- Create: `packages/auth/tests/use-cases/logout.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/logout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { Logout } from '../../src/use-cases/logout.js';

function setup() {
  const env = buildTestEnv();
  const useCase = new Logout({ sessions: env.sessions }, {}, {});
  return { env, useCase };
}

async function seedSession(env: ReturnType<typeof buildTestEnv>) {
  return env.sessions.create({
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
}

describe('Logout', () => {
  it('deletes the session', async () => {
    const { env, useCase } = setup();
    const session = await seedSession(env);
    await useCase.execute({ sessionId: session.id });
    expect(env.sessions.sessions.has(session.id)).toBe(false);
  });

  it('is idempotent when the session does not exist', async () => {
    const { useCase } = setup();
    await expect(
      useCase.execute({ sessionId: 'does-not-exist' }),
    ).resolves.toBeUndefined();
  });

  it('does not touch other sessions', async () => {
    const { env, useCase } = setup();
    const a = await seedSession(env);
    const b = await seedSession(env);
    await useCase.execute({ sessionId: a.id });
    expect(env.sessions.sessions.has(a.id)).toBe(false);
    expect(env.sessions.sessions.has(b.id)).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `logout.js` missing.

- [ ] **Step 3: Implement `Logout`**

Create `packages/auth/src/use-cases/logout.ts`:

```ts
import type { SessionRepository } from '@repo/core';

export interface LogoutRepos {
  sessions: SessionRepository;
}

export type LogoutPorts = Record<string, never>;
export type LogoutConfig = Record<string, never>;

export interface LogoutInput {
  sessionId: string;
}

export class Logout {
  constructor(
    private readonly repos: LogoutRepos,
    private readonly _ports: LogoutPorts,
    private readonly _config: LogoutConfig,
  ) {}

  async execute(input: LogoutInput): Promise<void> {
    await this.repos.sessions.delete(input.sessionId);
  }
}
```

- [ ] **Step 4: Barrel**

Add to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './logout.js';
```

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @repo/auth test`
Expected: all pass.

- [ ] **Step 6: Build and commit**

```bash
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/logout.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/logout.test.ts
git commit -m "feat(auth): add Logout use case"
```

---

## Task 5: `LogoutAllSessions` use case

Deletes every session for a given user. Useful after password change, account recovery, or explicit "sign out everywhere".

**Files:**
- Create: `packages/auth/src/use-cases/logout-all-sessions.ts`
- Create: `packages/auth/tests/use-cases/logout-all-sessions.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/logout-all-sessions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { LogoutAllSessions } from '../../src/use-cases/logout-all-sessions.js';

function setup() {
  const env = buildTestEnv();
  const useCase = new LogoutAllSessions({ sessions: env.sessions }, {}, {});
  return { env, useCase };
}

async function seedSession(
  env: ReturnType<typeof buildTestEnv>,
  userId: string,
) {
  return env.sessions.create({
    userId,
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
}

describe('LogoutAllSessions', () => {
  it('deletes every session belonging to the user', async () => {
    const { env, useCase } = setup();
    await seedSession(env, 'u1');
    await seedSession(env, 'u1');
    await seedSession(env, 'u2');

    await useCase.execute({ userId: 'u1' });

    const remaining = Array.from(env.sessions.sessions.values());
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.userId).toBe('u2');
  });

  it('is a noop when the user has no sessions', async () => {
    const { useCase } = setup();
    await expect(useCase.execute({ userId: 'nobody' })).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `logout-all-sessions.js` missing.

- [ ] **Step 3: Implement `LogoutAllSessions`**

Create `packages/auth/src/use-cases/logout-all-sessions.ts`:

```ts
import type { Id, SessionRepository } from '@repo/core';

export interface LogoutAllSessionsRepos {
  sessions: SessionRepository;
}

export type LogoutAllSessionsPorts = Record<string, never>;
export type LogoutAllSessionsConfig = Record<string, never>;

export interface LogoutAllSessionsInput {
  userId: Id;
}

export class LogoutAllSessions {
  constructor(
    private readonly repos: LogoutAllSessionsRepos,
    private readonly _ports: LogoutAllSessionsPorts,
    private readonly _config: LogoutAllSessionsConfig,
  ) {}

  async execute(input: LogoutAllSessionsInput): Promise<void> {
    await this.repos.sessions.deleteAllForUser(input.userId);
  }
}
```

- [ ] **Step 4: Barrel**

Add to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './logout-all-sessions.js';
```

- [ ] **Step 5: Test + build + commit**

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/logout-all-sessions.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/logout-all-sessions.test.ts
git commit -m "feat(auth): add LogoutAllSessions use case"
```

---

## Task 6: `ChangePassword` use case

Verifies the current password, hashes the new one, persists it. As a safety measure, invalidates every session for the user (so that a stolen session cannot outlive a password change).

**Files:**
- Create: `packages/auth/src/use-cases/change-password.ts`
- Create: `packages/auth/tests/use-cases/change-password.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/change-password.test.ts`:

```ts
import { beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidCredentialsError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ChangePassword } from '../../src/use-cases/change-password.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

async function setup(): Promise<{
  env: TestEnv;
  useCase: ChangePassword;
  userId: string;
}> {
  const env = buildTestEnv();
  const register = new RegisterUser(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  const { user } = await register.execute({
    email: 'miguel@example.com',
    password: 'old-pw-long',
    name: 'Miguel',
  });
  // seed two sessions so we can prove they're invalidated
  await env.sessions.create({
    userId: user.id,
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h1',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  await env.sessions.create({
    userId: user.id,
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h2',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
  const useCase = new ChangePassword(
    { users: env.users, sessions: env.sessions },
    { hasher: env.hasher },
    {},
  );
  return { env, useCase, userId: user.id };
}

describe('ChangePassword', () => {
  let env: TestEnv;
  let useCase: ChangePassword;
  let userId: string;

  beforeEach(async () => {
    ({ env, useCase, userId } = await setup());
  });

  it('updates the hashed password when the current one matches', async () => {
    await useCase.execute({
      userId,
      currentPassword: 'old-pw-long',
      newPassword: 'new-pw-long',
    });
    const user = await env.users.findById(userId);
    expect(user?.hashedPassword).toBe('fake:new-pw-long');
  });

  it('invalidates every session for the user', async () => {
    expect(env.sessions.sessions.size).toBe(2);
    await useCase.execute({
      userId,
      currentPassword: 'old-pw-long',
      newPassword: 'new-pw-long',
    });
    expect(env.sessions.sessions.size).toBe(0);
  });

  it('throws InvalidCredentialsError when the current password is wrong', async () => {
    await expect(
      useCase.execute({
        userId,
        currentPassword: 'wrong',
        newPassword: 'new-pw-long',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(env.sessions.sessions.size).toBe(2); // sessions untouched
  });

  it('throws UserNotFoundError for an unknown user id', async () => {
    await expect(
      useCase.execute({
        userId: 'nope',
        currentPassword: 'whatever',
        newPassword: 'new-pw-long',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('rejects accounts without a password (passwordless-only)', async () => {
    const pl = await env.users.create({
      email: 'pl@example.com',
      hashedPassword: null,
      name: 'PL',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        userId: pl.id,
        currentPassword: 'anything',
        newPassword: 'new-pw-long',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `change-password.js` missing.

- [ ] **Step 3: Implement `ChangePassword`**

Create `packages/auth/src/use-cases/change-password.ts`:

```ts
import {
  InvalidCredentialsError,
  UserNotFoundError,
  type Id,
  type PasswordHasher,
  type SessionRepository,
  type UserRepository,
} from '@repo/core';

export interface ChangePasswordRepos {
  users: UserRepository;
  sessions: SessionRepository;
}

export interface ChangePasswordPorts {
  hasher: PasswordHasher;
}

export type ChangePasswordConfig = Record<string, never>;

export interface ChangePasswordInput {
  userId: Id;
  currentPassword: string;
  newPassword: string;
}

export class ChangePassword {
  constructor(
    private readonly repos: ChangePasswordRepos,
    private readonly ports: ChangePasswordPorts,
    private readonly _config: ChangePasswordConfig,
  ) {}

  async execute(input: ChangePasswordInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();
    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(
      input.currentPassword,
      user.hashedPassword,
    );
    if (!ok) throw new InvalidCredentialsError();

    const hashedPassword = await this.ports.hasher.hash(input.newPassword);
    await this.repos.users.update(user.id, { hashedPassword });
    await this.repos.sessions.deleteAllForUser(user.id);
  }
}
```

- [ ] **Step 4: Barrel**

Add to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './change-password.js';
```

Final barrel should contain:

```ts
export * from './register-user.js';
export * from './login-with-password.js';
export * from './refresh-session.js';
export * from './logout.js';
export * from './logout-all-sessions.js';
export * from './change-password.js';
```

- [ ] **Step 5: Test + build + commit**

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/change-password.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/change-password.test.ts
git commit -m "feat(auth): add ChangePassword use case"
```

---

## Task 7: Final verification

- [ ] **Step 1: Full monorepo build**

Run: `pnpm build`
Expected: 4/4 tasks successful.

- [ ] **Step 2: Full auth test run**

Run: `pnpm --filter @repo/auth test`
Expected: all tests pass — the 22 existing ones from Plan 1b plus every new use case suite added here.

- [ ] **Step 3: Verify barrel exports at runtime**

Run from repo root:

```bash
node --input-type=module --eval "import * as a from '@repo/auth'; console.log(Object.keys(a).sort().join('\n'));"
```

Expected output includes at minimum:

```
ChangePassword
LoginWithPassword
Logout
LogoutAllSessions
RefreshSession
RegisterUser
ROLE_SCOPES
SCOPES
can
```

- [ ] **Step 4: Confirm plan complete**

`@repo/auth` now has six working identity/session use cases, each tested in isolation with the in-memory doubles. Plan 1d can begin adding the email-based flows (magic link, verification, reset) on top of this foundation.
