# nest-react-kit

[![CI](https://github.com/mik3dev/nest-react-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/mik3dev/nest-react-kit/actions/workflows/ci.yml)
[![E2E](https://github.com/mik3dev/nest-react-kit/actions/workflows/e2e.yml/badge.svg)](https://github.com/mik3dev/nest-react-kit/actions/workflows/e2e.yml)

Fullstack monorepo boilerplate with **NestJS** (backend), **React + Vite** (frontend), and framework-agnostic domain packages. Includes a complete auth & user management system with organizations, memberships, API keys, invitations, and audit logging.

Supports **Prisma** (SQLite, PostgreSQL, MySQL) and **Mongoose** (MongoDB) as interchangeable database drivers — choose one via config, both pass the same contract test suite.

## Stack

| Layer | Tech |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Backend | NestJS 11, ESM, SWC |
| Frontend | React 19, Vite 8, TanStack Query v5, React Router v7, Tailwind v4 |
| Validation | Zod DTOs shared between backend and frontend |
| Auth | JWT (jose) + httpOnly cookies + CSRF double-submit + refresh rotation |
| Testing | Vitest (200+ unit/integration), Playwright (15 E2E) |
| Database | Prisma (SQL) or Mongoose (MongoDB), real transactions via AsyncLocalStorage |

## Create a new project

**Requirements:** Node >= 20, pnpm 9.12.0

```bash
npx degit mik3dev/nest-react-kit my-project
cd my-project
./scripts/init-project.sh my-project @myapp
pnpm dev
```

The init script will:
- Rename `nest-react-kit` → `my-project` and `@repo/*` → `@myapp/*` across all files
- Clean boilerplate docs (`docs/superpowers/plans/` and `specs/`)
- Generate `.env` from `.env.example`
- Install dependencies, generate Prisma client, push DB schema
- Initialize a fresh git repo with an initial commit

Open http://localhost:5173 to register your first user.

## Quick start (existing clone)

If you already cloned or forked the repo directly:

```bash
./scripts/dev-setup.sh     # copies .env, installs deps, pushes DB schema
pnpm dev                   # starts API (port 3000) + Web (port 5173)
```

## Workspace layout

```
apps/
  api/             NestJS app — guards, controllers, DI wiring
  web/             React SPA — pages, hooks, components (shadcn/ui style)
packages/
  core/            Domain entities, errors, ports, repository interfaces, contract tests
  auth/            Use cases (register, login, invite, transfer ownership, audit log, etc.)
  db-prisma/       Prisma implementations of core repositories
  db-mongoose/     Mongoose implementations of core repositories
  emails/          Email sender port + implementations (file, console, SMTP)
  shared/          Zod DTOs shared between api and web
  design-tokens/   Tailwind preset (colors, typography, spacing)
e2e/               Playwright E2E tests (Page Object Model, auth fixtures)
```

**Domain-first layering:** `@repo/core` and `@repo/auth` have zero framework dependencies. Business logic is testable without Nest, React, Prisma, or Mongoose. `apps/api` wires concrete adapters via Nest DI.

## Commands

```bash
pnpm build                    # build all packages
pnpm lint                     # typecheck all (tsc --noEmit)
pnpm test                     # run all vitest suites
pnpm dev                      # api + web concurrently

# Per package
pnpm --filter @repo/api dev
pnpm --filter @repo/web dev
pnpm --filter @repo/api test
pnpm --filter @repo/web test

# Single test
pnpm --filter @repo/api exec vitest run path/to/file.test.ts
pnpm --filter @repo/api exec vitest run -t "test name"

# E2E (requires api + web running, or let Playwright start them)
pnpm --filter e2e test
```

## Features

### Auth & identity

- Email/password registration with email verification
- Login with password or magic link
- Forgot password / reset password flow
- Change email with re-verification
- Change password (invalidates all sessions)
- Delete account with cascade (respects last-owner guard)
- JWT access + refresh token rotation via httpOnly cookies
- CSRF protection (double-submit cookie pattern)
- Rate limiting (Throttler guard)
- Account lockout after failed login attempts

### Organizations & teams

- Personal organization (auto-created on register)
- Create additional organizations
- Invite members by email with role (owner, admin, member)
- List and revoke pending invitations
- Change member roles
- Remove members
- Transfer ownership (atomic role swap)
- Rename organization (owner only, non-personal orgs)
- Organization switcher in the UI

### API keys

- Issue scoped API keys per organization
- Plain key shown once on creation
- Revoke keys
- IP allowlist per key
- Optional expiration

### Audit log

- Append-only event log per organization
- Covers: role changes, member removal, invitations, ownership transfers, API key operations, email changes, password changes, account deletion
- Events written inside the same UnitOfWork transaction as the action
- `GET /organizations/:id/audit-log` with pagination

### Security stack

Guard chain: `ThrottlerGuard` > `AnyAuthGuard` > `CsrfGuard` > `ScopeGuard`

- Helmet security headers
- CORS with explicit origins
- Cookie rotation on refresh
- Scope-based authorization for API key access

## Database drivers

Both drivers implement the same repository interfaces from `@repo/core` and are validated against the same **contract test suite** exported from `@repo/core/testing`.

| | Prisma | Mongoose |
|---|---|---|
| SQL DBs | SQLite, PostgreSQL, MySQL | - |
| MongoDB | - | Any MongoDB 5+ (replica set for transactions) |
| Transactions | `$transaction(callback)` via ALS | `session.withTransaction` via ALS |
| Config | `DB_DRIVER=prisma` | `DB_DRIVER=mongoose` |

Switch drivers by changing `DB_DRIVER` in `.env`. No code changes needed.

## Environment variables

See [`.env.example`](.env.example) for all variables with defaults and documentation. Key ones:

| Variable | Description | Default |
|---|---|---|
| `DB_DRIVER` | `prisma` or `mongoose` | `prisma` |
| `DB_PROVIDER` | `sqlite`, `postgresql`, `mysql` (Prisma only) | `sqlite` |
| `DATABASE_URL` | Connection string | `file:./dev.db` |
| `JWT_ACCESS_SECRET` | Signing secret (min 32 chars) | - |
| `EMAIL_DRIVER` | `console`, `file`, `smtp` | `console` |

## Project structure philosophy

- **Many small files** over few large files (200–400 lines typical)
- **Immutable data** — use cases return new objects, never mutate
- **Errors are domain types** — `DomainError` subclasses mapped to HTTP codes in a single filter
- **Ports and adapters** — business logic depends on interfaces, not implementations
- **Contract tests** — shared test suite validates any repository implementation
- **Real transactions** — `UnitOfWork` propagates via `AsyncLocalStorage`, no no-ops
- **One DTO per operation** — Zod schemas in `@repo/shared`, used by both API validation and frontend forms

## Design documents

Architecture decisions, specs, and phased implementation plans live in `docs/superpowers/`:

- `specs/` — design docs (auth & user management is the authoritative reference)
- `plans/` — 20+ phased implementation plans covering domain, DB drivers, API, web, E2E

## License

MIT
