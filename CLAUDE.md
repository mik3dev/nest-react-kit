# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository

`nest-react-kit` — reusable fullstack boilerplate monorepo (pnpm workspaces + Turborepo). Backend is NestJS, frontend is React + Vite, domain logic lives in framework-agnostic packages with a Repository Pattern supporting both Prisma (SQL) and Mongoose (MongoDB).

Node `>=20`, pnpm `9.12.0`. ESM throughout (`"type": "module"`).

## Commands

Run from repo root unless stated. Turbo pipelines fan out to all workspaces.

```bash
pnpm build              # build all packages
pnpm lint               # typecheck all packages (tsc --noEmit -p tsconfig.lint.json)
pnpm test               # run all vitest suites
pnpm dev                # run api + web concurrently via turbo

# Per-package
pnpm --filter @repo/api dev          # hot-reload API (loads ../../.env automatically)
pnpm --filter @repo/api test         # vitest run
pnpm --filter @repo/api test:watch
pnpm --filter @repo/web dev          # Vite dev server (loads ../../.env via envDir)
pnpm --filter @repo/web test

# Single test file / name
pnpm --filter @repo/api exec vitest run path/to/file.test.ts
pnpm --filter @repo/api exec vitest run -t "test name substring"
```

`pnpm lint` runs `tsc --noEmit -p tsconfig.lint.json` in each package. Every package has its own `tsconfig.lint.json` that extends the base tsconfig and **includes `tests/`** — this is deliberate so test files are typechecked. If you add a package, add this file.

### Dev setup

`./scripts/dev-setup.sh` is idempotent: verifies Node/pnpm, copies `.env.example` → `.env`, normalizes `DATABASE_URL` to an absolute path, runs `pnpm install`, runs `prisma db push`. The `.env` lives at the **monorepo root**; the API loads it via Node's `--env-file=../../.env`, Vite via `envDir` pointing to `../..`.

## Architecture

### Workspace layout

```
apps/
  api/           NestJS 10 app (ESM + @swc-node/register for decorator metadata)
  web/           React 18 + Vite 6 + TanStack Query v5 + React Router v7 + Tailwind v3
packages/
  core/          Framework-agnostic domain: entities, errors, ports, repository interfaces,
                 and @repo/core/testing — shared contract tests consumed by both DB drivers
  auth/          Use cases (register, login, refresh, magic link, accept invitation, etc.),
                 authorization primitives, ports. No framework deps.
  db-prisma/     Prisma implementations of core repositories
  db-mongoose/   Mongoose implementations of core repositories
  emails/        Email sender port + implementations (FileEmailSender for tests, SMTP for prod)
  shared/        Zod DTOs shared between api and web (LoginDto, RegisterDto, etc.)
  design-tokens/ Colors / typography / spacing consumed as a Tailwind preset by @repo/web
```

### Domain-first layering

Business logic lives in `@repo/core` (entities, errors, ports) and `@repo/auth` (use cases). **These packages have zero framework dependencies** — no Nest, no React, no Prisma, no Mongoose. Use cases depend on port interfaces defined in `@repo/core/ports`. `apps/api` wires concrete adapters (Prisma or Mongoose repos, bcrypt hasher, jose JWT, nodemailer) into those ports via Nest DI.

### Dual DB driver strategy

Both `@repo/db-prisma` and `@repo/db-mongoose` implement the same repository interfaces from `@repo/core`. They are both validated against the **same contract test suite** exported from `@repo/core/testing`, so swapping drivers is a config change. Choose driver in `apps/api` config. Both `PrismaUnitOfWork` and `MongooseUnitOfWork` propagate real transactions via `AsyncLocalStorage`: `$transaction(callback)` for Prisma and `session.withTransaction` for Mongoose. Nested `uow.run` calls use REQUIRED/join semantics — an inner run joins the outer transaction rather than opening a new one.

### API security stack

Global guard chain order: `ThrottlerGuard → AnyAuthGuard → CsrfGuard → ScopeGuard`. Auth uses httpOnly cookies (access + refresh) plus CSRF double-submit via a non-httpOnly `csrf_token` cookie. The throttler has `skipIf: NODE_ENV === 'test'`, so rate-limit behavior is not covered by the default test runs. Helmet + CORS + cookie rotation handled via `CookieService`.

### Web auth state

No global store. Auth state is `useQuery(['me'])` backed by `fetchMe` over the shared `apiFetch` client in `apps/web/src/lib/api-client.ts`. `apiFetch`:
- sends `credentials: 'include'`
- reads the non-httpOnly `csrf_token` cookie and sends it as `x-csrf-token` on unsafe methods
- auto-retries **one** `POST /auth/refresh` on 401, guarded by a single-flight in-flight promise to avoid refresh storms
- throws a structured `ApiError` with `.is(code)` narrowing helper

`useLogin`/`useLogout`/`useRegister` mutations invalidate `['me']` on success. **Token-consuming pages** (`/verify-email`, `/magic-link`) use `useQuery` (not `useMutation + useEffect`) keyed by the token with `staleTime: Infinity` — this is React-18-StrictMode-safe by design. Do not regress this to mutation-based auto-fire patterns.

### DTOs and validation

Zod DTOs in `@repo/shared` are the single source of truth for request shapes. The API validates with them via a Nest pipe; the web uses them via `zodResolver` in react-hook-form. When adding a new endpoint, add the DTO to `@repo/shared` first.

## Conventions

- Commits: conventional commits (`feat(web):`, `fix(api):`, `test(api):`, `docs:`, `merge:`, ...).
- One commit per task when executing a plan from `docs/superpowers/plans/`.
- Never skip hooks (`--no-verify`), never amend published commits, never force-push.
- Prefer editing existing files over creating new ones; domain logic goes in `packages/`, not `apps/`.
- When adding a new test in `apps/api`, remember the `ThrottlerGuard` is bypassed under `NODE_ENV=test`.

## Plans and specs

Design and execution history lives under `docs/superpowers/`:
- `specs/` — design docs (auth & user management spec is the authoritative reference)
- `plans/` — phased implementation plans (1a–1f domain, 2/3 DB drivers, 4 emails, 5a–5d4 api, 6a–6d1 web)

New features should follow the same pattern: spec (if needed) → phased plan doc → feature branch → one commit per task → merge commit.
