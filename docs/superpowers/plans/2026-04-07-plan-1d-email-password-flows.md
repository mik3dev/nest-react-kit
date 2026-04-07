# Plan 1d — Email & Password Flow Use Cases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the six email/password flow use cases of `@repo/auth` with full TDD coverage: `RequestMagicLink`, `ConsumeMagicLink`, `RequestEmailVerification`, `ConfirmEmailVerification`, `RequestPasswordReset`, `ConsumePasswordReset`.

**Architecture:** Each use case follows the same mechanical pattern — either **request** (mint `VerificationToken`, send email) or **consume** (hash lookup → validate purpose/expiry/consumed → mark consumed → perform action). Email bodies in this plan are plain inline strings; Plan 3 will swap them for rendered `@repo/emails` templates without changing use case interfaces.

**Tech Stack:** TypeScript 5.6, Vitest, `@repo/core`, `@repo/auth`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§5 — Use cases)

**Milestone:** `pnpm --filter @repo/auth test` passes with 6 new use case test files added to the 8 existing ones from Plans 1b and 1c. All builds green.

**Out of scope (in Plans 1e/1f):** Organization and membership use cases (`CreateOrganization`, `InviteToOrganization`, etc.), API key use cases, profile use cases.

---

## Conventions (same as Plan 1c)

- Use case files: `packages/auth/src/use-cases/<kebab-name>.ts`
- Test files: `packages/auth/tests/use-cases/<kebab-name>.test.ts`
- Every new use case is appended to `packages/auth/src/use-cases/index.ts`
- All imports use `.js` extensions
- TDD flow per task: failing test → verify it fails → implement → verify it passes → build → commit

**Current state at start:** `packages/auth/src/use-cases/index.ts` contains:

```ts
export * from './register-user.js';
export * from './login-with-password.js';
export * from './refresh-session.js';
export * from './logout.js';
export * from './logout-all-sessions.js';
export * from './change-password.js';
```

**Shared email body helpers:** Each use case renders a minimal plain-text and HTML body inline. A simple `renderBasicEmail` helper lives inside each use case file — no shared module in this plan. Plan 3 replaces these with real react-email templates.

**Shared config pattern:** Every request-type use case takes a config shape like:

```ts
{
  appName: string;       // displayed in email subject/body
  appUrl: string;        // base URL for building verification links
  ttlMinutes: number;    // token TTL
}
```

---

## Task 1: `RequestMagicLink` use case

Given an email, mints a `VerificationToken(purpose: 'magic_link')`, deletes any previous pending magic links for that user, and sends an email containing a link `${appUrl}/magic-link?token=<plain>`. Only works for **existing registered users** (no implicit registration).

**Files:**
- Create: `packages/auth/src/use-cases/request-magic-link.ts`
- Create: `packages/auth/tests/use-cases/request-magic-link.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/request-magic-link.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RequestMagicLink } from '../../src/use-cases/request-magic-link.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlMinutes: 15,
};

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
  const useCase = new RequestMagicLink(
    {
      users: env.users,
      verificationTokens: env.verificationTokens,
    },
    {
      tokens: env.tokens,
      clock: env.clock,
      emailSender: env.emails,
    },
    CONFIG,
  );
  return { env, useCase, user };
}

describe('RequestMagicLink', () => {
  it('creates a verification token and sends an email on success', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('magic_link');
    expect(token.userId).toBe(user.id);
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      15 * 60_000,
    );
    expect(token.hashedToken).toBe('hashed:token_1');

    expect(env.emails.sent).toHaveLength(1);
    const msg = env.emails.sent[0]!;
    expect(msg.to).toBe('miguel@example.com');
    expect(msg.subject).toContain('nest-react-kit');
    expect(msg.html).toContain('https://app.test/magic-link?token=token_1');
    expect(msg.text).toContain('https://app.test/magic-link?token=token_1');
  });

  it('normalizes email to lowercase', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'MIGUEL@Example.COM' });
    expect(env.emails.sent[0]?.to).toBe('miguel@example.com');
  });

  it('throws UserNotFoundError for an unknown email', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ email: 'nobody@example.com' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('invalidates pending magic links before minting a new one', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });
    await useCase.execute({ email: 'miguel@example.com' });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const remaining = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(remaining.hashedToken).toBe('hashed:token_2');
  });

  it('does not touch tokens for other purposes', async () => {
    const { env, useCase, user } = await setup();
    await env.verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: 'hashed:other',
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: new Date(env.clock.now().getTime() + 60_000),
    });
    await useCase.execute({ email: 'miguel@example.com' });
    expect(env.verificationTokens.tokens.size).toBe(2);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `request-magic-link.js` cannot be resolved.

- [ ] **Step 3: Implement `RequestMagicLink`**

Create `packages/auth/src/use-cases/request-magic-link.ts`:

```ts
import {
  UserNotFoundError,
  type Clock,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestMagicLinkRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestMagicLinkPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestMagicLinkConfig {
  appName: string;
  appUrl: string;
  ttlMinutes: number;
}

export interface RequestMagicLinkInput {
  email: string;
}

export class RequestMagicLink {
  constructor(
    private readonly repos: RequestMagicLinkRepos,
    private readonly ports: RequestMagicLinkPorts,
    private readonly config: RequestMagicLinkConfig,
  ) {}

  async execute(input: RequestMagicLinkInput): Promise<void> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repos.users.findByEmail(email);
    if (!user) throw new UserNotFoundError();

    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'magic_link',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlMinutes * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: hashed,
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt,
    });

    const link = `${this.config.appUrl}/magic-link?token=${plain}`;
    await this.ports.emailSender.send({
      to: user.email,
      subject: `Your ${this.config.appName} sign-in link`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Click the link below to sign in to ${escapeHtml(
        this.config.appName,
      )}. It expires in ${this.config.ttlMinutes} minutes.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi ${user.name},\n\nClick the link below to sign in to ${this.config.appName}. It expires in ${this.config.ttlMinutes} minutes.\n\n${link}\n`,
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
```

- [ ] **Step 4: Update the barrel**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './request-magic-link.js';
```

- [ ] **Step 5: Run the test — verify it PASSES**

Run: `pnpm --filter @repo/auth test`
Expected: all tests pass.

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/request-magic-link.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/request-magic-link.test.ts
git commit -m "feat(auth): add RequestMagicLink use case"
```

---

## Task 2: `ConsumeMagicLink` use case

Given a plain magic-link token, validates it and creates a `Session` (reusing the same primary-membership logic as `LoginWithPassword`). On success, marks the `VerificationToken` as consumed.

**Files:**
- Create: `packages/auth/src/use-cases/consume-magic-link.ts`
- Create: `packages/auth/tests/use-cases/consume-magic-link.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/consume-magic-link.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  NotAMemberError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConsumeMagicLink } from '../../src/use-cases/consume-magic-link.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

const CONFIG = { refreshTtlDays: 30 };

async function setup() {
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
    password: 'pw-at-least-8',
    name: 'Miguel',
  });
  const useCase = new ConsumeMagicLink(
    {
      users: env.users,
      memberships: env.memberships,
      sessions: env.sessions,
      verificationTokens: env.verificationTokens,
    },
    { tokens: env.tokens, clock: env.clock },
    CONFIG,
  );
  return { env, useCase, user };
}

async function seedMagicToken(
  env: TestEnv,
  userId: string,
  { expired = false }: { expired?: boolean } = {},
) {
  const plain = 'plain-magic';
  const hashed = env.tokens.hash(plain);
  const expiresAt = expired
    ? new Date(env.clock.now().getTime() - 60_000)
    : new Date(env.clock.now().getTime() + 15 * 60_000);
  await env.verificationTokens.create({
    purpose: 'magic_link',
    hashedToken: hashed,
    userId,
    email: null,
    organizationId: null,
    metadata: {},
    expiresAt,
  });
  return plain;
}

describe('ConsumeMagicLink', () => {
  it('creates a session and consumes the token on success', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);

    const result = await useCase.execute({ tokenPlain: plain });

    expect(result.session.userId).toBe(user.id);
    expect(result.refreshTokenPlain).toMatch(/^token_/);
    expect(result.session.hashedRefreshToken).toBe(
      `hashed:${result.refreshTokenPlain}`,
    );
    expect(result.session.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      30 * 86_400_000,
    );

    const stored = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(stored.consumedAt).not.toBeNull();
  });

  it('throws TokenNotFoundError when the token is unknown', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenExpiredError when the token has expired', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id, { expired: true });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenAlreadyConsumedError when the token was already used', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);
    await useCase.execute({ tokenPlain: plain });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws UserNotFoundError if the token refers to a deleted user', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);
    env.users.users.delete(user.id);
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('throws NotAMemberError if the user has no memberships', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seedMagicToken(env, user.id);
    // drop all memberships
    for (const id of Array.from(env.memberships.memberships.keys())) {
      env.memberships.memberships.delete(id);
    }
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects a token whose purpose is not magic_link', async () => {
    const { env, useCase, user } = await setup();
    const plain = 'plain-other';
    await env.verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: env.tokens.hash(plain),
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt: new Date(env.clock.now().getTime() + 60_000),
    });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`
Expected: FAIL — `consume-magic-link.js` missing.

- [ ] **Step 3: Implement `ConsumeMagicLink`**

Create `packages/auth/src/use-cases/consume-magic-link.ts`:

```ts
import {
  NotAMemberError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
  type Clock,
  type MembershipRepository,
  type Session,
  type SessionRepository,
  type TokenGenerator,
  type User,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface ConsumeMagicLinkRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  sessions: SessionRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface ConsumeMagicLinkPorts {
  tokens: TokenGenerator;
  clock: Clock;
}

export interface ConsumeMagicLinkConfig {
  refreshTtlDays: number;
}

export interface ConsumeMagicLinkInput {
  tokenPlain: string;
}

export interface ConsumeMagicLinkOutput {
  user: User;
  session: Session;
  refreshTokenPlain: string;
  currentOrganizationId: string;
}

export class ConsumeMagicLink {
  constructor(
    private readonly repos: ConsumeMagicLinkRepos,
    private readonly ports: ConsumeMagicLinkPorts,
    private readonly config: ConsumeMagicLinkConfig,
  ) {}

  async execute(input: ConsumeMagicLinkInput): Promise<ConsumeMagicLinkOutput> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'magic_link') throw new TokenNotFoundError();

    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }

    if (!token.userId) throw new UserNotFoundError();
    const user = await this.repos.users.findById(token.userId);
    if (!user) throw new UserNotFoundError();

    const memberships = await this.repos.memberships.listByUser(user.id);
    if (memberships.length === 0) throw new NotAMemberError();
    const primary = memberships.find((m) => m.role === 'owner') ?? memberships[0]!;

    await this.repos.verificationTokens.consume(token.id);

    const refresh = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.refreshTtlDays * 86_400_000,
    );
    const session = await this.repos.sessions.create({
      userId: user.id,
      currentOrganizationId: primary.organizationId,
      hashedRefreshToken: refresh.hashed,
      userAgent: null,
      ip: null,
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

- [ ] **Step 4: Update the barrel**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './consume-magic-link.js';
```

- [ ] **Step 5: Test + build + commit**

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/consume-magic-link.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/consume-magic-link.test.ts
git commit -m "feat(auth): add ConsumeMagicLink use case"
```

---

## Task 3: `RequestEmailVerification` use case

Mints a `VerificationToken(purpose: 'email_verification')` for a specific user id, invalidates prior pending ones, sends an email with `${appUrl}/verify-email?token=<plain>`.

**Files:**
- Create: `packages/auth/src/use-cases/request-email-verification.ts`
- Create: `packages/auth/tests/use-cases/request-email-verification.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/request-email-verification.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RequestEmailVerification } from '../../src/use-cases/request-email-verification.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlHours: 24,
};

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
  const useCase = new RequestEmailVerification(
    { users: env.users, verificationTokens: env.verificationTokens },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, user };
}

describe('RequestEmailVerification', () => {
  it('creates a verification token and emails the user', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ userId: user.id });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('email_verification');
    expect(token.userId).toBe(user.id);
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      24 * 60 * 60_000,
    );

    expect(env.emails.sent).toHaveLength(1);
    expect(env.emails.sent[0]?.to).toBe('miguel@example.com');
    expect(env.emails.sent[0]?.html).toContain(
      'https://app.test/verify-email?token=token_1',
    );
  });

  it('throws UserNotFoundError for a missing user', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('invalidates prior pending verification tokens', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ userId: user.id });
    await useCase.execute({ userId: user.id });
    expect(env.verificationTokens.tokens.size).toBe(1);
  });
});
```

- [ ] **Step 2: Run the test — verify it FAILS**

Run: `pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/request-email-verification.ts`:

```ts
import {
  UserNotFoundError,
  type Clock,
  type Id,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestEmailVerificationRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestEmailVerificationPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestEmailVerificationConfig {
  appName: string;
  appUrl: string;
  ttlHours: number;
}

export interface RequestEmailVerificationInput {
  userId: Id;
}

export class RequestEmailVerification {
  constructor(
    private readonly repos: RequestEmailVerificationRepos,
    private readonly ports: RequestEmailVerificationPorts,
    private readonly config: RequestEmailVerificationConfig,
  ) {}

  async execute(input: RequestEmailVerificationInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'email_verification',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlHours * 60 * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'email_verification',
      hashedToken: hashed,
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt,
    });

    const link = `${this.config.appUrl}/verify-email?token=${plain}`;
    await this.ports.emailSender.send({
      to: user.email,
      subject: `Verify your email for ${this.config.appName}`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Please verify your email address for ${escapeHtml(
        this.config.appName,
      )}. This link expires in ${this.config.ttlHours} hours.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi ${user.name},\n\nPlease verify your email address for ${this.config.appName}. This link expires in ${this.config.ttlHours} hours.\n\n${link}\n`,
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
```

- [ ] **Step 4: Barrel**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './request-email-verification.js';
```

- [ ] **Step 5: Test + build + commit**

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/request-email-verification.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/request-email-verification.test.ts
git commit -m "feat(auth): add RequestEmailVerification use case"
```

---

## Task 4: `ConfirmEmailVerification` use case

Validates the token, marks `user.emailVerifiedAt`, and sends a welcome email. Consumes the token.

**Files:**
- Create: `packages/auth/src/use-cases/confirm-email-verification.ts`
- Create: `packages/auth/tests/use-cases/confirm-email-verification.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/confirm-email-verification.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConfirmEmailVerification } from '../../src/use-cases/confirm-email-verification.js';

const CONFIG = { appName: 'nest-react-kit', appUrl: 'https://app.test' };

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
  const useCase = new ConfirmEmailVerification(
    { users: env.users, verificationTokens: env.verificationTokens },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, user };
}

async function seed(
  env: TestEnv,
  userId: string,
  { expired = false, purpose = 'email_verification' as const } = {},
) {
  const plain = 'plain-verify';
  await env.verificationTokens.create({
    purpose,
    hashedToken: env.tokens.hash(plain),
    userId,
    email: null,
    organizationId: null,
    metadata: {},
    expiresAt: expired
      ? new Date(env.clock.now().getTime() - 60_000)
      : new Date(env.clock.now().getTime() + 60 * 60_000),
  });
  return plain;
}

describe('ConfirmEmailVerification', () => {
  it('marks emailVerifiedAt, consumes the token and sends a welcome email', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    await useCase.execute({ tokenPlain: plain });

    const stored = await env.users.findById(user.id);
    expect(stored?.emailVerifiedAt).not.toBeNull();

    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.consumedAt).not.toBeNull();

    expect(env.emails.sent).toHaveLength(1);
    const msg = env.emails.sent[0]!;
    expect(msg.to).toBe('miguel@example.com');
    expect(msg.subject.toLowerCase()).toContain('welcome');
  });

  it('throws TokenNotFoundError for unknown tokens', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenExpiredError for an expired token', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { expired: true });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenAlreadyConsumedError on second use', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    await useCase.execute({ tokenPlain: plain });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws TokenNotFoundError when the purpose does not match', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { purpose: 'password_reset' });
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws UserNotFoundError if the user was deleted', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    env.users.users.delete(user.id);
    await expect(
      useCase.execute({ tokenPlain: plain }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/confirm-email-verification.ts`:

```ts
import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
  type Clock,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface ConfirmEmailVerificationRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface ConfirmEmailVerificationPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface ConfirmEmailVerificationConfig {
  appName: string;
  appUrl: string;
}

export interface ConfirmEmailVerificationInput {
  tokenPlain: string;
}

export class ConfirmEmailVerification {
  constructor(
    private readonly repos: ConfirmEmailVerificationRepos,
    private readonly ports: ConfirmEmailVerificationPorts,
    private readonly config: ConfirmEmailVerificationConfig,
  ) {}

  async execute(input: ConfirmEmailVerificationInput): Promise<void> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'email_verification') {
      throw new TokenNotFoundError();
    }
    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }

    if (!token.userId) throw new UserNotFoundError();
    const user = await this.repos.users.findById(token.userId);
    if (!user) throw new UserNotFoundError();

    await this.repos.users.update(user.id, {
      emailVerifiedAt: this.ports.clock.now(),
    });
    await this.repos.verificationTokens.consume(token.id);

    await this.ports.emailSender.send({
      to: user.email,
      subject: `Welcome to ${this.config.appName}`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Your email has been verified. Welcome to ${escapeHtml(
        this.config.appName,
      )}! You can sign in at <a href="${this.config.appUrl}">${this.config.appUrl}</a>.</p>`,
      text: `Hi ${user.name},\n\nYour email has been verified. Welcome to ${this.config.appName}! You can sign in at ${this.config.appUrl}.\n`,
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './confirm-email-verification.js';
```

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/confirm-email-verification.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/confirm-email-verification.test.ts
git commit -m "feat(auth): add ConfirmEmailVerification use case"
```

---

## Task 5: `RequestPasswordReset` use case

Mints a `VerificationToken(purpose: 'password_reset')`, invalidates prior pending ones, sends an email with the reset link. **Silent-success for unknown emails** (no `UserNotFoundError`) to prevent email enumeration.

**Files:**
- Create: `packages/auth/src/use-cases/request-password-reset.ts`
- Create: `packages/auth/tests/use-cases/request-password-reset.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/request-password-reset.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RequestPasswordReset } from '../../src/use-cases/request-password-reset.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlMinutes: 30,
};

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:old',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const useCase = new RequestPasswordReset(
    { users: env.users, verificationTokens: env.verificationTokens },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, user };
}

describe('RequestPasswordReset', () => {
  it('creates a token and sends an email for a known user', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('password_reset');
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      30 * 60_000,
    );

    expect(env.emails.sent).toHaveLength(1);
    expect(env.emails.sent[0]?.html).toContain(
      'https://app.test/reset-password?token=token_1',
    );
  });

  it('silently succeeds for an unknown email (no enumeration)', async () => {
    const { env, useCase } = await setup();
    await expect(
      useCase.execute({ email: 'nobody@example.com' }),
    ).resolves.toBeUndefined();
    expect(env.verificationTokens.tokens.size).toBe(0);
    expect(env.emails.sent).toHaveLength(0);
  });

  it('invalidates prior pending reset tokens', async () => {
    const { env, useCase } = await setup();
    await useCase.execute({ email: 'miguel@example.com' });
    await useCase.execute({ email: 'miguel@example.com' });
    expect(env.verificationTokens.tokens.size).toBe(1);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/request-password-reset.ts`:

```ts
import {
  type Clock,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestPasswordResetRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestPasswordResetPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestPasswordResetConfig {
  appName: string;
  appUrl: string;
  ttlMinutes: number;
}

export interface RequestPasswordResetInput {
  email: string;
}

export class RequestPasswordReset {
  constructor(
    private readonly repos: RequestPasswordResetRepos,
    private readonly ports: RequestPasswordResetPorts,
    private readonly config: RequestPasswordResetConfig,
  ) {}

  async execute(input: RequestPasswordResetInput): Promise<void> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repos.users.findByEmail(email);
    if (!user) return; // silent success to prevent enumeration

    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'password_reset',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlMinutes * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: hashed,
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt,
    });

    const link = `${this.config.appUrl}/reset-password?token=${plain}`;
    await this.ports.emailSender.send({
      to: user.email,
      subject: `Reset your ${this.config.appName} password`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>A password reset was requested for your ${escapeHtml(
        this.config.appName,
      )} account. If this was you, click the link below. It expires in ${this.config.ttlMinutes} minutes.</p><p><a href="${link}">${link}</a></p><p>If you did not request this, you can ignore this email.</p>`,
      text: `Hi ${user.name},\n\nA password reset was requested for your ${this.config.appName} account. If this was you, click the link below. It expires in ${this.config.ttlMinutes} minutes.\n\n${link}\n\nIf you did not request this, you can ignore this email.\n`,
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './request-password-reset.js';
```

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/request-password-reset.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/request-password-reset.test.ts
git commit -m "feat(auth): add RequestPasswordReset use case"
```

---

## Task 6: `ConsumePasswordReset` use case

Validates the token, hashes the new password, persists it, consumes the token, and invalidates every session for the user.

**Files:**
- Create: `packages/auth/src/use-cases/consume-password-reset.ts`
- Create: `packages/auth/tests/use-cases/consume-password-reset.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/auth/tests/use-cases/consume-password-reset.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { ConsumePasswordReset } from '../../src/use-cases/consume-password-reset.js';

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:old-pw',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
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
  const useCase = new ConsumePasswordReset(
    {
      users: env.users,
      sessions: env.sessions,
      verificationTokens: env.verificationTokens,
    },
    { hasher: env.hasher, tokens: env.tokens, clock: env.clock },
    {},
  );
  return { env, useCase, user };
}

async function seed(
  env: TestEnv,
  userId: string,
  { expired = false, purpose = 'password_reset' as const } = {},
) {
  const plain = 'plain-reset';
  await env.verificationTokens.create({
    purpose,
    hashedToken: env.tokens.hash(plain),
    userId,
    email: null,
    organizationId: null,
    metadata: {},
    expiresAt: expired
      ? new Date(env.clock.now().getTime() - 60_000)
      : new Date(env.clock.now().getTime() + 30 * 60_000),
  });
  return plain;
}

describe('ConsumePasswordReset', () => {
  it('updates the password, consumes the token and invalidates sessions', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);

    await useCase.execute({ tokenPlain: plain, newPassword: 'brand-new-pw' });

    const stored = await env.users.findById(user.id);
    expect(stored?.hashedPassword).toBe('fake:brand-new-pw');

    expect(env.sessions.sessions.size).toBe(0);

    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.consumedAt).not.toBeNull();
  });

  it('throws TokenNotFoundError for an unknown token', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope', newPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws TokenExpiredError for an expired token', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { expired: true });
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'brand-new-pw' }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('throws TokenAlreadyConsumedError on second use', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    await useCase.execute({ tokenPlain: plain, newPassword: 'brand-new-pw' });
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'another' }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });

  it('throws TokenNotFoundError when the purpose does not match', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id, { purpose: 'magic_link' });
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('throws UserNotFoundError when the user has been deleted', async () => {
    const { env, useCase, user } = await setup();
    const plain = await seed(env, user.id);
    env.users.users.delete(user.id);
    await expect(
      useCase.execute({ tokenPlain: plain, newPassword: 'whatever' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/consume-password-reset.ts`:

```ts
import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
  type Clock,
  type PasswordHasher,
  type SessionRepository,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface ConsumePasswordResetRepos {
  users: UserRepository;
  sessions: SessionRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface ConsumePasswordResetPorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
}

export type ConsumePasswordResetConfig = Record<string, never>;

export interface ConsumePasswordResetInput {
  tokenPlain: string;
  newPassword: string;
}

export class ConsumePasswordReset {
  constructor(
    private readonly repos: ConsumePasswordResetRepos,
    private readonly ports: ConsumePasswordResetPorts,
    private readonly _config: ConsumePasswordResetConfig,
  ) {}

  async execute(input: ConsumePasswordResetInput): Promise<void> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'password_reset') {
      throw new TokenNotFoundError();
    }
    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }

    if (!token.userId) throw new UserNotFoundError();
    const user = await this.repos.users.findById(token.userId);
    if (!user) throw new UserNotFoundError();

    const hashedPassword = await this.ports.hasher.hash(input.newPassword);
    await this.repos.users.update(user.id, {
      hashedPassword,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await this.repos.verificationTokens.consume(token.id);
    await this.repos.sessions.deleteAllForUser(user.id);
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append to `packages/auth/src/use-cases/index.ts`:

```ts
export * from './consume-password-reset.js';
```

Final barrel:

```ts
export * from './register-user.js';
export * from './login-with-password.js';
export * from './refresh-session.js';
export * from './logout.js';
export * from './logout-all-sessions.js';
export * from './change-password.js';
export * from './request-magic-link.js';
export * from './consume-magic-link.js';
export * from './request-email-verification.js';
export * from './confirm-email-verification.js';
export * from './request-password-reset.js';
export * from './consume-password-reset.js';
```

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/consume-password-reset.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/consume-password-reset.test.ts
git commit -m "feat(auth): add ConsumePasswordReset use case"
```

---

## Task 7: Final verification

- [ ] **Step 1: Full monorepo build**

Run: `pnpm build`
Expected: 4/4 tasks successful.

- [ ] **Step 2: Full auth test run**

Run: `pnpm --filter @repo/auth test`
Expected: all tests pass — the 52 existing from Plans 1b+1c plus the ~25 new ones added in this plan.

- [ ] **Step 3: Verify barrel at runtime**

Run from repo root:

```bash
node --input-type=module --eval "import * as a from '@repo/auth'; console.log(Object.keys(a).sort().join('\n'));"
```

Expected to include:

```
ChangePassword
ConfirmEmailVerification
ConsumeMagicLink
ConsumePasswordReset
LoginWithPassword
Logout
LogoutAllSessions
RefreshSession
RegisterUser
RequestEmailVerification
RequestMagicLink
RequestPasswordReset
ROLE_SCOPES
SCOPES
can
```

- [ ] **Step 4: Confirm plan complete**

`@repo/auth` now covers all six email/password flows in addition to identity/session. The only remaining categories are organizations/memberships (Plan 1e) and API keys/profile (Plan 1f).
