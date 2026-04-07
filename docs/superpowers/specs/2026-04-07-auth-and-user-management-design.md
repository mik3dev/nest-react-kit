# Design: Auth and User Management Boilerplate (`nest-react-kit`)

**Date:** 2026-04-07
**Status:** Approved for implementation planning
**Scope:** Foundational auth and user management for `nest-react-kit`, a reusable fullstack boilerplate. All packages use the `@repo/*` scope.

---

## 1. Goals

Build a reusable fullstack boilerplate that ships production-grade authentication and user management out of the box and can be cloned as the starting point for future projects (including one that will use MongoDB aggregations).

The boilerplate must support:

1. Password-based authentication (register, login, change password)
2. Passwordless authentication via email magic links
3. Password recovery via email
4. Email verification (soft enforcement)
5. Two classes of credentials:
   - **Web users** authenticated via httpOnly cookies + JWT access token + DB-persisted refresh token
   - **Service accounts** authenticated via API keys with scopes, expiration, IP allowlist, and auditing
6. Multi-tenancy via organizations with membership roles
7. Invitation flow to add users to organizations
8. Pluggable persistence: **SQL via Prisma** (PostgreSQL, MySQL, SQLite) and **MongoDB via Mongoose**, both behind the same Repository interfaces
9. Pluggable email delivery: console (dev default), SMTP (nodemailer), or file sink
10. "Clone to running in 30 seconds" developer experience — no external services required

### Non-goals

- OAuth/social login (future extension)
- Two-factor authentication (future extension)
- Per-project billing/subscription logic
- Sub-teams inside organizations (GitHub-style nested teams)
- Admin dashboards beyond per-organization settings

---

## 2. Architectural Principles

- **Layered by dependency direction.** Domain → Use cases → Infrastructure → HTTP. Inner layers know nothing about outer layers.
- **Domain is framework-free.** `@repo/core` imports no NestJS, Express, Prisma, Mongoose, React, or bcrypt. Only TypeScript and `zod` for value object validation.
- **Repository Pattern.** Every persistence concern lives behind an interface in `@repo/core`. Implementations are swappable via DI.
- **Ports and adapters.** The domain declares interfaces for every side effect it needs (`PasswordHasher`, `TokenGenerator`, `Clock`, `IdGenerator`). Infrastructure provides implementations.
- **Use cases return plain data.** Use cases never know about HTTP, cookies, or JWTs. The HTTP layer translates results into responses.
- **Unified `Principal`.** Authorization code never asks "is this a user or an API key?" — both produce the same `Principal` shape, and authorization checks a single `scopes` contract.
- **Contract tests enforce parity.** A single parameterized test suite runs against both Prisma and Mongoose repos, guaranteeing behavioral equivalence.

---

## 3. Monorepo Structure

```
nest-react-kit/
├── apps/
│   ├── api/                       NestJS 10 — HTTP, guards, DI wiring
│   └── web/                       React 18 + Vite 6 — auth and settings UI
│
├── packages/
│   ├── core/                      Domain: entities, repo interfaces, errors, ports
│   ├── auth/                      Use cases for auth; depends only on @repo/core
│   ├── db-prisma/                 Prisma implementation of @repo/core repos
│   ├── db-mongoose/               Mongoose implementation of @repo/core repos
│   ├── emails/                    react-email + tailwind templates; renderEmail()
│   ├── shared/                    HTTP contracts (zod schemas) shared by api and web
│   └── design-tokens/             Palette/typography; consumed by web and emails
│
├── docker-compose.yml             Optional Postgres + Mongo (replica set) + Mailpit
├── turbo.json
├── pnpm-workspace.yaml
├── package.json
└── .env.example
```

### Dependency direction

```
apps/api ──► @repo/auth ──► @repo/core
         ├──► @repo/db-prisma ──► @repo/core
         ├──► @repo/db-mongoose ──► @repo/core
         ├──► @repo/emails
         └──► @repo/shared

apps/web ──► @repo/shared
         └──► @repo/design-tokens

@repo/emails ──► @repo/design-tokens
```

No arrow points inward-to-outward. `@repo/core` has no dependencies on any other workspace package.

### Database driver selection

`apps/api` reads `DB_DRIVER=prisma|mongoose` from `.env`. `AppModule` conditionally imports either `PrismaInfraModule` or `MongooseInfraModule`. Both modules export the same DI symbols (`USER_REPOSITORY`, `ORGANIZATION_REPOSITORY`, `MEMBERSHIP_REPOSITORY`, `SESSION_REPOSITORY`, `API_KEY_REPOSITORY`, `VERIFICATION_TOKEN_REPOSITORY`, `UNIT_OF_WORK`). The rest of the application is blind to the active driver.

---

## 4. Domain (`@repo/core`)

### Identifiers

All entity IDs are strings generated as **ULIDs**. This keeps IDs portable between Prisma and Mongoose without fighting with `ObjectId` or `serial` columns.

### Entities

```ts
type Id = string;        // ULID
type Email = string;
type Timestamp = Date;

interface User {
  id: Id;
  email: Email;
  hashedPassword: string | null;   // null for magic-link-only accounts
  name: string;
  emailVerifiedAt: Timestamp | null;
  failedLoginAttempts: number;
  lockedUntil: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

interface Organization {
  id: Id;
  name: string;
  slug: string;
  isPersonal: boolean;             // true for auto-created personal orgs
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

type Role = 'owner' | 'admin' | 'member';  // extensible string union

interface Membership {
  id: Id;
  userId: Id;
  organizationId: Id;
  role: Role;
  createdAt: Timestamp;
}

interface Session {
  id: Id;
  userId: Id;
  currentOrganizationId: Id;
  hashedRefreshToken: string;      // bcrypt of the plain refresh token
  userAgent: string | null;
  ip: string | null;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  lastUsedAt: Timestamp;
}

interface ApiKey {
  id: Id;
  organizationId: Id;
  createdByUserId: Id;
  name: string;
  prefix: string;                  // "nrk_live_a1b2" — indexable, visible in UI
  hashedSecret: string;            // bcrypt of the rest of the key
  scopes: string[];
  ipAllowlist: string[];           // CIDRs; [] = unrestricted
  expiresAt: Timestamp | null;
  lastUsedAt: Timestamp | null;
  revokedAt: Timestamp | null;
  createdAt: Timestamp;
}

type VerificationPurpose =
  | 'email_verification'
  | 'password_reset'
  | 'magic_link'
  | 'organization_invitation';

interface VerificationToken {
  id: Id;
  purpose: VerificationPurpose;
  hashedToken: string;             // plain token is only emailed, never stored
  userId: Id | null;
  email: Email | null;             // used for invitations to non-existent users
  organizationId: Id | null;       // used for invitations
  metadata: Record<string, unknown>;
  expiresAt: Timestamp;
  consumedAt: Timestamp | null;
  createdAt: Timestamp;
}
```

### Repository interfaces

```ts
interface UserRepository {
  findById(id: Id): Promise<User | null>;
  findByEmail(email: Email): Promise<User | null>;
  create(data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User>;
  update(id: Id, patch: Partial<User>): Promise<User>;
  incrementFailedAttempts(id: Id): Promise<number>;
  resetFailedAttempts(id: Id): Promise<void>;
}

interface OrganizationRepository {
  findById(id: Id): Promise<Organization | null>;
  findBySlug(slug: string): Promise<Organization | null>;
  create(data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>): Promise<Organization>;
  update(id: Id, patch: Partial<Organization>): Promise<Organization>;
  delete(id: Id): Promise<void>;
}

interface MembershipRepository {
  findByUserAndOrg(userId: Id, orgId: Id): Promise<Membership | null>;
  listByUser(userId: Id): Promise<Membership[]>;
  listByOrganization(orgId: Id): Promise<Membership[]>;
  create(data: Omit<Membership, 'id' | 'createdAt'>): Promise<Membership>;
  updateRole(id: Id, role: Role): Promise<Membership>;
  delete(id: Id): Promise<void>;
}

interface SessionRepository {
  findById(id: Id): Promise<Session | null>;
  create(data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>): Promise<Session>;
  touch(id: Id): Promise<void>;
  delete(id: Id): Promise<void>;
  deleteAllForUser(userId: Id): Promise<void>;
  listByUser(userId: Id): Promise<Session[]>;
}

interface ApiKeyRepository {
  findByPrefix(prefix: string): Promise<ApiKey | null>;
  listByOrganization(orgId: Id): Promise<ApiKey[]>;
  create(data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>): Promise<ApiKey>;
  touch(id: Id): Promise<void>;
  revoke(id: Id): Promise<void>;
}

interface VerificationTokenRepository {
  findByHashedToken(hash: string): Promise<VerificationToken | null>;
  create(data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt'>): Promise<VerificationToken>;
  consume(id: Id): Promise<void>;
  deleteExpired(): Promise<number>;
  deletePendingByUserAndPurpose(userId: Id, purpose: VerificationPurpose): Promise<void>;
}

interface UnitOfWork {
  run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T>;
}
```

Repositories accept an optional `ctx?: TransactionContext` parameter (omitted above for brevity) so they can participate in a transaction when one is active.

### Ports

```ts
interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hashed: string): Promise<boolean>;
}

interface TokenGenerator {
  generate(bytes?: number): { plain: string; hashed: string };
  hash(plain: string): string;
}

interface Clock {
  now(): Timestamp;
}

interface IdGenerator {
  generate(): Id;
}
```

### Domain errors

```ts
class DomainError extends Error { code: string; }
class InvalidCredentialsError extends DomainError {}
class EmailAlreadyRegisteredError extends DomainError {}
class UserLockedError extends DomainError {}
class EmailNotVerifiedError extends DomainError {}
class TokenExpiredError extends DomainError {}
class TokenAlreadyConsumedError extends DomainError {}
class TokenNotFoundError extends DomainError {}
class NotAMemberError extends DomainError {}
class InsufficientScopeError extends DomainError {}
class ApiKeyRevokedError extends DomainError {}
class ApiKeyExpiredError extends DomainError {}
class IpNotAllowedError extends DomainError {}
class OrganizationSlugTakenError extends DomainError {}
class CannotRemoveLastOwnerError extends DomainError {}
```

---

## 5. Use cases (`@repo/auth`)

Each use case is a class with a single `execute()` method. Dependencies are injected via the constructor (repositories + ports + config). Zero decorators, zero NestJS, zero HTTP.

### Identity and session

- **RegisterUser** — creates `User` + personal `Organization` (isPersonal: true) + `Membership(owner)` in a transaction. Sends email verification.
- **LoginWithPassword** — verifies credentials, enforces lockout after N failed attempts, creates `Session`, returns refresh token plain.
- **RefreshSession** — validates refresh cookie against DB hash, rotates `lastUsedAt`, returns new access token.
- **Logout** — deletes the current `Session`.
- **LogoutAllSessions** — deletes all sessions for the user.
- **RequestMagicLink** — creates `VerificationToken(purpose: magic_link)`, invalidates prior pending ones, sends email. Only for existing users.
- **ConsumeMagicLink** — validates the token, creates `Session`, returns tokens.

### Email and password

- **RequestEmailVerification** — creates a verification token, sends `verify-email` email.
- **ConfirmEmailVerification** — validates the token, sets `emailVerifiedAt`, sends `welcome` email.
- **RequestPasswordReset** — creates a reset token, sends `reset-password` email.
- **ConsumePasswordReset** — validates the token, updates `hashedPassword`, invalidates all sessions for the user.
- **ChangePassword** — requires current password, updates hash.

### Organizations and memberships

- **CreateOrganization** — creates `Organization(isPersonal: false)` + `Membership(owner)` for the current user.
- **SwitchCurrentOrganization** — validates membership, rotates `session.currentOrganizationId`.
- **InviteToOrganization** — creates `VerificationToken(purpose: organization_invitation)` with `metadata: { invitedRole }`, sends `invitation` email.
- **AcceptInvitation** — validates the token. If the invited email has a user account, creates `Membership`. If not, requires registration data and runs `RegisterUser` first, then creates `Membership`.
- **UpdateMemberRole** — validates actor is owner/admin, prevents demoting the last owner.
- **RemoveMember** — validates actor, prevents removing the last owner.
- **ListOrganizationMembers**

### API keys

- **IssueApiKey** — generates `prefix` + `secret`, hashes secret, persists `ApiKey`, returns the plain secret **exactly once** to the caller.
- **RevokeApiKey** — sets `revokedAt`.
- **ListApiKeys** — returns keys (without `hashedSecret`).
- **AuthenticateApiKey** — accepts the raw header and caller IP, validates prefix lookup + hash + not revoked + not expired + IP allowlist, returns `Principal`.

### Profile and sessions

- **UpdateUserProfile**
- **ListUserSessions**

### Access token signing (infrastructure, not domain)

JWT signing/verification lives in `apps/api` as `AccessTokenSigner`. The domain only knows about `Session` with its `hashedRefreshToken`. JWT is a transport detail.

### `Principal` and authorization

```ts
type Principal =
  | { type: 'user'; userId: Id; sessionId: Id; organizationId: Id; role: Role }
  | { type: 'api_key'; apiKeyId: Id; organizationId: Id; scopes: string[] };

function can(principal: Principal, requiredScope: string): boolean {
  if (principal.type === 'api_key') return principal.scopes.includes(requiredScope);
  return ROLE_SCOPES[principal.role].includes(requiredScope);
}
```

`ROLE_SCOPES` is a configurable map. Initial scopes:

```
organization:read    organization:write
members:read         members:write     members:invite
api_keys:read        api_keys:write
profile:read         profile:write
```

Convention: `resource:action`. Derived projects add their own scopes.

Initial role → scopes mapping (editable in one place):

- `owner`: all scopes
- `admin`: all except `organization:write`, `members:write` (remove owner)
- `member`: `*:read` plus `profile:write`

---

## 6. HTTP layer (`apps/api`)

### Internal structure

```
apps/api/src/
├── main.ts
├── app.module.ts                  conditional DB driver selection
├── config/
│   ├── env.schema.ts              zod schema for env validation
│   └── config.module.ts
├── infra/
│   ├── prisma/                    PrismaInfraModule + repositories
│   ├── mongoose/                  MongooseInfraModule + repositories
│   ├── hashing/bcrypt-password-hasher.ts
│   ├── tokens/
│   │   ├── crypto-token-generator.ts
│   │   └── jwt-access-token-signer.ts
│   ├── ids/ulid-generator.ts
│   ├── clock/system-clock.ts
│   └── email/
│       ├── email.module.ts
│       ├── console-email-sender.ts
│       ├── smtp-email-sender.ts
│       └── file-email-sender.ts
├── auth/
│   ├── auth.module.ts
│   ├── controllers/
│   │   ├── auth.controller.ts
│   │   ├── me.controller.ts
│   │   ├── organizations.controller.ts
│   │   ├── memberships.controller.ts
│   │   ├── invitations.controller.ts
│   │   └── api-keys.controller.ts
│   ├── guards/
│   │   ├── session-auth.guard.ts
│   │   ├── api-key-auth.guard.ts
│   │   └── any-auth.guard.ts
│   ├── decorators/
│   │   ├── current-principal.decorator.ts
│   │   ├── require-scope.decorator.ts
│   │   └── public.decorator.ts
│   ├── interceptors/
│   │   └── ip-allowlist.interceptor.ts
│   └── filters/
│       └── domain-error.filter.ts
└── common/
    ├── throttler.config.ts
    ├── csrf.middleware.ts
    └── security.module.ts
```

### Conditional DB driver selection

```ts
const dbModule =
  process.env.DB_DRIVER === 'mongoose' ? MongooseInfraModule : PrismaInfraModule;

@Module({
  imports: [ConfigModule, dbModule, EmailModule, AuthModule, SecurityModule],
})
export class AppModule {}
```

Both modules provide the same DI tokens.

### Routes

**Public** (no auth required):

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `POST /auth/magic-link/request`
- `POST /auth/magic-link/consume`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`
- `POST /auth/verify-email/request`
- `POST /auth/verify-email/confirm`
- `POST /auth/invitations/accept`

**Authenticated** (cookie session or API key, as appropriate):

- `GET /me`
- `PATCH /me` — `profile:write`
- `POST /me/password` — change password
- `POST /me/logout-all`
- `GET /me/sessions` — list active sessions
- `DELETE /me/sessions/:id`
- `POST /me/switch-organization`
- `POST /organizations` — create new org
- `GET /organizations/:id` — `organization:read`
- `PATCH /organizations/:id` — `organization:write`
- `GET /organizations/:id/members` — `members:read`
- `POST /organizations/:id/invitations` — `members:invite`
- `PATCH /organizations/:id/members/:membershipId` — `members:write`
- `DELETE /organizations/:id/members/:membershipId` — `members:write`
- `GET /organizations/:id/api-keys` — `api_keys:read`
- `POST /organizations/:id/api-keys` — `api_keys:write`
- `DELETE /organizations/:id/api-keys/:keyId` — `api_keys:write`

### Guards

- **SessionAuthGuard** — reads `access_token` cookie, verifies JWT, looks up `Session` by `sid` claim, injects `Principal(type: 'user')`.
- **ApiKeyAuthGuard** — reads `Authorization: Bearer nrk_live_...`, parses prefix, finds by prefix, verifies hash, checks revoked/expired/IP allowlist, injects `Principal(type: 'api_key')`, touches `lastUsedAt` async.
- **AnyAuthGuard** — tries cookie first, then API key; default for endpoints accepting both.

### Authorization

`@RequireScope('api_keys:write')` decorator + global `ScopeGuard` calls `can(principal, scope)`. Missing scope → `InsufficientScopeError` → 403.

### Validation with zod

DTOs live in `@repo/shared` as `zod` schemas. The same schema validates request bodies server-side (via a custom `ZodValidationPipe`) and client-side forms (via `zodResolver`). Single source of truth.

### Security middleware

- **helmet** — default security headers
- **cookie-parser**
- **CSRF** — double-submit pattern. `csrf_token` cookie (non-httpOnly) is read by the SPA and echoed in `X-CSRF-Token` header for mutations. Exempt: `POST /auth/login`, `POST /auth/register`, `POST /auth/refresh`, API-key-authenticated requests.
- **@nestjs/throttler** — per-route limits:
  - `/auth/login`: 5 req/min per IP
  - `/auth/register`: 3 req/min per IP
  - `/auth/forgot-password`: 3 req/hour per email
  - `/auth/magic-link/request`: 3 req/hour per email
  - global default: 60 req/min per IP
- **CORS** — `credentials: true`, origin whitelist from `CORS_ORIGINS` env

### Domain error mapping

A global `DomainErrorFilter` maps `DomainError` subclasses to HTTP responses:

```
InvalidCredentialsError       → 401 { error: 'invalid_credentials' }
UserLockedError               → 423 { error: 'account_locked', unlockAt }
EmailAlreadyRegisteredError   → 409 { error: 'email_already_registered' }
EmailNotVerifiedError         → 403 { error: 'email_not_verified' }
TokenExpiredError             → 410 { error: 'token_expired' }
TokenAlreadyConsumedError     → 410 { error: 'token_already_consumed' }
TokenNotFoundError            → 410 { error: 'token_not_found' }
InsufficientScopeError        → 403 { error: 'insufficient_scope', required }
NotAMemberError               → 403 { error: 'not_a_member' }
ApiKeyRevokedError            → 401 { error: 'api_key_revoked' }
ApiKeyExpiredError            → 401 { error: 'api_key_expired' }
IpNotAllowedError             → 403 { error: 'ip_not_allowed' }
OrganizationSlugTakenError    → 409 { error: 'organization_slug_taken' }
CannotRemoveLastOwnerError    → 409 { error: 'cannot_remove_last_owner' }
```

Unexpected errors → 500 with logged stack + `correlationId` in response. Internal details never leak to clients.

### Cookies

- `access_token`: httpOnly, Secure (prod), SameSite=Lax, path=`/`, maxAge=JWT TTL
- `refresh_token`: httpOnly, Secure (prod), SameSite=Lax, path=`/auth`, maxAge=refresh TTL
- `csrf_token`: **not** httpOnly, Secure (prod), SameSite=Lax, path=`/`, rotated on login

---

## 7. Infrastructure: Prisma and Mongoose

### `@repo/db-prisma`

Schema designed to work on PostgreSQL, MySQL, and SQLite with no changes. `scopes` and `ipAllowlist` are stored as JSON-encoded strings (not `String[]`) because array columns are Postgres-only. Repositories serialize/deserialize transparently so the domain always sees `string[]`.

Models: `User`, `Organization`, `Membership`, `Session`, `ApiKey`, `VerificationToken`. Relations with `onDelete: Cascade` where appropriate. Unique indexes on `User.email`, `Organization.slug`, `Membership(userId, organizationId)`, `ApiKey.prefix`, `VerificationToken.hashedToken`. Secondary index on `VerificationToken(purpose, expiresAt)`, `Session.userId`, `Session.expiresAt`.

Migrations via `prisma migrate`. `UnitOfWork` implementation wraps `prisma.$transaction`.

Seed script creates a demo admin user + personal org, configurable via env.

### `@repo/db-mongoose`

Mongoose schemas with `_id: String` (ULID) instead of `ObjectId`. References are stored as strings; no `ObjectId` casting. Indexes:

- `User.email` unique
- `Organization.slug` unique
- `Membership` compound `(userId, organizationId)` unique
- `ApiKey.prefix` unique
- `VerificationToken.hashedToken` unique
- `Session.expiresAt` TTL index — Mongo auto-deletes expired sessions
- `VerificationToken.expiresAt` TTL index

`UnitOfWork` implementation uses `session.withTransaction()`. **Requires replica set** — documented in the README; `docker-compose.yml` provisions Mongo as a single-node replica set.

Setup script (`scripts/mongo-setup.ts`) creates indexes idempotently at startup. Seed script equivalent to Prisma's.

### Parity

A single parameterized test suite (`contract-tests.ts`) runs against both implementations in `packages/core/tests/` using `describe.each`. Any behavioral divergence fails CI.

---

## 8. Emails (`@repo/emails`)

Isolated package. React runs only inside this workspace; the backend imports a pre-rendered HTML string.

### API

```ts
export type EmailName =
  | 'magic-link'
  | 'verify-email'
  | 'reset-password'
  | 'invitation'
  | 'welcome';

export async function renderEmail<N extends EmailName>(
  name: N,
  props: EmailProps<N>,
): Promise<{ html: string; text: string; subject: string }>;
```

Type-safe static `templates` and `SUBJECTS` maps. Adding a template forces updating both.

### Templates

- `magic-link.tsx` — login link, 15-minute expiration
- `verify-email.tsx` — verification link, 24-hour expiration
- `reset-password.tsx` — reset link, 30-minute expiration
- `invitation.tsx` — org invitation, inviter name, role, 7-day expiration
- `welcome.tsx` — sent after email verification

### Shared components

- `Layout.tsx` — branding, header, footer
- `Button.tsx` — CTA
- `Code.tsx` — for displaying tokens/codes

### Tailwind

Extends `@repo/design-tokens`. Runs through `@react-email/tailwind`.

### Preview server

`pnpm --filter @repo/emails dev` launches the react-email preview server at `http://localhost:3001` with hot reload and multi-client rendering previews.

### `EmailSender` port

The interface lives in `@repo/auth` as a port (alongside `PasswordHasher`, `TokenGenerator`, etc.), so use cases can depend on it without pulling in any transport concerns:

```ts
// @repo/auth/src/ports/email-sender.ts
interface EmailSender {
  send(input: { to: string; html: string; text: string; subject: string }): Promise<void>;
}
```

Implementations live in `apps/api/src/infra/email/` and are wired via DI. Use cases in `@repo/auth` call `renderEmail()` from `@repo/emails` to produce the HTML and then pass the result to the injected `EmailSender`. Neither `@repo/auth` nor `@repo/emails` knows or cares how the email is delivered.

Three implementations shipped:

- **ConsoleEmailSender** (dev default) — prints the full email to stdout, including clickable links
- **SmtpEmailSender** — nodemailer with generic SMTP config
- **FileEmailSender** — writes to `tmp/emails/<timestamp>-<to>.html`; used by e2e tests

Selection via `EMAIL_DRIVER=console|smtp|file`.

Adapting Resend/SES/Postmark/SendGrid in a derived project is a ~20-line custom `EmailSender` implementation. No third-party adapters ship in the boilerplate.

### Magic link flow example

1. `POST /auth/magic-link/request { email }`
2. `RequestMagicLink` use case: find user, `deletePendingByUserAndPurpose`, generate token, create `VerificationToken`, call `renderEmail('magic-link', { link, appName, userName })`, pass to `EmailSender.send`.
3. User clicks link in email → SPA route `/magic-link?token=...`.
4. SPA calls `POST /auth/magic-link/consume { token }`.
5. `ConsumeMagicLink`: hash token, `findByHashedToken`, validate purpose/expiry/consumed, `consume`, create `Session`, return tokens.
6. API sets cookies, returns success.

Same mechanical pattern for `reset-password`, `verify-email`, and `invitation` flows.

---

## 9. Frontend (`apps/web`)

### Stack

React 18 + Vite 6 + React Router v7 + TanStack Query + Tailwind (extending `@repo/design-tokens`) + shadcn/ui + react-hook-form + `zodResolver` (schemas from `@repo/shared`) + lucide-react.

### Structure

```
apps/web/src/
├── main.tsx
├── App.tsx
├── lib/
│   ├── api-client.ts             fetch wrapper with credentials + CSRF + auto-refresh
│   ├── query-client.ts
│   └── cn.ts
├── components/
│   ├── ui/                       shadcn primitives
│   └── common/
│       ├── AuthLayout.tsx
│       ├── AppLayout.tsx
│       ├── OrganizationSwitcher.tsx
│       └── RequireAuth.tsx
├── features/
│   ├── auth/       (login, register, forgot, reset, verify, magic-link)
│   ├── profile/    (settings/profile)
│   ├── security/   (settings/security, sessions, change password)
│   ├── organization/ (settings/organization, members, invitations, accept-invitation)
│   └── api-keys/   (settings/api-keys)
├── routes.tsx
└── styles.css
```

### API client

- `credentials: 'include'` on all requests so httpOnly cookies travel.
- Reads `csrf_token` cookie, echoes it in `X-CSRF-Token` header for mutations.
- On 401, attempts a single automatic `POST /auth/refresh`; if that fails, throws `UnauthenticatedError` and router redirects to `/login`.
- Parses API error bodies into typed `ApiError` exceptions that UIs discriminate.

### Auth state

The current user lives in `useQuery(['me'])`. There is **no global auth store**. Mutations (`useLogin`, `useLogout`, `useRegister`, etc.) invalidate `['me']`, which triggers a refetch, which re-renders any component calling `useCurrentUser()`.

### Routes

Public (under `AuthLayout`):

- `/login`
- `/register`
- `/forgot-password`
- `/reset-password?token=...`
- `/verify-email?token=...`
- `/magic-link?token=...`
- `/accept-invitation?token=...`

Protected (under `RequireAuth > AppLayout`):

- `/`
- `/settings/profile`
- `/settings/security`
- `/settings/organization`
- `/settings/api-keys`

`RequireAuth` uses `useCurrentUser`: spinner while loading, redirect to `/login` on error, `<Outlet />` on success.

### Forms

Every form uses the same pattern: `react-hook-form` + `zodResolver(SchemaFromShared)`. Domain errors are mapped to localized messages via `form.setError('root', ...)`.

### Notable UX

- **Email verification banner** in `AppLayout` when `user.emailVerifiedAt === null`, with "resend" action.
- **Organization switcher** in the sidebar; rotates the session via `POST /me/switch-organization`.
- **API key creation**: the plain secret is shown exactly once in a modal with a copy button and an explicit warning. After the modal closes, only the prefix is ever visible.
- **Sessions page**: lists active sessions with individual "Sign out" and global "Sign out everywhere".
- **Toasts** via `sonner` (ships with shadcn) for mutation feedback.

---

## 10. Configuration and environment

### `.env.example` (root)

```bash
NODE_ENV=development

API_PORT=3000
API_URL=http://localhost:3000
APP_URL=http://localhost:5173

CORS_ORIGINS=http://localhost:5173

# Database
DB_DRIVER=prisma                 # prisma | mongoose
DB_PROVIDER=sqlite               # sqlite | postgresql | mysql (Prisma only)
DATABASE_URL=file:./dev.db
MONGO_URL=mongodb://localhost:27017/nrk_dev?replicaSet=rs0

# JWT / Session
JWT_ACCESS_SECRET=dev-access-secret-change-me-32-chars-minimum
JWT_ACCESS_TTL_SECONDS=900
SESSION_REFRESH_TTL_DAYS=30

# Security
PASSWORD_MIN_LENGTH=8
MAX_FAILED_LOGIN_ATTEMPTS=5
LOCKOUT_MINUTES=15
MAGIC_LINK_TTL_MINUTES=15
PASSWORD_RESET_TTL_MINUTES=30
EMAIL_VERIFICATION_TTL_HOURS=24
INVITATION_TTL_DAYS=7

# Email
EMAIL_DRIVER=console             # console | smtp | file
EMAIL_FROM="nest-react-kit <no-reply@localhost>"
EMAIL_APP_NAME="nest-react-kit"
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=

# Frontend (apps/web/.env)
VITE_API_URL=http://localhost:3000
```

### Env validation

`apps/api/src/config/env.schema.ts` uses `zod` with `superRefine` to enforce conditional requirements:

- If `DB_DRIVER=prisma`, `DATABASE_URL` is required.
- If `DB_DRIVER=mongoose`, `MONGO_URL` is required.
- If `EMAIL_DRIVER=smtp`, `SMTP_HOST` is required.
- `JWT_ACCESS_SECRET` min length 32.
- `API_URL`, `APP_URL` must be valid URLs.

The API process terminates on startup with a clear error message if validation fails.

### `docker-compose.yml`

Services:

- `postgres` (Postgres 16) — exposed on `5432`
- `mongo` (Mongo 7) — single-node replica set `rs0`, auto-initiated via healthcheck, exposed on `27017`
- `mailpit` — SMTP on `1025`, web UI on `8025`

Run only what you need: `docker compose up postgres`, or all three.

### Root scripts

```json
{
  "scripts": {
    "dev": "turbo run dev",
    "dev:api": "turbo run dev --filter=@repo/api",
    "dev:web": "turbo run dev --filter=@repo/web",
    "dev:emails": "turbo run dev --filter=@repo/emails",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "test": "turbo run test",
    "test:e2e": "turbo run test:e2e",
    "db:migrate": "pnpm --filter @repo/db-prisma migrate",
    "db:seed": "pnpm --filter @repo/db-prisma seed",
    "db:studio": "pnpm --filter @repo/db-prisma studio",
    "mongo:setup": "pnpm --filter @repo/db-mongoose setup",
    "mongo:seed": "pnpm --filter @repo/db-mongoose seed",
    "docker:up": "docker compose up -d",
    "docker:down": "docker compose down"
  }
}
```

### Clone-to-running experience

```bash
git clone <repo> && cd nest-react-kit
pnpm install
cp .env.example .env
pnpm dev
```

With defaults (`DB_DRIVER=prisma`, `DB_PROVIDER=sqlite`, `EMAIL_DRIVER=console`), this runs Prisma migrations against a SQLite file, launches the API at `:3000` and the web at `:5173`, and prints magic-link URLs to stdout. No Docker, no SMTP, no external services.

---

## 11. Testing

**Framework:** Vitest everywhere (backend and frontend). Faster than Jest, native ESM, same API surface.

### Layers

**1. Contract tests (`packages/core/tests/contract/`)**

A single parameterized suite runs against both Prisma and Mongoose implementations:

```ts
describe.each([
  ['prisma', () => buildPrismaTestRepos()],
  ['mongoose', () => buildMongooseTestRepos()],
])('repositories (%s)', (_, build) => { /* ~30 tests × 6 repos */ });
```

Prisma runs against SQLite in-memory; Mongoose runs against `mongodb-memory-server` (single-node replica set in-memory).

**2. Use case unit tests (`packages/auth/tests/`)**

Each use case tested with plain mocks of repos and ports. Covers happy path + all domain errors. Example: `LoginWithPassword` has ~10 tests (success, unknown email, wrong password, locked account, failed attempts increment, lockout after N, reset after success, passwordless-only account, expired lockout, etc.).

**3. Integration tests (`apps/api/tests/integration/`)**

`supertest` against the full NestJS app with a real SQLite DB via `db-prisma` (exercises full DI wiring). Covers every endpoint with cookies, CSRF, rate limiting, guards, and error filter.

**4. End-to-end happy path (`apps/api/tests/e2e/`)**

A single comprehensive e2e that walks the full boilerplate flow:

1. Register → verification email in `FileEmailSender`
2. Verify email → welcome email
3. Logout
4. Request magic link → read token from file
5. Consume magic link → session
6. Create organization → invite user → register+accept invitation → new member visible
7. Create API key → use API key on a protected endpoint → revoke → verify 401
8. Logout all sessions

**5. Frontend (`apps/web/tests/`)**

Vitest + React Testing Library. One smoke test per feature (login form renders + submits, API key modal shows secret once). Playwright config stub for derived projects. **No coverage target** — the frontend is a reference to customize.

### Coverage targets

- `@repo/core`, `@repo/auth`: **90%+**
- `apps/api`: **80%+**
- `apps/web`: no target, smoke tests only

### Commands

```bash
pnpm test          # all unit + integration + frontend smoke
pnpm test:e2e      # backend e2e happy path
```

---

## 12. Decisions summary (traceability)

| Topic | Decision |
|---|---|
| Package scope | `@repo/*` |
| Repo name | `nest-react-kit` |
| DB strategy | Repository Pattern with Prisma (SQL) and Mongoose (Mongo) implementations behind identical interfaces |
| Monorepo layout | apps (`api`, `web`) + packages (`core`, `auth`, `db-prisma`, `db-mongoose`, `emails`, `shared`, `design-tokens`) |
| Auth stack | Passport + JWT + bcrypt + nodemailer |
| Session model | JWT access (15 min) + refresh persisted in `Session` table |
| Cookie strategy | httpOnly cookies + CSRF double-submit |
| API credentials | API keys with prefix + hashed secret + scopes + expiration + ipAllowlist + auditing |
| Multi-tenancy | Multi-org via `Membership`; roles `owner`/`admin`/`member` extensible |
| Registration model | Auto-create personal organization (`isPersonal: true`) on register |
| Email verification | Soft enforcement (reduced capabilities until verified) |
| Verification tokens | Opaque tokens persisted in `VerificationToken` with `purpose` discriminator |
| Email templates | react-email + tailwind in `@repo/emails`; type-safe `renderEmail()` API |
| Email drivers | `Console` (dev default), `Smtp` (prod), `File` (tests) |
| Frontend framework | React 18 + Vite 6 + React Router v7 + TanStack Query + shadcn/ui |
| Frontend state | Auth in `useQuery(['me'])`; no global store |
| Validation | `zod` schemas in `@repo/shared`, consumed by backend (`ZodValidationPipe`) and frontend (`zodResolver`) |
| Default dev DB | SQLite via Prisma |
| Docker services | Postgres + Mongo (replica set) + Mailpit, all optional |
| Security | helmet + CORS + `@nestjs/throttler` + account lockout + CSRF + env validation |
| IDs | ULIDs as strings across both DB drivers |
| Test framework | Vitest everywhere |
| Test coverage | 90% core/auth, 80% api, smoke-only web |

---

## 13. Out of scope (future extensions)

These are intentionally deferred. Each can be added to the boilerplate without structural changes:

- OAuth / social login (GitHub, Google) — drops into `auth.controller.ts` with a new use case
- Two-factor authentication (TOTP, WebAuthn) — new fields on `User` + new use case
- Audit log — new entity + interceptor
- Rate limiting backed by Redis (only in-memory in v1)
- Sub-teams inside organizations
- Billing / subscriptions
- Admin dashboard beyond per-organization settings
- i18n of email templates (templates are English in v1)
- OAuth 2.0 Client Credentials flow (API keys upgrade path)
