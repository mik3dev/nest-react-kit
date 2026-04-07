# Plan 1e — Organizations & Memberships Use Cases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the seven organization and membership use cases of `@repo/auth` with full TDD: `CreateOrganization`, `SwitchCurrentOrganization`, `InviteToOrganization`, `AcceptInvitation`, `UpdateMemberRole`, `RemoveMember`, `ListOrganizationMembers`.

**Tech Stack:** TypeScript 5.6, Vitest, `@repo/core`, `@repo/auth`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§5)

**Milestone:** All new tests green plus the 82 existing ones from Plans 1b/1c/1d.

**Out of scope (in Plan 1f):** API keys, `UpdateUserProfile`, `ListUserSessions`.

---

## Conventions (same as prior plans)

- Use case files: `packages/auth/src/use-cases/<kebab-name>.ts`
- Tests: `packages/auth/tests/use-cases/<kebab-name>.test.ts`
- Append to `packages/auth/src/use-cases/index.ts`
- All imports `.js`
- TDD per task: failing test → fail → implement → pass → build → commit

**Current barrel state:** contains the 12 use cases from Plans 1c/1d.

**Authorization helper:** Authorization for these use cases is enforced inside the use case itself (not via `Principal`/`can()` which is HTTP-layer). Each task checks the actor's membership role explicitly.

---

## Task 1: `CreateOrganization` use case

Creates a new (non-personal) organization with an owner membership for the requesting user. Slug derived from name with collision suffixes.

**Files:**
- Create: `packages/auth/src/use-cases/create-organization.ts`
- Create: `packages/auth/tests/use-cases/create-organization.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/create-organization.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { CreateOrganization } from '../../src/use-cases/create-organization.js';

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
  const useCase = new CreateOrganization(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    {},
    {},
  );
  return { env, useCase, user };
}

describe('CreateOrganization', () => {
  it('creates a non-personal organization and owner membership', async () => {
    const { env, useCase, user } = await setup();
    const { organization, membership } = await useCase.execute({
      userId: user.id,
      name: 'Acme Corp',
    });

    expect(organization.name).toBe('Acme Corp');
    expect(organization.slug).toBe('acme-corp');
    expect(organization.isPersonal).toBe(false);
    expect(membership.userId).toBe(user.id);
    expect(membership.organizationId).toBe(organization.id);
    expect(membership.role).toBe('owner');

    expect(env.organizations.organizations.size).toBe(1);
    expect(env.memberships.memberships.size).toBe(1);
  });

  it('generates a unique slug when the first choice is taken', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ userId: user.id, name: 'Acme Corp' });
    const { organization } = await useCase.execute({
      userId: user.id,
      name: 'Acme Corp',
    });
    expect(organization.slug).toBe('acme-corp-2');
    expect(env.organizations.organizations.size).toBe(2);
  });

  it('falls back to "workspace" when name produces an empty slug', async () => {
    const { useCase, user } = await setup();
    const { organization } = await useCase.execute({
      userId: user.id,
      name: '!!!',
    });
    expect(organization.slug).toBe('workspace');
  });

  it('throws UserNotFoundError when actor user is missing', async () => {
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

Create `packages/auth/src/use-cases/create-organization.ts`:

```ts
import {
  UserNotFoundError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
  type UnitOfWork,
  type UserRepository,
} from '@repo/core';

export interface CreateOrganizationRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  uow: UnitOfWork;
}

export type CreateOrganizationPorts = Record<string, never>;
export type CreateOrganizationConfig = Record<string, never>;

export interface CreateOrganizationInput {
  userId: Id;
  name: string;
}

export interface CreateOrganizationOutput {
  organization: Organization;
  membership: Membership;
}

export class CreateOrganization {
  constructor(
    private readonly repos: CreateOrganizationRepos,
    private readonly _ports: CreateOrganizationPorts,
    private readonly _config: CreateOrganizationConfig,
  ) {}

  async execute(
    input: CreateOrganizationInput,
  ): Promise<CreateOrganizationOutput> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    return this.repos.uow.run(async () => {
      const slug = await this.pickAvailableSlug(input.name);
      const organization = await this.repos.organizations.create({
        name: input.name,
        slug,
        isPersonal: false,
      });
      const membership = await this.repos.memberships.create({
        userId: user.id,
        organizationId: organization.id,
        role: 'owner',
      });
      return { organization, membership };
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

- [ ] **Step 4: Append to barrel + test + build + commit**

Append `export * from './create-organization.js';` to `packages/auth/src/use-cases/index.ts`.

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/create-organization.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/create-organization.test.ts
git commit -m "feat(auth): add CreateOrganization use case"
```

---

## Task 2: `SwitchCurrentOrganization` use case

Validates that the user is a member of the target organization, then updates `session.currentOrganizationId`.

**Files:**
- Create: `packages/auth/src/use-cases/switch-current-organization.ts`
- Create: `packages/auth/tests/use-cases/switch-current-organization.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/switch-current-organization.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { NotAMemberError, SessionNotFoundError } from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { SwitchCurrentOrganization } from '../../src/use-cases/switch-current-organization.js';

async function seedSession(env: TestEnv, userId: string, orgId: string) {
  return env.sessions.create({
    userId,
    currentOrganizationId: orgId,
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(env.clock.now().getTime() + 86_400_000),
  });
}

async function setup() {
  const env = buildTestEnv();
  const userId = 'u1';
  const org1 = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: true,
  });
  const org2 = await env.organizations.create({
    name: 'B',
    slug: 'b',
    isPersonal: false,
  });
  await env.memberships.create({
    userId,
    organizationId: org1.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId,
    organizationId: org2.id,
    role: 'admin',
  });
  const session = await seedSession(env, userId, org1.id);
  const useCase = new SwitchCurrentOrganization(
    { sessions: env.sessions, memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, userId, session, org1, org2 };
}

describe('SwitchCurrentOrganization', () => {
  it('updates session.currentOrganizationId for a valid membership', async () => {
    const { env, useCase, userId, session, org2 } = await setup();
    await useCase.execute({
      sessionId: session.id,
      userId,
      organizationId: org2.id,
    });
    const stored = await env.sessions.findById(session.id);
    expect(stored?.currentOrganizationId).toBe(org2.id);
  });

  it('throws SessionNotFoundError for an unknown session', async () => {
    const { useCase, userId, org2 } = await setup();
    await expect(
      useCase.execute({
        sessionId: 'nope',
        userId,
        organizationId: org2.id,
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws SessionNotFoundError when the session belongs to another user', async () => {
    const { env, useCase, userId, org2 } = await setup();
    const otherSession = await seedSession(env, 'u2', org2.id);
    await expect(
      useCase.execute({
        sessionId: otherSession.id,
        userId,
        organizationId: org2.id,
      }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('throws NotAMemberError when the user is not a member of the target org', async () => {
    const { env, useCase, userId, session } = await setup();
    const stranger = await env.organizations.create({
      name: 'X',
      slug: 'x',
      isPersonal: false,
    });
    await expect(
      useCase.execute({
        sessionId: session.id,
        userId,
        organizationId: stranger.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/switch-current-organization.ts`:

```ts
import {
  NotAMemberError,
  SessionNotFoundError,
  type Id,
  type MembershipRepository,
  type SessionRepository,
} from '@repo/core';

export interface SwitchCurrentOrganizationRepos {
  sessions: SessionRepository;
  memberships: MembershipRepository;
}

export type SwitchCurrentOrganizationPorts = Record<string, never>;
export type SwitchCurrentOrganizationConfig = Record<string, never>;

export interface SwitchCurrentOrganizationInput {
  sessionId: Id;
  userId: Id;
  organizationId: Id;
}

export class SwitchCurrentOrganization {
  constructor(
    private readonly repos: SwitchCurrentOrganizationRepos,
    private readonly _ports: SwitchCurrentOrganizationPorts,
    private readonly _config: SwitchCurrentOrganizationConfig,
  ) {}

  async execute(input: SwitchCurrentOrganizationInput): Promise<void> {
    const session = await this.repos.sessions.findById(input.sessionId);
    if (!session || session.userId !== input.userId) {
      throw new SessionNotFoundError();
    }
    const membership = await this.repos.memberships.findByUserAndOrg(
      input.userId,
      input.organizationId,
    );
    if (!membership) throw new NotAMemberError();

    await this.repos.sessions.update(session.id, {
      currentOrganizationId: input.organizationId,
    });
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './switch-current-organization.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/switch-current-organization.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/switch-current-organization.test.ts
git commit -m "feat(auth): add SwitchCurrentOrganization use case"
```

---

## Task 3: `InviteToOrganization` use case

Mints a `VerificationToken(purpose: 'organization_invitation')` carrying the invited email, target org, and intended role in `metadata`. Validates that the inviter is `owner` or `admin` of that organization. Sends an invitation email.

**Files:**
- Create: `packages/auth/src/use-cases/invite-to-organization.ts`
- Create: `packages/auth/tests/use-cases/invite-to-organization.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/invite-to-organization.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  NotAMemberError,
  OrganizationNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { InviteToOrganization } from '../../src/use-cases/invite-to-organization.js';

const CONFIG = {
  appName: 'nest-react-kit',
  appUrl: 'https://app.test',
  ttlDays: 7,
};

async function setup() {
  const env = buildTestEnv();
  const inviter = await env.users.create({
    email: 'owner@example.com',
    hashedPassword: 'fake:pw',
    name: 'Owner',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: inviter.id,
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new InviteToOrganization(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      verificationTokens: env.verificationTokens,
    },
    { tokens: env.tokens, clock: env.clock, emailSender: env.emails },
    CONFIG,
  );
  return { env, useCase, inviter, org };
}

describe('InviteToOrganization', () => {
  it('mints an invitation token and sends an email', async () => {
    const { env, useCase, inviter, org } = await setup();
    await useCase.execute({
      actorUserId: inviter.id,
      organizationId: org.id,
      email: 'New@Example.COM',
      role: 'admin',
    });

    expect(env.verificationTokens.tokens.size).toBe(1);
    const token = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(token.purpose).toBe('organization_invitation');
    expect(token.email).toBe('new@example.com');
    expect(token.organizationId).toBe(org.id);
    expect(token.metadata).toEqual({ role: 'admin', inviterUserId: inviter.id });
    expect(token.expiresAt.getTime() - env.clock.now().getTime()).toBe(
      7 * 86_400_000,
    );

    expect(env.emails.sent).toHaveLength(1);
    const msg = env.emails.sent[0]!;
    expect(msg.to).toBe('new@example.com');
    expect(msg.html).toContain('https://app.test/accept-invitation?token=token_1');
    expect(msg.html).toContain('Acme');
  });

  it('allows admin actors to invite', async () => {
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

    await useCase.execute({
      actorUserId: admin.id,
      organizationId: org.id,
      email: 'x@example.com',
      role: 'member',
    });

    expect(env.verificationTokens.tokens.size).toBe(1);
  });

  it('rejects non-member actors', async () => {
    const { env, useCase, org } = await setup();
    const stranger = await env.users.create({
      email: 'stranger@example.com',
      hashedPassword: 'fake:pw',
      name: 'Stranger',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      useCase.execute({
        actorUserId: stranger.id,
        organizationId: org.id,
        email: 'x@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects member actors that are not owner/admin', async () => {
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
        email: 'x@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('throws OrganizationNotFoundError for unknown org', async () => {
    const { useCase, inviter } = await setup();
    await expect(
      useCase.execute({
        actorUserId: inviter.id,
        organizationId: 'nope',
        email: 'x@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(OrganizationNotFoundError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/invite-to-organization.ts`:

```ts
import {
  NotAMemberError,
  OrganizationNotFoundError,
  type Clock,
  type Id,
  type MembershipRepository,
  type OrganizationRepository,
  type Role,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface InviteToOrganizationRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface InviteToOrganizationPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface InviteToOrganizationConfig {
  appName: string;
  appUrl: string;
  ttlDays: number;
}

export interface InviteToOrganizationInput {
  actorUserId: Id;
  organizationId: Id;
  email: string;
  role: Role;
}

export class InviteToOrganization {
  constructor(
    private readonly repos: InviteToOrganizationRepos,
    private readonly ports: InviteToOrganizationPorts,
    private readonly config: InviteToOrganizationConfig,
  ) {}

  async execute(input: InviteToOrganizationInput): Promise<void> {
    const organization = await this.repos.organizations.findById(
      input.organizationId,
    );
    if (!organization) throw new OrganizationNotFoundError();

    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actorMembership || (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')) {
      throw new NotAMemberError();
    }

    const email = input.email.toLowerCase().trim();
    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlDays * 86_400_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: hashed,
      userId: null,
      email,
      organizationId: organization.id,
      metadata: { role: input.role, inviterUserId: input.actorUserId },
      expiresAt,
    });

    const link = `${this.config.appUrl}/accept-invitation?token=${plain}`;
    await this.ports.emailSender.send({
      to: email,
      subject: `You have been invited to ${organization.name} on ${this.config.appName}`,
      html: `<p>Hi,</p><p>You have been invited to join <strong>${escapeHtml(
        organization.name,
      )}</strong> on ${escapeHtml(this.config.appName)} as <strong>${escapeHtml(
        input.role,
      )}</strong>. The invitation expires in ${this.config.ttlDays} days.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi,\n\nYou have been invited to join ${organization.name} on ${this.config.appName} as ${input.role}. The invitation expires in ${this.config.ttlDays} days.\n\n${link}\n`,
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

Append `export * from './invite-to-organization.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/invite-to-organization.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/invite-to-organization.test.ts
git commit -m "feat(auth): add InviteToOrganization use case"
```

---

## Task 4: `AcceptInvitation` use case

Validates the invitation token. If a user with that email already exists, creates a `Membership` for them. If not, the caller must supply registration data (`name` + `password`) and the use case calls `RegisterUser`-equivalent logic inline (creates User without auto-org since they're joining via invitation).

**Files:**
- Create: `packages/auth/src/use-cases/accept-invitation.ts`
- Create: `packages/auth/tests/use-cases/accept-invitation.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/accept-invitation.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  EmailAlreadyRegisteredError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
} from '@repo/core';
import { buildTestEnv, type TestEnv } from '../doubles/build-test-env.js';
import { AcceptInvitation } from '../../src/use-cases/accept-invitation.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'Acme',
    slug: 'acme',
    isPersonal: false,
  });
  const inviter = await env.users.create({
    email: 'owner@example.com',
    hashedPassword: 'fake:pw',
    name: 'Owner',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  await env.memberships.create({
    userId: inviter.id,
    organizationId: org.id,
    role: 'owner',
  });
  const useCase = new AcceptInvitation(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      verificationTokens: env.verificationTokens,
      uow: env.uow,
    },
    { hasher: env.hasher, tokens: env.tokens, clock: env.clock },
    {},
  );
  return { env, useCase, org, inviter };
}

async function seedInvitation(
  env: TestEnv,
  email: string,
  organizationId: string,
  role: 'owner' | 'admin' | 'member',
  { expired = false }: { expired?: boolean } = {},
) {
  const plain = 'plain-invite';
  await env.verificationTokens.create({
    purpose: 'organization_invitation',
    hashedToken: env.tokens.hash(plain),
    userId: null,
    email: email.toLowerCase(),
    organizationId,
    metadata: { role, inviterUserId: 'someone' },
    expiresAt: expired
      ? new Date(env.clock.now().getTime() - 60_000)
      : new Date(env.clock.now().getTime() + 7 * 86_400_000),
  });
  return plain;
}

describe('AcceptInvitation', () => {
  it('adds an existing user as a member with the invited role', async () => {
    const { env, useCase, org } = await setup();
    const existing = await env.users.create({
      email: 'invitee@example.com',
      hashedPassword: 'fake:pw',
      name: 'Invitee',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'invitee@example.com', org.id, 'admin');

    const result = await useCase.execute({
      tokenPlain: plain,
      mode: 'existing-user',
    });

    expect(result.userId).toBe(existing.id);
    expect(result.membership.organizationId).toBe(org.id);
    expect(result.membership.role).toBe('admin');

    const consumed = Array.from(env.verificationTokens.tokens.values())[0]!;
    expect(consumed.consumedAt).not.toBeNull();
  });

  it('registers a new user and adds them when mode is register', async () => {
    const { env, useCase, org } = await setup();
    const plain = await seedInvitation(env, 'new@example.com', org.id, 'member');

    const result = await useCase.execute({
      tokenPlain: plain,
      mode: 'register',
      name: 'New',
      password: 'pw-at-least-8',
    });

    const user = await env.users.findByEmail('new@example.com');
    expect(user).not.toBeNull();
    expect(user?.hashedPassword).toBe('fake:pw-at-least-8');
    expect(user?.name).toBe('New');
    expect(result.userId).toBe(user?.id);
    expect(result.membership.role).toBe('member');
    // No personal org auto-created when joining via invitation
    expect(env.organizations.organizations.size).toBe(1);
  });

  it('throws EmailAlreadyRegisteredError when register mode is used for existing email', async () => {
    const { env, useCase, org } = await setup();
    await env.users.create({
      email: 'invitee@example.com',
      hashedPassword: 'fake:pw',
      name: 'Existing',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'invitee@example.com', org.id, 'admin');
    await expect(
      useCase.execute({
        tokenPlain: plain,
        mode: 'register',
        name: 'X',
        password: 'pw-at-least-8',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('throws TokenNotFoundError when register mode is used but no user exists yet', async () => {
    const { env, useCase, org } = await setup();
    const plain = await seedInvitation(env, 'ghost@example.com', org.id, 'member');
    await expect(
      useCase.execute({
        tokenPlain: plain,
        mode: 'existing-user',
      }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('rejects unknown tokens', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ tokenPlain: 'nope', mode: 'existing-user' }),
    ).rejects.toBeInstanceOf(TokenNotFoundError);
  });

  it('rejects expired tokens', async () => {
    const { env, useCase, org } = await setup();
    await env.users.create({
      email: 'i@example.com',
      hashedPassword: 'fake:pw',
      name: 'I',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'i@example.com', org.id, 'member', {
      expired: true,
    });
    await expect(
      useCase.execute({ tokenPlain: plain, mode: 'existing-user' }),
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('rejects already-consumed tokens', async () => {
    const { env, useCase, org } = await setup();
    await env.users.create({
      email: 'i@example.com',
      hashedPassword: 'fake:pw',
      name: 'I',
      emailVerifiedAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const plain = await seedInvitation(env, 'i@example.com', org.id, 'member');
    await useCase.execute({ tokenPlain: plain, mode: 'existing-user' });
    await expect(
      useCase.execute({ tokenPlain: plain, mode: 'existing-user' }),
    ).rejects.toBeInstanceOf(TokenAlreadyConsumedError);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/accept-invitation.ts`:

```ts
import {
  EmailAlreadyRegisteredError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  type Clock,
  type Id,
  type Membership,
  type MembershipRepository,
  type OrganizationRepository,
  type PasswordHasher,
  type Role,
  type TokenGenerator,
  type UnitOfWork,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface AcceptInvitationRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  verificationTokens: VerificationTokenRepository;
  uow: UnitOfWork;
}

export interface AcceptInvitationPorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
}

export type AcceptInvitationConfig = Record<string, never>;

export type AcceptInvitationInput =
  | { tokenPlain: string; mode: 'existing-user' }
  | {
      tokenPlain: string;
      mode: 'register';
      name: string;
      password: string;
    };

export interface AcceptInvitationOutput {
  userId: Id;
  membership: Membership;
}

export class AcceptInvitation {
  constructor(
    private readonly repos: AcceptInvitationRepos,
    private readonly ports: AcceptInvitationPorts,
    private readonly _config: AcceptInvitationConfig,
  ) {}

  async execute(input: AcceptInvitationInput): Promise<AcceptInvitationOutput> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'organization_invitation') {
      throw new TokenNotFoundError();
    }
    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }
    if (!token.email || !token.organizationId) throw new TokenNotFoundError();

    const role = (token.metadata as { role?: Role }).role ?? 'member';
    const email = token.email;
    const organizationId = token.organizationId;

    return this.repos.uow.run(async () => {
      let userId: Id;

      if (input.mode === 'existing-user') {
        const existing = await this.repos.users.findByEmail(email);
        if (!existing) throw new TokenNotFoundError();
        userId = existing.id;
      } else {
        const existing = await this.repos.users.findByEmail(email);
        if (existing) throw new EmailAlreadyRegisteredError();
        const hashedPassword = await this.ports.hasher.hash(input.password);
        const created = await this.repos.users.create({
          email,
          hashedPassword,
          name: input.name,
          emailVerifiedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        });
        userId = created.id;
      }

      const membership = await this.repos.memberships.create({
        userId,
        organizationId,
        role,
      });

      await this.repos.verificationTokens.consume(token.id);

      return { userId, membership };
    });
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './accept-invitation.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/accept-invitation.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/accept-invitation.test.ts
git commit -m "feat(auth): add AcceptInvitation use case"
```

---

## Task 5: `UpdateMemberRole` use case

Updates the role of a membership. Actor must be `owner`. Cannot demote the last owner.

**Files:**
- Create: `packages/auth/src/use-cases/update-member-role.ts`
- Create: `packages/auth/tests/use-cases/update-member-role.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/update-member-role.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { UpdateMemberRole } from '../../src/use-cases/update-member-role.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: false,
  });
  const owner = await env.memberships.create({
    userId: 'owner-1',
    organizationId: org.id,
    role: 'owner',
  });
  const member = await env.memberships.create({
    userId: 'member-1',
    organizationId: org.id,
    role: 'member',
  });
  const useCase = new UpdateMemberRole(
    { memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, org, owner, member };
}

describe('UpdateMemberRole', () => {
  it('promotes a member to admin when actor is owner', async () => {
    const { env, useCase, org, member } = await setup();
    await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      membershipId: member.id,
      role: 'admin',
    });
    const updated = await env.memberships.findById(member.id);
    expect(updated?.role).toBe('admin');
  });

  it('rejects actor that is not an owner', async () => {
    const { env, useCase, org, member } = await setup();
    await env.memberships.create({
      userId: 'admin-1',
      organizationId: org.id,
      role: 'admin',
    });
    await expect(
      useCase.execute({
        actorUserId: 'admin-1',
        organizationId: org.id,
        membershipId: member.id,
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects when membership belongs to a different organization', async () => {
    const { env, useCase, member } = await setup();
    const other = await env.organizations.create({
      name: 'B',
      slug: 'b',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: 'owner-1',
      organizationId: other.id,
      role: 'owner',
    });
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: other.id,
        membershipId: member.id,
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('prevents demoting the last owner', async () => {
    const { useCase, org, owner } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        membershipId: owner.id,
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(CannotRemoveLastOwnerError);
  });

  it('allows demoting an owner when more than one exists', async () => {
    const { env, useCase, org, owner } = await setup();
    await env.memberships.create({
      userId: 'owner-2',
      organizationId: org.id,
      role: 'owner',
    });
    await useCase.execute({
      actorUserId: 'owner-2',
      organizationId: org.id,
      membershipId: owner.id,
      role: 'admin',
    });
    const updated = await env.memberships.findById(owner.id);
    expect(updated?.role).toBe('admin');
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/update-member-role.ts`:

```ts
import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
  type Id,
  type MembershipRepository,
  type Role,
} from '@repo/core';

export interface UpdateMemberRoleRepos {
  memberships: MembershipRepository;
}

export type UpdateMemberRolePorts = Record<string, never>;
export type UpdateMemberRoleConfig = Record<string, never>;

export interface UpdateMemberRoleInput {
  actorUserId: Id;
  organizationId: Id;
  membershipId: Id;
  role: Role;
}

export class UpdateMemberRole {
  constructor(
    private readonly repos: UpdateMemberRoleRepos,
    private readonly _ports: UpdateMemberRolePorts,
    private readonly _config: UpdateMemberRoleConfig,
  ) {}

  async execute(input: UpdateMemberRoleInput): Promise<void> {
    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actorMembership || actorMembership.role !== 'owner') {
      throw new NotAMemberError();
    }

    const target = await this.repos.memberships.findById(input.membershipId);
    if (!target || target.organizationId !== input.organizationId) {
      throw new NotAMemberError();
    }

    if (target.role === 'owner' && input.role !== 'owner') {
      const ownerCount = await this.repos.memberships.countOwners(
        input.organizationId,
      );
      if (ownerCount <= 1) throw new CannotRemoveLastOwnerError();
    }

    await this.repos.memberships.updateRole(target.id, input.role);
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './update-member-role.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/update-member-role.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/update-member-role.test.ts
git commit -m "feat(auth): add UpdateMemberRole use case"
```

---

## Task 6: `RemoveMember` use case

Deletes a membership. Actor must be `owner` or `admin`. Cannot remove the last owner.

**Files:**
- Create: `packages/auth/src/use-cases/remove-member.ts`
- Create: `packages/auth/tests/use-cases/remove-member.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/remove-member.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
} from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RemoveMember } from '../../src/use-cases/remove-member.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: false,
  });
  const owner = await env.memberships.create({
    userId: 'owner-1',
    organizationId: org.id,
    role: 'owner',
  });
  const member = await env.memberships.create({
    userId: 'member-1',
    organizationId: org.id,
    role: 'member',
  });
  const useCase = new RemoveMember(
    { memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, org, owner, member };
}

describe('RemoveMember', () => {
  it('removes a regular member when actor is owner', async () => {
    const { env, useCase, org, member } = await setup();
    await useCase.execute({
      actorUserId: 'owner-1',
      organizationId: org.id,
      membershipId: member.id,
    });
    expect(await env.memberships.findById(member.id)).toBeNull();
  });

  it('allows admin to remove a member', async () => {
    const { env, useCase, org, member } = await setup();
    await env.memberships.create({
      userId: 'admin-1',
      organizationId: org.id,
      role: 'admin',
    });
    await useCase.execute({
      actorUserId: 'admin-1',
      organizationId: org.id,
      membershipId: member.id,
    });
    expect(await env.memberships.findById(member.id)).toBeNull();
  });

  it('rejects regular members as actors', async () => {
    const { useCase, org, member } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'member-1',
        organizationId: org.id,
        membershipId: member.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('rejects when membership belongs to a different organization', async () => {
    const { env, useCase, member } = await setup();
    const other = await env.organizations.create({
      name: 'B',
      slug: 'b',
      isPersonal: false,
    });
    await env.memberships.create({
      userId: 'owner-1',
      organizationId: other.id,
      role: 'owner',
    });
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: other.id,
        membershipId: member.id,
      }),
    ).rejects.toBeInstanceOf(NotAMemberError);
  });

  it('prevents removing the last owner', async () => {
    const { useCase, org, owner } = await setup();
    await expect(
      useCase.execute({
        actorUserId: 'owner-1',
        organizationId: org.id,
        membershipId: owner.id,
      }),
    ).rejects.toBeInstanceOf(CannotRemoveLastOwnerError);
  });

  it('allows removing an owner when more than one exists', async () => {
    const { env, useCase, org, owner } = await setup();
    await env.memberships.create({
      userId: 'owner-2',
      organizationId: org.id,
      role: 'owner',
    });
    await useCase.execute({
      actorUserId: 'owner-2',
      organizationId: org.id,
      membershipId: owner.id,
    });
    expect(await env.memberships.findById(owner.id)).toBeNull();
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

`pnpm --filter @repo/auth test`

- [ ] **Step 3: Implement**

Create `packages/auth/src/use-cases/remove-member.ts`:

```ts
import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface RemoveMemberRepos {
  memberships: MembershipRepository;
}

export type RemoveMemberPorts = Record<string, never>;
export type RemoveMemberConfig = Record<string, never>;

export interface RemoveMemberInput {
  actorUserId: Id;
  organizationId: Id;
  membershipId: Id;
}

export class RemoveMember {
  constructor(
    private readonly repos: RemoveMemberRepos,
    private readonly _ports: RemoveMemberPorts,
    private readonly _config: RemoveMemberConfig,
  ) {}

  async execute(input: RemoveMemberInput): Promise<void> {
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

    const target = await this.repos.memberships.findById(input.membershipId);
    if (!target || target.organizationId !== input.organizationId) {
      throw new NotAMemberError();
    }

    if (target.role === 'owner') {
      const ownerCount = await this.repos.memberships.countOwners(
        input.organizationId,
      );
      if (ownerCount <= 1) throw new CannotRemoveLastOwnerError();
    }

    await this.repos.memberships.delete(target.id);
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './remove-member.js';`

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/remove-member.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/remove-member.test.ts
git commit -m "feat(auth): add RemoveMember use case"
```

---

## Task 7: `ListOrganizationMembers` use case

Returns the list of memberships for an organization. Actor must be a member of the org (any role can read).

**Files:**
- Create: `packages/auth/src/use-cases/list-organization-members.ts`
- Create: `packages/auth/tests/use-cases/list-organization-members.test.ts`
- Modify: `packages/auth/src/use-cases/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/auth/tests/use-cases/list-organization-members.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { NotAMemberError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { ListOrganizationMembers } from '../../src/use-cases/list-organization-members.js';

async function setup() {
  const env = buildTestEnv();
  const org = await env.organizations.create({
    name: 'A',
    slug: 'a',
    isPersonal: false,
  });
  await env.memberships.create({
    userId: 'u1',
    organizationId: org.id,
    role: 'owner',
  });
  await env.memberships.create({
    userId: 'u2',
    organizationId: org.id,
    role: 'member',
  });
  const useCase = new ListOrganizationMembers(
    { memberships: env.memberships },
    {},
    {},
  );
  return { env, useCase, org };
}

describe('ListOrganizationMembers', () => {
  it('returns the memberships when actor is a member', async () => {
    const { useCase, org } = await setup();
    const result = await useCase.execute({
      actorUserId: 'u2',
      organizationId: org.id,
    });
    expect(result.memberships).toHaveLength(2);
  });

  it('rejects non-member actors', async () => {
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

Create `packages/auth/src/use-cases/list-organization-members.ts`:

```ts
import {
  NotAMemberError,
  type Id,
  type Membership,
  type MembershipRepository,
} from '@repo/core';

export interface ListOrganizationMembersRepos {
  memberships: MembershipRepository;
}

export type ListOrganizationMembersPorts = Record<string, never>;
export type ListOrganizationMembersConfig = Record<string, never>;

export interface ListOrganizationMembersInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListOrganizationMembersOutput {
  memberships: Membership[];
}

export class ListOrganizationMembers {
  constructor(
    private readonly repos: ListOrganizationMembersRepos,
    private readonly _ports: ListOrganizationMembersPorts,
    private readonly _config: ListOrganizationMembersConfig,
  ) {}

  async execute(
    input: ListOrganizationMembersInput,
  ): Promise<ListOrganizationMembersOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();

    const memberships = await this.repos.memberships.listByOrganization(
      input.organizationId,
    );
    return { memberships };
  }
}
```

- [ ] **Step 4: Barrel + test + build + commit**

Append `export * from './list-organization-members.js';`

Final barrel state should include all 19 use cases.

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/auth build
git add packages/auth/src/use-cases/list-organization-members.ts \
        packages/auth/src/use-cases/index.ts \
        packages/auth/tests/use-cases/list-organization-members.test.ts
git commit -m "feat(auth): add ListOrganizationMembers use case"
```

---

## Task 8: Final verification

- [ ] **Step 1:** `pnpm build` — 4/4 green
- [ ] **Step 2:** `pnpm --filter @repo/auth test` — all tests pass (~110+)
- [ ] **Step 3:** Confirm Plan 1f remains for API keys + profile use cases.
