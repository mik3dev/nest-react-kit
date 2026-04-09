# Plan 8b — CI with GitHub Actions

## Context

El monorepo tiene 200+ unit/integration tests (Vitest) y 15 E2E tests (Playwright) pero ningún CI. Los PRs se mergean sin validación automática. Plan 8b cierra eso.

## Workflows

### 1. `ci.yml` — PR + push a main

Trigger: `pull_request` a main/master + `push` a main/master.

Steps:
1. Checkout
2. Setup pnpm (con cache)
3. Setup Node (matrix: 20, 22)
4. `pnpm install --frozen-lockfile`
5. `pnpm lint`
6. `pnpm build`
7. `pnpm test`

Concurrency: group por `${{ github.workflow }}-${{ github.ref }}`, cancel-in-progress: true.

Timeout: 10 min.

### 2. `e2e.yml` — merge a main + manual dispatch

Trigger: `push` a main/master + `workflow_dispatch`.

Steps:
1. Checkout
2. Setup pnpm + Node 20
3. `pnpm install --frozen-lockfile`
4. Copy `.env.example` → `.env` (ajustar `EMAIL_DRIVER=file`)
5. `pnpm --filter @repo/db-prisma exec prisma db push`
6. Install Chromium: `pnpm --filter e2e exec playwright install chromium --with-deps`
7. `pnpm --filter e2e test`
8. Upload `e2e/playwright-report/` como artifact on failure

Separado del CI base porque es ~3-5x más lento (levanta API + Web + browser).

### 3. `dependabot.yml`

Schedule semanal, ecosystem pnpm, directorio raíz.

## Tareas (4)

### 1. Crear `.github/workflows/ci.yml`

### 2. Crear `.github/workflows/e2e.yml`

### 3. Crear `.github/dependabot.yml`

### 4. Agregar badges al `README.md`

## Commits esperados

1. `ci: add GitHub Actions CI workflow for lint, build and test`
2. `ci: add E2E workflow with Playwright on merge to main`
3. `chore: add Dependabot config for pnpm`
4. `docs: add CI badges to README`

## Fuera de alcance

- Docker build/push
- Deploy automático
- Coverage report service
- Mongoose/MongoDB matrix en CI
