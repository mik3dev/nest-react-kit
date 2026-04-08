# Plan 5d-4 — `apps/api` End-to-End Happy Path Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a single comprehensive end-to-end test that walks the full user journey: register → verify email (read token from `FileEmailSender`) → login → create organization → invite user → accept invitation → register+login as invitee → issue API key → verify API key authenticates → revoke API key → verify revoked key rejected → logout all sessions → verify cookies invalidated. This is the boilerplate's smoke test — if it passes, the full backend works end-to-end for cookie sessions and API keys.

**Architecture:** The test uses `EMAIL_DRIVER=file` via a new `EMAIL_FILE_DIR` env var so each test run writes emails to an isolated temp directory. A new `readEmailBySubject` helper polls the directory until a matching `.html` file appears, then extracts the token from the link embedded in the body. The existing `buildApiTestEnv` is extended to accept an optional email driver configuration.

**Tech Stack:** TypeScript 5.6, NestJS 10, supertest, vitest, `@repo/api`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§11 — Testing, §6 — Flows)

**Milestone:** `pnpm --filter @repo/api test` passes the new e2e happy path test plus the 162 existing tests. `pnpm build` is 9/9. All 445 existing tests still green.

**Out of scope:** Frontend (`apps/web`), password reset e2e flow (covered by unit tests), magic link e2e flow (covered by unit tests).

---

## Task 1: Add `EMAIL_FILE_DIR` env var + use it in `EmailModule`

**Files:**
- Modify: `apps/api/src/config/env.schema.ts`
- Modify: `apps/api/tests/config/env.schema.test.ts`
- Modify: `apps/api/src/email/email.module.ts`

- [ ] **Step 1: Extend the env schema**

Edit `apps/api/src/config/env.schema.ts`. Add `EMAIL_FILE_DIR` as an optional string in the base schema:

```ts
EMAIL_FILE_DIR: z.string().optional(),
```

Place it near the other email fields (right after `SMTP_PASS`).

- [ ] **Step 2: Update the env schema test**

Add one test case to `apps/api/tests/config/env.schema.test.ts` (inside the existing `describe('parseEnv')` block):

```ts
it('accepts EMAIL_FILE_DIR for file driver', () => {
  const env = parseEnv({
    ...BASE,
    EMAIL_DRIVER: 'file',
    EMAIL_FILE_DIR: '/tmp/nrk-e2e-emails',
  });
  expect(env.EMAIL_DRIVER).toBe('file');
  expect(env.EMAIL_FILE_DIR).toBe('/tmp/nrk-e2e-emails');
});
```

Run the test and confirm it passes (the implementation was done in Step 1).

```bash
pnpm --filter @repo/api test -- env.schema.test.ts
```

- [ ] **Step 3: Use `EMAIL_FILE_DIR` in `EmailModule`**

Edit `apps/api/src/email/email.module.ts`. Replace the `file` driver branch so it prefers `EMAIL_FILE_DIR` when set:

```ts
if (driver === 'file') {
  const override = env.get('EMAIL_FILE_DIR');
  const dir = override ?? resolve(process.cwd(), 'tmp/emails');
  return new FileEmailSender(dir);
}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/config/env.schema.ts \
        apps/api/tests/config/env.schema.test.ts \
        apps/api/src/email/email.module.ts
git commit -m "feat(api): add EMAIL_FILE_DIR env var for isolated e2e email directories"
```

---

## Task 2: Extend `buildApiTestEnv` to accept email options

**Files:**
- Modify: `apps/api/tests/helpers/build-api-test-env.ts`

- [ ] **Step 1: Update the helper**

The current `buildApiTestEnv` hardcodes `EMAIL_DRIVER=console`. Change it to accept an optional options argument.

Replace the function signature and body. The new version:

```ts
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PRISMA_SCHEMA = resolve(
  HERE,
  '../../../../packages/db-prisma/prisma/schema.prisma',
);
const PRISMA_BIN = resolve(
  HERE,
  '../../../../packages/db-prisma/node_modules/.bin/prisma',
);

export interface BuildApiTestEnvOptions {
  emailDriver?: 'console' | 'file';
  emailFileDir?: string;
}

export interface ApiTestEnv {
  app: INestApplication;
  moduleRef: TestingModule;
  baseUrl: string;
  emailsDir: string | null;
  teardown: () => Promise<void>;
}

export async function buildApiTestEnv(
  options: BuildApiTestEnvOptions = {},
): Promise<ApiTestEnv> {
  const workDir = mkdtempSync(join(tmpdir(), 'nrk-api-'));
  const dbPath = join(workDir, 'test.db');
  const url = `file:${dbPath}`;

  const emailDriver = options.emailDriver ?? 'console';
  const emailsDir =
    emailDriver === 'file'
      ? (options.emailFileDir ?? join(workDir, 'emails'))
      : null;

  execSync(
    `"${PRISMA_BIN}" db push --schema="${PRISMA_SCHEMA}" --skip-generate --accept-data-loss`,
    {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    },
  );

  Object.assign(process.env, {
    NODE_ENV: 'test',
    API_PORT: '3000',
    API_URL: 'http://localhost:3000',
    APP_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173',
    DB_DRIVER: 'prisma',
    DB_PROVIDER: 'sqlite',
    DATABASE_URL: url,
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
    EMAIL_DRIVER: emailDriver,
    EMAIL_FROM: 'nest-react-kit <no-reply@localhost>',
    EMAIL_APP_NAME: 'nest-react-kit',
    ...(emailsDir ? { EMAIL_FILE_DIR: emailsDir } : {}),
  });

  const { AppModule } = await import('../../src/app.module.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  const baseUrl = 'http://localhost:3000';

  return {
    app,
    moduleRef,
    baseUrl,
    emailsDir,
    teardown: async () => {
      await app.close();
      rmSync(workDir, { recursive: true, force: true });
    },
  };
}
```

Changes vs the existing version:
- New `BuildApiTestEnvOptions` parameter with `emailDriver` and `emailFileDir`.
- New `emailsDir` field on `ApiTestEnv`.
- When `emailDriver === 'file'`, the helper creates `emails/` inside the existing temp workdir (so teardown cleans everything).
- `EMAIL_FILE_DIR` is set in `process.env` so `EmailModule`'s factory picks it up.

- [ ] **Step 2: Confirm existing tests still use the default (console)**

All existing tests call `buildApiTestEnv()` with no arguments. They still pass.

```bash
pnpm --filter @repo/api test
```

Expected: all 162 existing tests still pass.

- [ ] **Step 3: Commit**

```bash
git add apps/api/tests/helpers/build-api-test-env.ts
git commit -m "test(api): extend buildApiTestEnv to accept email driver options"
```

---

## Task 3: Email reading helpers

**Files:**
- Create: `apps/api/tests/helpers/read-email.ts`

- [ ] **Step 1: Create the helper**

```ts
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface CapturedEmail {
  filename: string;
  html: string;
  subject: string;
  to: string;
}

/**
 * Polls the given directory until a file matching the predicate appears,
 * then returns the latest matching email. Throws if the timeout elapses.
 */
export async function waitForEmail(
  dir: string,
  predicate: (email: CapturedEmail) => boolean,
  timeoutMs = 5000,
): Promise<CapturedEmail> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const matches = listEmails(dir).filter(predicate);
    if (matches.length > 0) {
      return matches[matches.length - 1]!;
    }
    await sleep(50);
  }
  throw new Error(
    `waitForEmail: no matching email in ${dir} within ${timeoutMs}ms`,
  );
}

export function listEmails(dir: string): CapturedEmail[] {
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.endsWith('.html'))
    .sort() // ISO timestamp prefix → chronological
    .map((filename) => {
      const html = readFileSync(join(dir, filename), 'utf8');
      const subject = extractLine(html, /<strong>Subject:<\/strong>\s*([^<]+)</);
      const to = extractLine(html, /<strong>To:<\/strong>\s*([^<]+)</);
      return { filename, html, subject, to };
    });
}

/**
 * Extract a token from a link of the form ?token=<value> in the email HTML.
 */
export function extractTokenFromEmail(html: string): string {
  const match = /\?token=([^"&<\s]+)/.exec(html);
  if (!match) {
    throw new Error('extractTokenFromEmail: no token found in email html');
  }
  return match[1]!;
}

function extractLine(html: string, pattern: RegExp): string {
  const match = pattern.exec(html);
  return match ? decodeEntities(match[1]!.trim()) : '';
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/tests/helpers/read-email.ts
git commit -m "test(api): add helpers to read captured emails from FileEmailSender"
```

---

## Task 4: End-to-end happy path test

**Files:**
- Create: `apps/api/tests/e2e/happy-path.test.ts`

This is ONE big test that walks the full flow. Comments explain each step.

- [ ] **Step 1: Write the test**

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

import {
  buildApiTestEnv,
  type ApiTestEnv,
} from '../helpers/build-api-test-env.js';
import {
  extractTokenFromEmail,
  waitForEmail,
} from '../helpers/read-email.js';

interface Cookies {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  rawCookie: string;
}

function extractCookies(setCookie: string[]): Cookies {
  const accessToken =
    setCookie.find((c) => c.startsWith('access_token='))?.split(';')[0] ?? '';
  const refreshToken =
    setCookie.find((c) => c.startsWith('refresh_token='))?.split(';')[0] ?? '';
  const csrfCookie =
    setCookie.find((c) => c.startsWith('csrf_token='))?.split(';')[0] ?? '';
  const csrfToken = csrfCookie.replace(/^csrf_token=/, '');
  const rawCookie = [accessToken, refreshToken, csrfCookie]
    .filter(Boolean)
    .join('; ');
  return { accessToken, refreshToken, csrfToken, rawCookie };
}

describe('E2E — full happy path', () => {
  let env: ApiTestEnv;

  beforeAll(async () => {
    env = await buildApiTestEnv({ emailDriver: 'file' });
  });

  afterAll(async () => {
    await env.teardown();
  });

  it(
    'walks the full user journey register → verify → org → invite → api key → revoke → logout',
    async () => {
      const server = env.app.getHttpServer();
      const emailsDir = env.emailsDir!;

      // -----------------------------------------------------------
      // 1. User A registers.
      // -----------------------------------------------------------
      const registerA = await request(server)
        .post('/auth/register')
        .send({
          email: 'user-a@example.com',
          password: 'correct-horse',
          name: 'User A',
        });
      expect(registerA.status).toBe(201);
      expect(registerA.body.email).toBe('user-a@example.com');
      const userAId = registerA.body.userId as string;

      // -----------------------------------------------------------
      // 2. Read the verification email captured by FileEmailSender.
      // -----------------------------------------------------------
      const verifyEmail = await waitForEmail(
        emailsDir,
        (e) =>
          e.to === 'user-a@example.com' &&
          e.subject.toLowerCase().includes('verify'),
      );
      const verifyToken = extractTokenFromEmail(verifyEmail.html);
      expect(verifyToken.length).toBeGreaterThan(10);

      // -----------------------------------------------------------
      // 3. Confirm the email verification.
      // -----------------------------------------------------------
      const verify = await request(server)
        .post('/auth/verify-email/confirm')
        .send({ token: verifyToken });
      expect(verify.status).toBe(200);
      expect(verify.body).toEqual({ ok: true });

      // -----------------------------------------------------------
      // 4. User A logs in. Capture cookies.
      // -----------------------------------------------------------
      const loginA = await request(server)
        .post('/auth/login')
        .send({ email: 'user-a@example.com', password: 'correct-horse' });
      expect(loginA.status).toBe(200);
      const cookiesA = extractCookies(
        loginA.headers['set-cookie'] as string[],
      );
      expect(cookiesA.accessToken).toBeTruthy();
      expect(cookiesA.csrfToken).toBeTruthy();

      // -----------------------------------------------------------
      // 5. User A creates an organization "Acme Corp".
      // -----------------------------------------------------------
      const createOrg = await request(server)
        .post('/organizations')
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({ name: 'Acme Corp' });
      expect(createOrg.status).toBe(201);
      const orgId = createOrg.body.organization.id as string;
      expect(createOrg.body.organization.slug).toBe('acme-corp');

      // -----------------------------------------------------------
      // 6. User A invites user-b@example.com to the org as admin.
      // -----------------------------------------------------------
      const invite = await request(server)
        .post(`/organizations/${orgId}/invitations`)
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({ email: 'user-b@example.com', role: 'admin' });
      expect(invite.status).toBe(202);

      // -----------------------------------------------------------
      // 7. Read the invitation email captured by FileEmailSender.
      // -----------------------------------------------------------
      const inviteEmail = await waitForEmail(
        emailsDir,
        (e) =>
          e.to === 'user-b@example.com' &&
          e.subject.toLowerCase().includes('invited'),
      );
      const inviteToken = extractTokenFromEmail(inviteEmail.html);

      // -----------------------------------------------------------
      // 8. User B accepts the invitation in register mode
      //    (creates the user + membership atomically).
      // -----------------------------------------------------------
      const accept = await request(server)
        .post('/auth/invitations/accept')
        .send({
          tokenPlain: inviteToken,
          mode: 'register',
          name: 'User B',
          password: 'correct-horse',
        });
      expect(accept.status).toBe(200);
      expect(accept.body.ok).toBe(true);
      const userBId = accept.body.userId as string;

      // -----------------------------------------------------------
      // 9. User B logs in and should see Acme Corp in /me.
      // -----------------------------------------------------------
      const loginB = await request(server)
        .post('/auth/login')
        .send({ email: 'user-b@example.com', password: 'correct-horse' });
      expect(loginB.status).toBe(200);
      const cookiesB = extractCookies(
        loginB.headers['set-cookie'] as string[],
      );

      const meB = await request(server)
        .get('/me')
        .set('Cookie', [cookiesB.rawCookie]);
      expect(meB.status).toBe(200);
      expect(meB.body.user.id).toBe(userBId);
      const orgSlugs = (meB.body.organizations as Array<{ slug: string }>).map(
        (o) => o.slug,
      );
      expect(orgSlugs).toContain('acme-corp');

      // -----------------------------------------------------------
      // 10. User A issues an API key scoped to organization:read.
      // -----------------------------------------------------------
      const issueKey = await request(server)
        .post(`/organizations/${orgId}/api-keys`)
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({
          name: 'E2E key',
          scopes: ['organization:read'],
          ipAllowlist: [],
        });
      expect(issueKey.status).toBe(201);
      const plainKey = issueKey.body.plainKey as string;
      const apiKeyId = issueKey.body.apiKey.id as string;
      expect(plainKey).toMatch(/^nrk_live_/);

      // -----------------------------------------------------------
      // 11. Verify the API key authenticates. We expect a 403
      //     response body "User session required" because the
      //     /organizations/:id handler rejects api_key principals,
      //     but getting past authentication proves the key works.
      // -----------------------------------------------------------
      const apiKeyCall = await request(server)
        .get(`/organizations/${orgId}`)
        .set('Authorization', `Bearer ${plainKey}`);
      // Either 403 (forbidden because controller requires user) or 200
      // (if the controller were to support api keys). Both are NOT 401,
      // which would indicate authentication failure.
      expect(apiKeyCall.status).not.toBe(401);
      expect([200, 403]).toContain(apiKeyCall.status);

      // -----------------------------------------------------------
      // 12. User A revokes the API key.
      // -----------------------------------------------------------
      const revoke = await request(server)
        .delete(`/organizations/${orgId}/api-keys/${apiKeyId}`)
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken);
      expect(revoke.status).toBe(200);

      // -----------------------------------------------------------
      // 13. The revoked key should now be rejected with 401.
      // -----------------------------------------------------------
      const revokedCall = await request(server)
        .get(`/organizations/${orgId}`)
        .set('Authorization', `Bearer ${plainKey}`);
      expect(revokedCall.status).toBe(401);
      expect(revokedCall.body.error).toBe('api_key_revoked');

      // -----------------------------------------------------------
      // 14. User A logs out all sessions.
      // -----------------------------------------------------------
      const logoutAll = await request(server)
        .post('/me/logout-all')
        .set('Cookie', [cookiesA.rawCookie])
        .set('x-csrf-token', cookiesA.csrfToken)
        .send({});
      expect(logoutAll.status).toBe(200);

      // -----------------------------------------------------------
      // 15. A future call with user A's old cookie should be 401.
      // -----------------------------------------------------------
      const staleMe = await request(server)
        .get('/me')
        .set('Cookie', [cookiesA.rawCookie]);
      expect(staleMe.status).toBe(401);

      // -----------------------------------------------------------
      // Basic sanity: user A and user B have different ids.
      // -----------------------------------------------------------
      expect(userAId).not.toBe(userBId);
    },
    30_000, // generous timeout because we spin up a full app and poll files
  );
});
```

- [ ] **Step 2: Run — verify PASSES**

```bash
pnpm --filter @repo/api test -- happy-path.test.ts
```

Expected: the single e2e test passes. It takes a few seconds because it spins up the full Nest app + real SQLite + polls for email files.

If `waitForEmail` times out waiting for the verification email, that means:
- `RegisterUser` fires `void RequestEmailVerification.execute(...)` but the async operation hasn't landed yet → raise the default timeout in `waitForEmail` from 5000 to 10000 ms
- OR the file sender is writing to the wrong directory → check that `EMAIL_FILE_DIR` is set and matches `env.emailsDir`

If the revoked-key call returns 200 instead of 401, the api key may have been re-issued accidentally. Re-read the plan, ensure `revoke` was called on the correct id, and check that the DB row has `revokedAt` set.

- [ ] **Step 3: Commit**

```bash
git add apps/api/tests/e2e/happy-path.test.ts
git commit -m "test(api): add end-to-end happy path test (register → org → invite → api key → revoke → logout)"
```

---

## Task 5: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 9/9 successful.

- [ ] **Step 2: Full api test run**

```bash
pnpm --filter @repo/api test
```

Expected: 162 existing + ~2 new (1 env schema test + 1 e2e test) = ~164 total.

- [ ] **Step 3: Regression checks**

```bash
pnpm --filter @repo/auth test       # 144
pnpm --filter @repo/shared test     # 35
pnpm --filter @repo/db-prisma test  # 46
pnpm --filter @repo/db-mongoose test # 46
pnpm --filter @repo/emails test     # 5
pnpm --filter @repo/core test       # 7
```

All green.

- [ ] **Step 4: Plan complete**

`apps/api` backend is feature-complete with an end-to-end test that exercises every important flow: registration, email verification, login, organization creation, member invitation (including register-on-accept), API key issuance, authentication with Bearer token, revocation, and global logout. The boilerplate's backend is ready for Plan 6 (`apps/web` frontend).
