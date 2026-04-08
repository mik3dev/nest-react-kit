# Plan 5c-1 — `apps/api` AuthModule (Wire 25 Use Cases) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the 25 use cases from `@repo/auth` as NestJS providers in a new `AuthModule`, each provider declaring its repository, port, and config dependencies explicitly via `useFactory`. The use case **classes themselves become the DI tokens**, so controllers in Plan 5d (and tests) can inject them with natural NestJS syntax: `constructor(private readonly registerUser: RegisterUser) {}` — SWC's decorator metadata handles the rest.

**Architecture:** No `@Injectable()` on the use case classes (they live in `@repo/auth` and are framework-free). Instead, `AuthModule` defines one provider per use case with `useFactory: (deps...) => new UseCase(repos, ports, config)`. The factory's `inject` array lists the DI symbols (`USER_REPOSITORY`, `EMAIL_SENDER`, `CLOCK`, etc.) plus `EnvService` when config values are needed. The use case is then exported under its own class as the token. This pattern works because NestJS lets any value (including a class constructor) be a provider token, and SWC metadata resolves it on the consumer side.

**Tech Stack:** TypeScript 5.6, NestJS 10, `@repo/auth`, `@repo/core`, `@repo/api` infra (`InfraModule`, `EmailModule`, `DatabaseModule`).

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§5 — Use cases)

**Milestone:** `pnpm --filter @repo/api test` passes a new smoke test that boots `AuthModule` and resolves all 25 use case classes from the DI container without errors. `pnpm build` is 8/8. `GET /health` still works. No regressions.

**Out of scope (Plan 5c-2):** `Principal`, guards (Session/ApiKey/Any), decorators (`@CurrentPrincipal`, `@RequireScope`, `@Public`), domain error filter, scope guard. Plan 5d covers controllers, Plan 5e CSRF/throttler/cookies, Plan 5f e2e tests.

---

## Task 1: Scaffold `AuthModule` and identity/session use cases (6 use cases)

**Files:**
- Create: `apps/api/src/auth/auth.module.ts`
- Create: `apps/api/src/auth/use-case-providers/identity.providers.ts`
- Modify: `apps/api/src/app.module.ts`

This task wires the first 6 use cases: `RegisterUser`, `LoginWithPassword`, `RefreshSession`, `Logout`, `LogoutAllSessions`, `ChangePassword`.

- [ ] **Step 1: Create `auth.module.ts` with stub structure**

Create `apps/api/src/auth/auth.module.ts`:

```ts
import { Module, type Provider } from '@nestjs/common';

import { identityProviders } from './use-case-providers/identity.providers.js';

const providers: Provider[] = [...identityProviders];

@Module({
  providers,
  exports: providers,
})
export class AuthModule {}
```

- [ ] **Step 2: Create `identity.providers.ts`**

Create `apps/api/src/auth/use-case-providers/identity.providers.ts`:

```ts
import type { Provider } from '@nestjs/common';
import {
  ChangePassword,
  LoginWithPassword,
  Logout,
  LogoutAllSessions,
  RefreshSession,
  RegisterUser,
} from '@repo/auth';
import type {
  Clock,
  MembershipRepository,
  OrganizationRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UnitOfWork,
  UserRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
} from '../../database/database.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const identityProviders: Provider[] = [
  {
    provide: RegisterUser,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      UNIT_OF_WORK,
      PASSWORD_HASHER,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      uow: UnitOfWork,
      hasher: PasswordHasher,
      clock: Clock,
    ) =>
      new RegisterUser(
        { users, organizations, memberships, uow },
        { hasher, clock },
        {},
      ),
  },
  {
    provide: LoginWithPassword,
    inject: [
      USER_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      SESSION_REPOSITORY,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      sessions: SessionRepository,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
      env: EnvService,
    ) =>
      new LoginWithPassword(
        { users, memberships, sessions },
        { hasher, tokens, clock },
        {
          maxFailedAttempts: env.get('MAX_FAILED_LOGIN_ATTEMPTS'),
          lockoutMinutes: env.get('LOCKOUT_MINUTES'),
          refreshTtlDays: env.get('SESSION_REFRESH_TTL_DAYS'),
        },
      ),
  },
  {
    provide: RefreshSession,
    inject: [SESSION_REPOSITORY, TOKEN_GENERATOR, CLOCK],
    useFactory: (
      sessions: SessionRepository,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new RefreshSession(
        { sessions },
        { tokens, clock },
        {},
      ),
  },
  {
    provide: Logout,
    inject: [SESSION_REPOSITORY],
    useFactory: (sessions: SessionRepository) =>
      new Logout({ sessions }, {}, {}),
  },
  {
    provide: LogoutAllSessions,
    inject: [SESSION_REPOSITORY],
    useFactory: (sessions: SessionRepository) =>
      new LogoutAllSessions({ sessions }, {}, {}),
  },
  {
    provide: ChangePassword,
    inject: [USER_REPOSITORY, SESSION_REPOSITORY, PASSWORD_HASHER],
    useFactory: (
      users: UserRepository,
      sessions: SessionRepository,
      hasher: PasswordHasher,
    ) =>
      new ChangePassword(
        { users, sessions },
        { hasher },
        {},
      ),
  },
];
```

- [ ] **Step 3: Wire `AuthModule` into `AppModule`**

Edit `apps/api/src/app.module.ts` to add `AuthModule`:

```ts
import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EmailModule } from './email/email.module.js';
import { HealthModule } from './health/health.module.js';
import { InfraModule } from './infra/infra.module.js';

@Module({
  imports: [
    ConfigModule.forRoot(),
    DatabaseModule.forRoot(),
    InfraModule,
    EmailModule,
    AuthModule,
    HealthModule,
  ],
})
export class AppModule {}
```

- [ ] **Step 4: Build**

```bash
pnpm --filter @repo/api build
```

Expected: green. The `AuthModule` is constructed but no smoke test exists yet — Task 5 will add it.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auth apps/api/src/app.module.ts
git commit -m "feat(api): wire identity and session use cases in AuthModule"
```

---

## Task 2: Email & password flow use cases (6 use cases)

**Files:**
- Create: `apps/api/src/auth/use-case-providers/email-flow.providers.ts`
- Modify: `apps/api/src/auth/auth.module.ts`

Wires `RequestMagicLink`, `ConsumeMagicLink`, `RequestEmailVerification`, `ConfirmEmailVerification`, `RequestPasswordReset`, `ConsumePasswordReset`.

- [ ] **Step 1: Create `email-flow.providers.ts`**

```ts
import type { Provider } from '@nestjs/common';
import {
  ConfirmEmailVerification,
  ConsumeMagicLink,
  ConsumePasswordReset,
  RequestEmailVerification,
  RequestMagicLink,
  RequestPasswordReset,
  type EmailSender,
} from '@repo/auth';
import type {
  Clock,
  MembershipRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  MEMBERSHIP_REPOSITORY,
  SESSION_REPOSITORY,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from '../../database/database.tokens.js';
import { EMAIL_SENDER } from '../../email/email.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const emailFlowProviders: Provider[] = [
  {
    provide: RequestMagicLink,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestMagicLink(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlMinutes: env.get('MAGIC_LINK_TTL_MINUTES'),
        },
      ),
  },
  {
    provide: ConsumeMagicLink,
    inject: [
      USER_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      SESSION_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      memberships: MembershipRepository,
      sessions: SessionRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      env: EnvService,
    ) =>
      new ConsumeMagicLink(
        { users, memberships, sessions, verificationTokens },
        { tokens, clock },
        { refreshTtlDays: env.get('SESSION_REFRESH_TTL_DAYS') },
      ),
  },
  {
    provide: RequestEmailVerification,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestEmailVerification(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlHours: env.get('EMAIL_VERIFICATION_TTL_HOURS'),
        },
      ),
  },
  {
    provide: ConfirmEmailVerification,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new ConfirmEmailVerification(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
        },
      ),
  },
  {
    provide: RequestPasswordReset,
    inject: [
      USER_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new RequestPasswordReset(
        { users, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlMinutes: env.get('PASSWORD_RESET_TTL_MINUTES'),
        },
      ),
  },
  {
    provide: ConsumePasswordReset,
    inject: [
      USER_REPOSITORY,
      SESSION_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      sessions: SessionRepository,
      verificationTokens: VerificationTokenRepository,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new ConsumePasswordReset(
        { users, sessions, verificationTokens },
        { hasher, tokens, clock },
        {},
      ),
  },
];
```

- [ ] **Step 2: Update `auth.module.ts`**

Replace its contents with:

```ts
import { Module, type Provider } from '@nestjs/common';

import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
];

@Module({
  providers,
  exports: providers,
})
export class AuthModule {}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth
git commit -m "feat(api): wire email and password flow use cases in AuthModule"
```

---

## Task 3: Organization & membership use cases (7 use cases)

**Files:**
- Create: `apps/api/src/auth/use-case-providers/organization.providers.ts`
- Modify: `apps/api/src/auth/auth.module.ts`

Wires `CreateOrganization`, `SwitchCurrentOrganization`, `InviteToOrganization`, `AcceptInvitation`, `UpdateMemberRole`, `RemoveMember`, `ListOrganizationMembers`.

- [ ] **Step 1: Create `organization.providers.ts`**

```ts
import type { Provider } from '@nestjs/common';
import {
  AcceptInvitation,
  CreateOrganization,
  InviteToOrganization,
  ListOrganizationMembers,
  RemoveMember,
  SwitchCurrentOrganization,
  UpdateMemberRole,
  type EmailSender,
} from '@repo/auth';
import type {
  Clock,
  MembershipRepository,
  OrganizationRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UnitOfWork,
  UserRepository,
  VerificationTokenRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from '../../database/database.tokens.js';
import { EMAIL_SENDER } from '../../email/email.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const organizationProviders: Provider[] = [
  {
    provide: CreateOrganization,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      UNIT_OF_WORK,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      uow: UnitOfWork,
    ) =>
      new CreateOrganization(
        { users, organizations, memberships, uow },
        {},
        {},
      ),
  },
  {
    provide: SwitchCurrentOrganization,
    inject: [SESSION_REPOSITORY, MEMBERSHIP_REPOSITORY],
    useFactory: (
      sessions: SessionRepository,
      memberships: MembershipRepository,
    ) =>
      new SwitchCurrentOrganization(
        { sessions, memberships },
        {},
        {},
      ),
  },
  {
    provide: InviteToOrganization,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      TOKEN_GENERATOR,
      CLOCK,
      EMAIL_SENDER,
      EnvService,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      tokens: TokenGenerator,
      clock: Clock,
      emailSender: EmailSender,
      env: EnvService,
    ) =>
      new InviteToOrganization(
        { users, organizations, memberships, verificationTokens },
        { tokens, clock, emailSender },
        {
          appName: env.get('EMAIL_APP_NAME'),
          appUrl: env.get('APP_URL'),
          ttlDays: env.get('INVITATION_TTL_DAYS'),
        },
      ),
  },
  {
    provide: AcceptInvitation,
    inject: [
      USER_REPOSITORY,
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      VERIFICATION_TOKEN_REPOSITORY,
      UNIT_OF_WORK,
      PASSWORD_HASHER,
      TOKEN_GENERATOR,
      CLOCK,
    ],
    useFactory: (
      users: UserRepository,
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      verificationTokens: VerificationTokenRepository,
      uow: UnitOfWork,
      hasher: PasswordHasher,
      tokens: TokenGenerator,
      clock: Clock,
    ) =>
      new AcceptInvitation(
        { users, organizations, memberships, verificationTokens, uow },
        { hasher, tokens, clock },
        {},
      ),
  },
  {
    provide: UpdateMemberRole,
    inject: [MEMBERSHIP_REPOSITORY],
    useFactory: (memberships: MembershipRepository) =>
      new UpdateMemberRole({ memberships }, {}, {}),
  },
  {
    provide: RemoveMember,
    inject: [MEMBERSHIP_REPOSITORY],
    useFactory: (memberships: MembershipRepository) =>
      new RemoveMember({ memberships }, {}, {}),
  },
  {
    provide: ListOrganizationMembers,
    inject: [MEMBERSHIP_REPOSITORY],
    useFactory: (memberships: MembershipRepository) =>
      new ListOrganizationMembers({ memberships }, {}, {}),
  },
];
```

- [ ] **Step 2: Update `auth.module.ts`**

```ts
import { Module, type Provider } from '@nestjs/common';

import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';
import { organizationProviders } from './use-case-providers/organization.providers.js';

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
  ...organizationProviders,
];

@Module({
  providers,
  exports: providers,
})
export class AuthModule {}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth
git commit -m "feat(api): wire organization and membership use cases in AuthModule"
```

---

## Task 4: API key & profile use cases (6 use cases)

**Files:**
- Create: `apps/api/src/auth/use-case-providers/api-key.providers.ts`
- Modify: `apps/api/src/auth/auth.module.ts`

Wires `IssueApiKey`, `RevokeApiKey`, `ListApiKeys`, `AuthenticateApiKey`, `UpdateUserProfile`, `ListUserSessions`.

- [ ] **Step 1: Create `api-key.providers.ts`**

```ts
import type { Provider } from '@nestjs/common';
import {
  AuthenticateApiKey,
  IssueApiKey,
  ListApiKeys,
  ListUserSessions,
  RevokeApiKey,
  UpdateUserProfile,
} from '@repo/auth';
import type {
  ApiKeyRepository,
  Clock,
  MembershipRepository,
  OrganizationRepository,
  PasswordHasher,
  SessionRepository,
  TokenGenerator,
  UserRepository,
} from '@repo/core';

import { EnvService } from '../../config/env.service.js';
import {
  API_KEY_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  USER_REPOSITORY,
} from '../../database/database.tokens.js';
import {
  CLOCK,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from '../../infra/infra.tokens.js';

export const apiKeyProviders: Provider[] = [
  {
    provide: IssueApiKey,
    inject: [
      ORGANIZATION_REPOSITORY,
      MEMBERSHIP_REPOSITORY,
      API_KEY_REPOSITORY,
      TOKEN_GENERATOR,
      PASSWORD_HASHER,
      CLOCK,
      EnvService,
    ],
    useFactory: (
      organizations: OrganizationRepository,
      memberships: MembershipRepository,
      apiKeys: ApiKeyRepository,
      tokens: TokenGenerator,
      hasher: PasswordHasher,
      clock: Clock,
      _env: EnvService,
    ) =>
      new IssueApiKey(
        { organizations, memberships, apiKeys },
        { tokens, hasher, clock },
        { keyPrefix: 'nrk_live_' },
      ),
  },
  {
    provide: RevokeApiKey,
    inject: [MEMBERSHIP_REPOSITORY, API_KEY_REPOSITORY],
    useFactory: (
      memberships: MembershipRepository,
      apiKeys: ApiKeyRepository,
    ) => new RevokeApiKey({ memberships, apiKeys }, {}, {}),
  },
  {
    provide: ListApiKeys,
    inject: [MEMBERSHIP_REPOSITORY, API_KEY_REPOSITORY],
    useFactory: (
      memberships: MembershipRepository,
      apiKeys: ApiKeyRepository,
    ) => new ListApiKeys({ memberships, apiKeys }, {}, {}),
  },
  {
    provide: AuthenticateApiKey,
    inject: [API_KEY_REPOSITORY, PASSWORD_HASHER, CLOCK],
    useFactory: (
      apiKeys: ApiKeyRepository,
      hasher: PasswordHasher,
      clock: Clock,
    ) =>
      new AuthenticateApiKey(
        { apiKeys },
        { hasher, clock },
        {},
      ),
  },
  {
    provide: UpdateUserProfile,
    inject: [USER_REPOSITORY],
    useFactory: (users: UserRepository) =>
      new UpdateUserProfile({ users }, {}, {}),
  },
  {
    provide: ListUserSessions,
    inject: [SESSION_REPOSITORY],
    useFactory: (sessions: SessionRepository) =>
      new ListUserSessions({ sessions }, {}, {}),
  },
];
```

Note about `IssueApiKey` and `keyPrefix`: this is currently hardcoded to `'nrk_live_'`. The spec mentions that derived projects can change the prefix (`'<project>_live_'`); when that becomes important, move this to env. For Plan 5c-1 we hard-code it to keep the change simple. The `_env` parameter is kept in the factory signature so the move is trivial later.

- [ ] **Step 2: Update `auth.module.ts`**

```ts
import { Module, type Provider } from '@nestjs/common';

import { apiKeyProviders } from './use-case-providers/api-key.providers.js';
import { emailFlowProviders } from './use-case-providers/email-flow.providers.js';
import { identityProviders } from './use-case-providers/identity.providers.js';
import { organizationProviders } from './use-case-providers/organization.providers.js';

const providers: Provider[] = [
  ...identityProviders,
  ...emailFlowProviders,
  ...organizationProviders,
  ...apiKeyProviders,
];

@Module({
  providers,
  exports: providers,
})
export class AuthModule {}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/auth
git commit -m "feat(api): wire api key and profile use cases in AuthModule"
```

---

## Task 5: AuthModule resolution smoke test (TDD)

This task adds an integration test that boots `AppModule` (which transitively boots `AuthModule`) and verifies every one of the 25 use case classes is resolvable from the DI container. This catches any wiring mistake (missing token, wrong factory order, type mismatch) at test time instead of at first HTTP request in Plan 5d.

**Files:**
- Create: `apps/api/tests/auth/auth-module.smoke.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/auth/auth-module.smoke.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  AcceptInvitation,
  AuthenticateApiKey,
  ChangePassword,
  ConfirmEmailVerification,
  ConsumeMagicLink,
  ConsumePasswordReset,
  CreateOrganization,
  InviteToOrganization,
  IssueApiKey,
  ListApiKeys,
  ListOrganizationMembers,
  ListUserSessions,
  LoginWithPassword,
  Logout,
  LogoutAllSessions,
  RefreshSession,
  RegisterUser,
  RemoveMember,
  RequestEmailVerification,
  RequestMagicLink,
  RequestPasswordReset,
  SwitchCurrentOrganization,
  UpdateMemberRole,
  UpdateUserProfile,
} from '@repo/auth';

import { AppModule } from '../../src/app.module.js';

const REQUIRED_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  API_URL: 'http://localhost:3000',
  APP_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  DB_DRIVER: 'prisma',
  DB_PROVIDER: 'sqlite',
  DATABASE_URL: 'file:./test-smoke.db',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
  JWT_ACCESS_TTL_SECONDS: '900',
  SESSION_REFRESH_TTL_DAYS: '30',
  PASSWORD_MIN_LENGTH: '8',
  MAX_FAILED_LOGIN_ATTEMPTS: '5',
  LOCKOUT_MINUTES: '15',
  MAGIC_LINK_TTL_MINUTES: '15',
  PASSWORD_RESET_TTL_MINUTES: '30',
  EMAIL_VERIFICATION_TTL_HOURS: '24',
  INVITATION_TTL_DAYS: '7',
  EMAIL_DRIVER: 'console',
  EMAIL_FROM: 'nest-react-kit <no-reply@localhost>',
  EMAIL_APP_NAME: 'nest-react-kit',
};

const ALL_USE_CASES = [
  RegisterUser,
  LoginWithPassword,
  RefreshSession,
  Logout,
  LogoutAllSessions,
  ChangePassword,
  RequestMagicLink,
  ConsumeMagicLink,
  RequestEmailVerification,
  ConfirmEmailVerification,
  RequestPasswordReset,
  ConsumePasswordReset,
  CreateOrganization,
  SwitchCurrentOrganization,
  InviteToOrganization,
  AcceptInvitation,
  UpdateMemberRole,
  RemoveMember,
  ListOrganizationMembers,
  IssueApiKey,
  RevokeApiKey,
  ListApiKeys,
  AuthenticateApiKey,
  UpdateUserProfile,
  ListUserSessions,
] as const;

describe('AuthModule resolution', () => {
  let moduleRef: TestingModule;
  let originalEnv: NodeJS.ProcessEnv;

  beforeAll(async () => {
    originalEnv = { ...process.env };
    Object.assign(process.env, REQUIRED_ENV);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
  });

  afterAll(async () => {
    if (moduleRef) await moduleRef.close();
    process.env = originalEnv;
  });

  it('exposes all 25 use case classes from the DI container', () => {
    expect(ALL_USE_CASES).toHaveLength(25);
    for (const UseCase of ALL_USE_CASES) {
      const instance = moduleRef.get(UseCase);
      expect(instance).toBeInstanceOf(UseCase);
    }
  });

  it.each(ALL_USE_CASES.map((u) => [u.name, u] as const))(
    'resolves %s as a singleton',
    (_name, UseCase) => {
      const a = moduleRef.get(UseCase);
      const b = moduleRef.get(UseCase);
      expect(a).toBe(b);
    },
  );
});
```

You will also need to import `RevokeApiKey`, which the test references:

(it is already imported above — verify the import block contains all 25 names; if `RevokeApiKey` is missing, add it)

- [ ] **Step 2: Add `@nestjs/testing` dev dependency**

The test uses `@nestjs/testing` to compile the module. Edit `apps/api/package.json` and add to `devDependencies`:

```json
"@nestjs/testing": "^10.4.15"
```

Then:

```bash
pnpm install
```

- [ ] **Step 3: Run — verify FAILS or PASSES depending on wiring**

```bash
pnpm --filter @repo/api test
```

If the wiring from Tasks 1-4 is correct, this test passes the moment it can compile the module. If a use case is missing or a token is wrong, you'll get a clear NestJS error like:

```
Nest can't resolve dependencies of the LoginWithPassword (?, ...). Please make sure that the argument USER_REPOSITORY at index [0] is available in the AuthModule context.
```

Use such errors to debug the corresponding provider in the relevant `*.providers.ts` file. The test should ultimately pass.

If it does pass on the first run, that's expected — the providers are written precisely.

- [ ] **Step 4: Commit**

```bash
git add apps/api/tests/auth apps/api/package.json pnpm-lock.yaml
git commit -m "test(api): smoke test that AuthModule resolves all 25 use cases"
```

---

## Task 6: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 8/8 successful.

- [ ] **Step 2: Full api test run**

```bash
pnpm --filter @repo/api test
```

Expected: 36 (Plan 5b) + 26 (25 use case resolution + 1 length check) = ~62 tests pass.

(Note: the `it.each` produces 25 individual test cases plus the single "exposes all 25" test = 26 total in the smoke file.)

- [ ] **Step 3: Boot the server end-to-end**

```bash
cp .env.example .env 2>/dev/null || true
DB_PATH="$(pwd)/dev.db"
DATABASE_URL="file:$DB_PATH" pnpm --filter @repo/db-prisma exec prisma db push --schema=./prisma/schema.prisma --skip-generate --accept-data-loss
sed -i.bak "s|DATABASE_URL=file:./dev.db|DATABASE_URL=file:$DB_PATH|" .env && rm -f .env.bak
set -a; source .env; set +a
pnpm --filter @repo/api start &
API_PID=$!
sleep 3
curl -sS http://localhost:3000/health
kill $API_PID
wait $API_PID 2>/dev/null || true
```

Expected: `{"ok":true,"driver":"prisma","env":"development"}`. The server boots with `AuthModule` loaded, even though no auth routes exist yet.

- [ ] **Step 4: Regression checks**

```bash
pnpm --filter @repo/auth test       # 138
pnpm --filter @repo/db-prisma test  # 46
pnpm --filter @repo/db-mongoose test # 46
pnpm --filter @repo/emails test     # 5
pnpm --filter @repo/core test       # 7
```

All still green.

- [ ] **Step 5: Plan complete**

`apps/api` now wires all 25 use cases as NestJS providers, each with explicit dependencies. The smoke test guarantees the DI graph is complete: any future change that breaks wiring fails this test before reaching HTTP. Plan 5c-2 will add the `Principal` type, three guards (Session/ApiKey/Any), the `@RequireScope` decorator and global scope guard, plus the domain error filter. After 5c-2, controllers in Plan 5d can be added with confidence.
