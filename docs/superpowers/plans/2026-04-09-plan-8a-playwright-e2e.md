# Plan 8a — Playwright E2E Tests

## Context

El boilerplate tiene 200+ tests unitarios e de integración (Vitest) pero ningún test E2E real contra el browser. Este plan introduce Playwright en TypeScript como workspace del monorepo, con fixtures reutilizables, Page Object Model, y cobertura de los happy paths críticos.

**Estrategia para emails en E2E:** el backend usa `FileEmailSender` en dev/test, que escribe archivos HTML a `tmp/emails/`. Los E2E leen esos archivos para extraer tokens de verificación, magic links, invitaciones, etc. — sin SMTP, sin Mailhog, sin deps extras.

## Decisiones

### Workspace dedicado vs. dentro de `apps/web`

**Elegido: workspace `e2e/` en la raíz** (no dentro de `apps/web`).

Motivos:
- E2E necesita tanto el API como el web corriendo — no es un test de un solo package.
- Playwright tiene su propio `playwright.config.ts` con `webServer` que levanta ambos.
- Turborepo no necesita orquestarlo — los E2E se corren manualmente o en CI, no como parte de `pnpm test`.

### Fixtures y helpers

```
e2e/
  playwright.config.ts
  fixtures/
    auth.fixture.ts       # authenticatedPage, registeredUser
    api.fixture.ts        # apiHelper (seed data via API)
    email.fixture.ts      # emailHelper (read tokens from tmp/emails/)
  pages/
    login.page.ts
    register.page.ts
    dashboard.page.ts
    settings-profile.page.ts
    settings-security.page.ts
    settings-organization.page.ts
    settings-api-keys.page.ts
  tests/
    auth-flow.spec.ts
    dashboard.spec.ts
    settings-profile.spec.ts
    settings-security.spec.ts
    settings-organization.spec.ts
    settings-api-keys.spec.ts
  helpers/
    email-reader.ts       # parse tmp/emails/*.html, extract token URLs
```

### `webServer` config

Playwright levanta API + Web como procesos child:

```ts
webServer: [
  {
    command: 'pnpm --filter @repo/api dev',
    port: 3000,
    reuseExistingServer: !process.env.CI,
    env: { NODE_ENV: 'test', EMAIL_DRIVER: 'file' },
  },
  {
    command: 'pnpm --filter @repo/web dev',
    port: 5173,
    reuseExistingServer: !process.env.CI,
  },
],
```

En CI levanta ambos fresh; en local reutiliza si ya están corriendo.

### Email token extraction

`email-reader.ts`:

```ts
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function findLatestEmailForRecipient(
  recipientEmail: string,
  emailDir = 'tmp/emails',
): string {
  const safeRecipient = recipientEmail.replace(/[^a-z0-9._-]+/gi, '_');
  const files = readdirSync(emailDir)
    .filter((f) => f.includes(safeRecipient))
    .sort()
    .reverse();
  if (files.length === 0) throw new Error(`No email found for ${recipientEmail}`);
  return readFileSync(join(emailDir, files[0]!), 'utf8');
}

export function extractTokenUrl(emailHtml: string, pathPrefix: string): string {
  // Matches URLs like http://localhost:5173/verify-email?token=xxx
  const regex = new RegExp(`https?://[^"\\s]+${pathPrefix}\\?token=([^"\\s&]+)`);
  const match = emailHtml.match(regex);
  if (!match) throw new Error(`No token URL found with prefix ${pathPrefix}`);
  return match[0]!;
}
```

### API helper para seed data

```ts
const API_BASE = 'http://localhost:3000';

export class ApiHelper {
  async registerUser(data: { email: string; password: string; name: string }) {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(`Register failed: ${res.status}`);
    return res.json();
  }

  async loginAndGetCookies(email: string, password: string): Promise<string[]> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
      redirect: 'manual',
    });
    return res.headers.getSetCookie();
  }
}
```

### Auth fixture — `authenticatedPage`

```ts
import { test as base } from '@playwright/test';

type AuthFixtures = {
  authenticatedPage: Page;
  testUser: { email: string; password: string; name: string };
};

export const test = base.extend<AuthFixtures>({
  testUser: async ({}, use) => {
    const unique = `user-${Date.now()}@test.com`;
    await use({ email: unique, password: 'Test1234!@', name: 'Test User' });
  },
  authenticatedPage: async ({ page, testUser }, use) => {
    // Register via API, verify email via file, login via UI
    const api = new ApiHelper();
    await api.registerUser(testUser);
    // Extract verify-email token
    const emailHtml = findLatestEmailForRecipient(testUser.email);
    const verifyUrl = extractTokenUrl(emailHtml, '/verify-email');
    await page.goto(verifyUrl);
    await page.waitForURL('**/login');
    // Login
    await page.goto('/login');
    await page.getByLabel(/email/i).fill(testUser.email);
    await page.getByLabel(/contraseña/i).fill(testUser.password);
    await page.getByRole('button', { name: /iniciar sesión/i }).click();
    await page.waitForURL('/');
    await use(page);
  },
});
```

## Fuera de alcance

- CI pipeline (Plan 8b)
- Visual regression / screenshot comparison
- Tests de mobile viewport
- Tests de rate limiting (throttler skip en test)
- Tests de Mongoose driver (solo Prisma/SQLite en E2E)
- Dark mode

## Test journeys (6 specs)

### 1. `auth-flow.spec.ts` — Register → Verify → Login → Logout → Magic Link

1. Navegar a `/register`, llenar form, submit.
2. Verificar redirect a login con mensaje de success.
3. Extraer token de verify-email del filesystem, navegar al URL.
4. Verificar redirect automático a `/login` tras success.
5. Login con credenciales → dashboard visible.
6. Click logout → redirect a `/login`.
7. Desde login, pedir magic link → extraer del filesystem → navegar → redirect a dashboard.

### 2. `dashboard.spec.ts` — Dashboard info + Create organization

1. `authenticatedPage` fixture (ya logueado).
2. Verificar que el dashboard muestra nombre y email del user.
3. Verificar que la personal org aparece en la card de organizaciones.
4. Click "Nueva organización" → llenar nombre → submit → nueva org aparece en la lista y en el switcher.

### 3. `settings-profile.spec.ts` — Edit name + Request email change

1. `authenticatedPage`.
2. Navegar a `/settings/profile`.
3. Cambiar nombre → submit → success message → nombre actualizado en header/sidebar.
4. Pedir cambio de email → form con nuevo email + password → submit → mensaje "Revisa tu bandeja".
5. Extraer token de confirm-email-change del filesystem → navegar al URL → success.
6. Logout, login con nuevo email → OK.

### 4. `settings-security.spec.ts` — Change password + Sessions + Logout all

1. `authenticatedPage`.
2. Navegar a `/settings/security`.
3. Cambiar password → form → submit → redirect a login (sesiones invalidadas).
4. Login con nueva password → dashboard.
5. Verificar lista de sesiones muestra al menos 1 sesión.
6. (Opcional) Logout all → redirect a login.

### 5. `settings-organization.spec.ts` — Members + Invite + Revoke + Transfer

1. `authenticatedPage` como owner.
2. Navegar a `/settings/organization`.
3. Verificar nombre de org y rol (owner).
4. Renombrar org → success → nombre actualizado.
5. Invitar miembro (email nuevo) → "Invitación enviada" → aparece en pendientes.
6. Revocar invitación → confirmación → desaparece.
7. (Si hay segundo user fixture) Transfer ownership → confirm → roles swapped.

### 6. `settings-api-keys.spec.ts` — Create + Reveal + Copy + Revoke

1. `authenticatedPage`.
2. Navegar a `/settings/api-keys`.
3. Crear key (nombre + scopes) → dialog muestra `plainKey`.
4. Verificar que el `plainKey` tiene formato esperado (longitud, prefijo).
5. Click "Entendido" → dialog cierra → key aparece en la lista.
6. Revocar key → confirm → desaparece de la lista.

## Tareas (8, orden estricto)

### 1. Scaffold workspace `e2e/`

- Crear `e2e/` en la raíz del monorepo.
- `e2e/package.json` con `@playwright/test` como devDep, scripts: `test` → `playwright test`, `test:ui` → `playwright test --ui`.
- Agregar `"e2e"` al `pnpm-workspace.yaml`.
- `e2e/tsconfig.json` extendiendo la base.
- `e2e/playwright.config.ts` con `webServer` dual (api + web), `baseURL: 'http://localhost:5173'`, `testDir: './tests'`, retries: 1, reporter: `['html', { open: 'never' }]`.
- `npx playwright install chromium` (solo chromium para speed).
- Agregar `e2e/test-results/`, `e2e/playwright-report/`, `tmp/` al `.gitignore`.

### 2. Helpers y fixtures

- `e2e/helpers/email-reader.ts` — `findLatestEmailForRecipient` + `extractTokenUrl`.
- `e2e/helpers/api-helper.ts` — `ApiHelper` con `registerUser`, `loginAndGetCookies`, `verifyEmailViaFile`.
- `e2e/fixtures/auth.fixture.ts` — `test` extendido con `authenticatedPage` + `testUser`.
- `e2e/pages/login.page.ts` — POM mínimo: `goto`, `fillEmail`, `fillPassword`, `submit`, `requestMagicLink`.

### 3. Page Objects para las demás páginas

- `e2e/pages/register.page.ts`
- `e2e/pages/dashboard.page.ts`
- `e2e/pages/settings-profile.page.ts`
- `e2e/pages/settings-security.page.ts`
- `e2e/pages/settings-organization.page.ts`
- `e2e/pages/settings-api-keys.page.ts`

Cada POM encapsula selectores (via `getByRole`, `getByLabel`, `getByText`) y acciones principales. Los selectores usan accesibilidad — NO `data-testid` a menos que sea imprescindible.

### 4. `auth-flow.spec.ts`

Journey 1 completo: register → verify-email → login → dashboard → logout → magic-link → dashboard.

### 5. `dashboard.spec.ts` + `settings-profile.spec.ts`

Journeys 2 y 3.

### 6. `settings-security.spec.ts`

Journey 4.

### 7. `settings-organization.spec.ts` + `settings-api-keys.spec.ts`

Journeys 5 y 6.

### 8. Verificación final

```bash
# Levantar API + Web (si no están corriendo)
pnpm --filter @repo/api dev &
pnpm --filter @repo/web dev &

# Correr E2E
cd e2e && pnpm test

# O dejar que Playwright los levante
pnpm --filter e2e test
```

Todos los specs pasan. Screenshots y traces en `e2e/test-results/` para debugging.

También verificar que el monorepo sigue limpio:
```bash
pnpm build && pnpm lint && pnpm test
```

## Archivos a crear

```
e2e/
  package.json
  tsconfig.json
  playwright.config.ts
  helpers/
    email-reader.ts
    api-helper.ts
  fixtures/
    auth.fixture.ts
  pages/
    login.page.ts
    register.page.ts
    dashboard.page.ts
    settings-profile.page.ts
    settings-security.page.ts
    settings-organization.page.ts
    settings-api-keys.page.ts
  tests/
    auth-flow.spec.ts
    dashboard.spec.ts
    settings-profile.spec.ts
    settings-security.spec.ts
    settings-organization.spec.ts
    settings-api-keys.spec.ts
```

**Modificar:**
- `pnpm-workspace.yaml` — agregar `"e2e"`
- `.gitignore` — agregar `e2e/test-results/`, `e2e/playwright-report/`, `tmp/`

## Commits esperados (orden)

1. `chore(e2e): scaffold Playwright workspace with config and helpers`
2. `feat(e2e): add auth fixture and login page object`
3. `feat(e2e): add page objects for all protected pages`
4. `test(e2e): add auth flow journey (register, verify, login, logout, magic link)`
5. `test(e2e): add dashboard and profile settings journeys`
6. `test(e2e): add security settings journey`
7. `test(e2e): add organization and api-keys settings journeys`

## Riesgos

- **Timing de webServer:** Playwright espera a que el port responda, pero el API puede tardar en estar listo (DB push, module init). Mitigado con `timeout: 120_000` en el config.
- **Email filesystem race:** si un test previo dejó emails, el `findLatestEmailForRecipient` puede agarrar uno viejo. Mitigación: limpiar `tmp/emails/` en `globalSetup` y usar timestamps únicos en los emails de test.
- **StrictMode double-render:** los tests ya validan contra el browser real con React 18 — cualquier bug de StrictMode que pasó los unit tests aparecerá aquí.
- **SQLite write lock:** si dos tests corren en paralelo y ambos escriben, SQLite puede tirar `SQLITE_BUSY`. Mitigado con `workers: 1` en el config de Playwright (serial execution). Si luego queremos paralelizar, necesitamos DB por test o Postgres.

## Plan siguiente

**Plan 8b** — CI con GitHub Actions: `pnpm lint && pnpm test` en PRs, E2E en merge to main.
