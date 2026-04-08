# Plan 5a — `apps/api` Foundation (ESM + Config + DB Driver Selection) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modernize `apps/api` from CommonJS+`nest build` to ESM+`@swc-node/register` so it can import the workspace packages (`@repo/core`, `@repo/auth`, `@repo/db-prisma`, `@repo/db-mongoose`, `@repo/emails`) which all use the "just-in-time packages" pattern. Add a typed environment module with zod validation, and wire a conditional DB driver module that loads either `@repo/db-prisma` or `@repo/db-mongoose` based on the `DB_DRIVER` env var — exposing all six repository + `UnitOfWork` interfaces via a single set of DI tokens.

**Architecture:** `apps/api` uses ESM natively via `"type": "module"` + the SWC ESM loader (`@swc-node/register`). SWC is mandatory (not `tsx`) because esbuild does not emit `emitDecoratorMetadata` and NestJS's DI system depends on that metadata to resolve constructor parameters. SWC supports legacy decorators + `decoratorMetadata`, so all NestJS injections work with the natural `constructor(private readonly env: EnvService)` syntax — no manual `@Inject(Token)` decorators needed. `build` becomes `tsc --noEmit` (type-check only), consistent with the other packages. Env validation runs at startup via zod — the process terminates with a clear error if any required variable is missing or invalid. A new `DatabaseModule` picks between two internal modules (`PrismaInfraModule` / `MongooseInfraModule`) at boot time; both export the same DI tokens (`USER_REPOSITORY`, `ORGANIZATION_REPOSITORY`, etc.) so the rest of the backend is blind to the active driver.

**Tech Stack:** TypeScript 5.6, NestJS 10, `@swc-node/register`, `@swc/core`, zod, reflect-metadata, `@repo/core`, `@repo/db-prisma`, `@repo/db-mongoose`, `@repo/auth`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§6, §10)

**Milestone:** `apps/api` boots via `pnpm --filter @repo/api dev`, loads env from `.env`, picks a DB driver, and responds to a `GET /health` endpoint that returns `{ ok: true, driver: 'prisma' | 'mongoose' }`. `pnpm build` is 8/8 (now including `@repo/api` via `tsc --noEmit`). No regressions in the 242 existing tests.

**Out of scope (Plan 5b):** Infra services (`BcryptPasswordHasher`, `CryptoTokenGenerator`, `UlidGenerator`, `SystemClock`, `JwtAccessTokenSigner`), `EmailModule`, use case wiring, `AuthModule`, controllers, guards, filters, CSRF/throttler, e2e tests.

---

## File Structure

```
apps/api/
├── package.json              # type: module, @swc-node/register, dev/start/build scripts updated
├── tsconfig.json             # moduleResolution: Bundler, module: ESNext, noEmit
├── .swcrc                    # legacy decorators + decoratorMetadata
├── nest-cli.json             # removed
├── src/
│   ├── main.ts               # ESM bootstrap
│   ├── app.module.ts         # imports ConfigModule + DatabaseModule + HealthModule
│   ├── config/
│   │   ├── config.module.ts  # Global module providing Env
│   │   ├── env.schema.ts     # zod schema + Env type
│   │   └── env.service.ts    # Injectable wrapper around validated env
│   ├── database/
│   │   ├── database.module.ts            # registerAsync that picks a driver
│   │   ├── database.tokens.ts            # DI symbol constants
│   │   ├── prisma-infra.module.ts        # exports the 6 repos + UoW from @repo/db-prisma
│   │   └── mongoose-infra.module.ts      # exports the 6 repos + UoW from @repo/db-mongoose
│   └── health/
│       ├── health.module.ts
│       └── health.controller.ts          # GET /health returns { ok, driver }
├── .env.example              # root of apps/api
└── .env                      # developer copy (gitignored via root .gitignore)
```

---

## Task 1: Modernize `apps/api` package to ESM + `@swc-node/register`

**Files:**
- Modify: `apps/api/package.json`
- Modify: `apps/api/tsconfig.json`
- Create: `apps/api/.swcrc`
- Delete: `apps/api/nest-cli.json` (no longer needed without `nest build`)
- Delete: `apps/api/tsconfig.build.json` (no longer needed)
- Modify: `apps/api/src/main.ts`
- Modify: `apps/api/src/app.module.ts` (remove old controller/service wiring; we'll rebuild below)
- Delete: `apps/api/src/app.controller.ts`
- Delete: `apps/api/src/app.service.ts`

- [ ] **Step 1: Rewrite `package.json`**

Replace `apps/api/package.json` with:

```json
{
  "name": "@repo/api",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "tsc -p tsconfig.json --noEmit",
    "dev": "node --import @swc-node/register/esm-register --watch src/main.ts",
    "start": "node --import @swc-node/register/esm-register src/main.ts",
    "lint": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "clean": "rm -rf dist .turbo"
  },
  "dependencies": {
    "@nestjs/common": "^10.4.15",
    "@nestjs/core": "^10.4.15",
    "@nestjs/platform-express": "^10.4.15",
    "@repo/auth": "workspace:*",
    "@repo/core": "workspace:*",
    "@repo/db-mongoose": "workspace:*",
    "@repo/db-prisma": "workspace:*",
    "@repo/emails": "workspace:*",
    "mongoose": "^8.8.3",
    "reflect-metadata": "^0.2.2",
    "rxjs": "^7.8.1",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@swc-node/register": "^1.10.9",
    "@swc/core": "^1.10.1",
    "@types/express": "^5.0.0",
    "@types/node": "^22.10.2",
    "typescript": "^5.6.3",
    "vitest": "^2.1.8"
  }
}
```

Notes:
- `@swc-node/register` is the SWC-based ESM loader. It compiles TypeScript on the fly **and** emits decorator metadata, which `tsx` (esbuild) cannot do.
- `@swc/core` is the SWC compiler binary that `@swc-node/register` depends on.
- `--import @swc-node/register/esm-register` is Node's modern way to register an ESM loader (`--import` is the post-Node 20 replacement for the older `--loader`).
- `--watch` is Node's built-in file watcher (Node 20+) — no need for `nodemon` or `tsx watch`.
- `mongoose` is added as a direct dep because `mongoose-infra.module.ts` (Task 3) imports it directly to create a connection.

- [ ] **Step 1b: Create `.swcrc`**

Create `apps/api/.swcrc`:

```json
{
  "$schema": "https://json.schemastore.org/swcrc",
  "sourceMaps": "inline",
  "module": {
    "type": "es6"
  },
  "jsc": {
    "target": "es2022",
    "parser": {
      "syntax": "typescript",
      "decorators": true,
      "dynamicImport": true
    },
    "transform": {
      "legacyDecorator": true,
      "decoratorMetadata": true
    },
    "keepClassNames": true
  }
}
```

The two critical lines are `"legacyDecorator": true` and `"decoratorMetadata": true` — without them NestJS's DI cannot read constructor parameter types and you would have to write `@Inject(Token)` on every constructor parameter. With them, normal NestJS DI works as expected.

`keepClassNames: true` is required because NestJS uses `class.name` internally to label providers in error messages and circular dependency detection.

Notes:
- `"type": "module"` — enables ESM for the whole package.
- `dev` uses `tsx watch` — hot reload based on esbuild, understands TS + decorators.
- `build` becomes `tsc --noEmit` — only type-checks, no emit. This matches the pattern used by `@repo/core`, `@repo/auth`, etc.
- `start` is `tsx src/main.ts` — production runs via `tsx` too. This is the canonical pattern for non-bundled ESM monorepo apps.
- Workspace deps added: `@repo/auth`, `@repo/core`, `@repo/db-mongoose`, `@repo/db-prisma`, `@repo/emails`. Only `@repo/core` + `@repo/db-prisma` + `@repo/db-mongoose` are used in Plan 5a; the others are added now so `pnpm install` wires them once.
- Jest + ts-jest dropped in favour of Vitest for consistency across the monorepo.

- [ ] **Step 2: Rewrite `tsconfig.json`**

Replace `apps/api/tsconfig.json` with:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "declaration": false,
    "sourceMap": true,
    "resolveJsonModule": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

Notes:
- `"module": "ESNext"` + `"moduleResolution": "Bundler"` — standard ESM monorepo config. Lets `.js` extensions in imports resolve to `.ts` files during type-check and lets tsx handle runtime.
- `"experimentalDecorators": true` + `"emitDecoratorMetadata": true` — required for NestJS's DI + decorators.
- `"noEmit": true` — we never emit; `tsx` runs the sources directly.

- [ ] **Step 3: Delete the legacy Nest CLI artifacts**

```bash
rm apps/api/nest-cli.json
rm apps/api/tsconfig.build.json
```

- [ ] **Step 4: Delete the old scaffold controllers**

```bash
rm apps/api/src/app.controller.ts
rm apps/api/src/app.service.ts
```

- [ ] **Step 5: Rewrite `src/main.ts` as an ESM bootstrap**

Replace `apps/api/src/main.ts` with:

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`[api] listening on http://localhost:${port}`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[api] failed to bootstrap:', err);
  process.exit(1);
});
```

- [ ] **Step 6: Stub `src/app.module.ts`**

Replace with an empty module that will be filled in Task 4:

```ts
import { Module } from '@nestjs/common';

@Module({})
export class AppModule {}
```

- [ ] **Step 7: Install and verify dev boot**

```bash
pnpm install
pnpm --filter @repo/api build
```

Expected: install succeeds (adds `@swc-node/register`, `@swc/core`, `zod`, workspace deps), build (`tsc --noEmit`) is green.

Then verify the runtime actually boots:

```bash
pnpm --filter @repo/api exec node --import @swc-node/register/esm-register src/main.ts &
sleep 3
curl -sS http://localhost:3000/ || true
kill %1 2>/dev/null || true
```

You should see `[api] listening on http://localhost:3000` in stdout. Curl will return 404 because there are no routes yet — that's fine. Kill the process.

If the runtime fails to start because of a missing `reflect-metadata` load order or an ESM/CJS mismatch in `@nestjs/common`, STOP and report BLOCKED with the exact error. NestJS 10 publishes dual ESM/CJS builds so ESM consumption should work out of the box, but version mismatches can cause issues.

If you see "Reflect.getMetadata is not a function" the cause is `reflect-metadata` not being loaded as the first import — make sure `main.ts` has `import 'reflect-metadata';` as line 1.

- [ ] **Step 8: Commit**

```bash
git add apps/api pnpm-lock.yaml
git rm apps/api/nest-cli.json apps/api/tsconfig.build.json apps/api/src/app.controller.ts apps/api/src/app.service.ts
git commit -m "refactor(api): migrate apps/api to ESM with tsx runtime"
```

Note: the `git rm` commands should run successfully because those files exist in the current commit. If they are already deleted in the working tree from Step 3/4, `git add -A` will pick up the deletions — in that case skip the explicit `git rm` lines.

---

## Task 2: Env schema and config module (TDD)

**Files:**
- Create: `apps/api/src/config/env.schema.ts`
- Create: `apps/api/src/config/env.service.ts`
- Create: `apps/api/src/config/config.module.ts`
- Create: `apps/api/tests/config/env.schema.test.ts`
- Create: `apps/api/vitest.config.ts`

- [ ] **Step 1: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
    },
  },
});
```

- [ ] **Step 2: Write the failing test**

Create `apps/api/tests/config/env.schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.schema.js';

const BASE = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  API_URL: 'http://localhost:3000',
  APP_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  DB_DRIVER: 'prisma',
  DATABASE_URL: 'file:./dev.db',
  DB_PROVIDER: 'sqlite',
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

describe('parseEnv', () => {
  it('parses a complete Prisma env', () => {
    const env = parseEnv(BASE);
    expect(env.DB_DRIVER).toBe('prisma');
    expect(env.DATABASE_URL).toBe('file:./dev.db');
    expect(env.API_PORT).toBe(3000);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
  });

  it('coerces numeric strings to numbers', () => {
    const env = parseEnv(BASE);
    expect(typeof env.API_PORT).toBe('number');
    expect(typeof env.SESSION_REFRESH_TTL_DAYS).toBe('number');
    expect(typeof env.MAX_FAILED_LOGIN_ATTEMPTS).toBe('number');
  });

  it('splits comma-separated CORS_ORIGINS and trims whitespace', () => {
    const env = parseEnv({
      ...BASE,
      CORS_ORIGINS: 'http://a.test, http://b.test ,http://c.test',
    });
    expect(env.CORS_ORIGINS).toEqual([
      'http://a.test',
      'http://b.test',
      'http://c.test',
    ]);
  });

  it('requires DATABASE_URL when DB_DRIVER is prisma', () => {
    const { DATABASE_URL: _omit, ...rest } = BASE;
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('requires MONGO_URL when DB_DRIVER is mongoose', () => {
    const { DATABASE_URL: _omit, ...rest } = BASE;
    expect(() =>
      parseEnv({ ...rest, DB_DRIVER: 'mongoose' }),
    ).toThrow(/MONGO_URL/);
  });

  it('accepts a complete Mongoose env', () => {
    const { DATABASE_URL: _omit, DB_PROVIDER: _omit2, ...rest } = BASE;
    const env = parseEnv({
      ...rest,
      DB_DRIVER: 'mongoose',
      MONGO_URL: 'mongodb://localhost:27017/nrk?replicaSet=rs0',
    });
    expect(env.DB_DRIVER).toBe('mongoose');
    expect(env.MONGO_URL).toBe('mongodb://localhost:27017/nrk?replicaSet=rs0');
  });

  it('requires SMTP_HOST when EMAIL_DRIVER is smtp', () => {
    expect(() =>
      parseEnv({ ...BASE, EMAIL_DRIVER: 'smtp' }),
    ).toThrow(/SMTP_HOST/);
  });

  it('accepts a complete smtp email env', () => {
    const env = parseEnv({
      ...BASE,
      EMAIL_DRIVER: 'smtp',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'user',
      SMTP_PASS: 'pass',
    });
    expect(env.EMAIL_DRIVER).toBe('smtp');
    expect(env.SMTP_HOST).toBe('smtp.example.com');
    expect(env.SMTP_PORT).toBe(587);
    expect(env.SMTP_SECURE).toBe(false);
  });

  it('rejects a too-short JWT secret', () => {
    expect(() =>
      parseEnv({ ...BASE, JWT_ACCESS_SECRET: 'short' }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects invalid URLs', () => {
    expect(() =>
      parseEnv({ ...BASE, API_URL: 'not-a-url' }),
    ).toThrow(/API_URL/);
  });
});
```

- [ ] **Step 3: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

Expected: FAIL — cannot resolve `../../src/config/env.schema.js`.

- [ ] **Step 4: Implement `env.schema.ts`**

Create `apps/api/src/config/env.schema.ts`:

```ts
import { z } from 'zod';

const booleanFromString = z
  .union([z.literal('true'), z.literal('false')])
  .transform((v) => v === 'true');

const commaSeparated = z
  .string()
  .transform((raw) =>
    raw
      .split(',')
      .map((piece) => piece.trim())
      .filter((piece) => piece.length > 0),
  );

const baseSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  API_URL: z.string().url(),
  APP_URL: z.string().url(),
  CORS_ORIGINS: commaSeparated,

  DB_DRIVER: z.enum(['prisma', 'mongoose']),
  DB_PROVIDER: z.enum(['sqlite', 'postgresql', 'mysql']).optional(),
  DATABASE_URL: z.string().optional(),
  MONGO_URL: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive(),
  SESSION_REFRESH_TTL_DAYS: z.coerce.number().int().positive(),

  PASSWORD_MIN_LENGTH: z.coerce.number().int().positive(),
  MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().positive(),
  LOCKOUT_MINUTES: z.coerce.number().int().positive(),
  MAGIC_LINK_TTL_MINUTES: z.coerce.number().int().positive(),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive(),
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive(),
  INVITATION_TTL_DAYS: z.coerce.number().int().positive(),

  EMAIL_DRIVER: z.enum(['console', 'smtp', 'file']),
  EMAIL_FROM: z.string().min(1),
  EMAIL_APP_NAME: z.string().min(1),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_SECURE: booleanFromString.optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
});

export const envSchema = baseSchema.superRefine((env, ctx) => {
  if (env.DB_DRIVER === 'prisma' && !env.DATABASE_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DATABASE_URL'],
      message: 'DATABASE_URL is required when DB_DRIVER=prisma',
    });
  }
  if (env.DB_DRIVER === 'mongoose' && !env.MONGO_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['MONGO_URL'],
      message: 'MONGO_URL is required when DB_DRIVER=mongoose',
    });
  }
  if (env.EMAIL_DRIVER === 'smtp' && !env.SMTP_HOST) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['SMTP_HOST'],
      message: 'SMTP_HOST is required when EMAIL_DRIVER=smtp',
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}`);
  }
  return result.data;
}
```

- [ ] **Step 5: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

Expected: all 10 env schema tests pass.

- [ ] **Step 6: Create `env.service.ts`**

```ts
import { Injectable } from '@nestjs/common';
import type { Env } from './env.schema.js';

@Injectable()
export class EnvService {
  constructor(private readonly env: Env) {}

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }

  get all(): Env {
    return this.env;
  }
}
```

- [ ] **Step 7: Create `config.module.ts`**

```ts
import { Global, Module, type DynamicModule } from '@nestjs/common';

import { parseEnv, type Env } from './env.schema.js';
import { EnvService } from './env.service.js';

@Global()
@Module({})
export class ConfigModule {
  static forRoot(): DynamicModule {
    const env: Env = parseEnv(process.env as Record<string, string | undefined>);
    const service = new EnvService(env);
    return {
      module: ConfigModule,
      providers: [
        { provide: EnvService, useValue: service },
      ],
      exports: [EnvService],
    };
  }
}
```

Notes:
- `parseEnv` runs at module load. If any required var is missing, the process throws with a clear error message before the server starts.
- `@Global()` makes `EnvService` available everywhere without re-importing `ConfigModule`.

- [ ] **Step 8: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/config apps/api/tests apps/api/vitest.config.ts
git commit -m "feat(api): add zod-based env schema and ConfigModule"
```

---

## Task 3: Database module with conditional driver selection

This task creates a `DatabaseModule` that picks between `@repo/db-prisma` and `@repo/db-mongoose` based on `EnvService.get('DB_DRIVER')` at boot time. Both internal infra modules expose the same DI tokens so nothing downstream has to know which driver is active.

**Files:**
- Create: `apps/api/src/database/database.tokens.ts`
- Create: `apps/api/src/database/prisma-infra.module.ts`
- Create: `apps/api/src/database/mongoose-infra.module.ts`
- Create: `apps/api/src/database/database.module.ts`

- [ ] **Step 1: `database.tokens.ts`**

```ts
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
export const ORGANIZATION_REPOSITORY = Symbol('ORGANIZATION_REPOSITORY');
export const MEMBERSHIP_REPOSITORY = Symbol('MEMBERSHIP_REPOSITORY');
export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');
export const API_KEY_REPOSITORY = Symbol('API_KEY_REPOSITORY');
export const VERIFICATION_TOKEN_REPOSITORY = Symbol(
  'VERIFICATION_TOKEN_REPOSITORY',
);
export const UNIT_OF_WORK = Symbol('UNIT_OF_WORK');
```

- [ ] **Step 2: `prisma-infra.module.ts`**

```ts
import {
  Module,
  OnApplicationShutdown,
  type OnModuleInit,
  type Provider,
} from '@nestjs/common';

import {
  PrismaApiKeyRepository,
  PrismaClient,
  PrismaMembershipRepository,
  PrismaOrganizationRepository,
  PrismaSessionRepository,
  PrismaUnitOfWork,
  PrismaUserRepository,
  PrismaVerificationTokenRepository,
} from '@repo/db-prisma';

import { EnvService } from '../config/env.service.js';
import {
  API_KEY_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from './database.tokens.js';

const PRISMA_CLIENT = Symbol('PRISMA_CLIENT');

const providers: Provider[] = [
  {
    provide: PRISMA_CLIENT,
    inject: [EnvService],
    useFactory: (env: EnvService) => {
      const url = env.get('DATABASE_URL');
      return new PrismaClient({
        datasources: url ? { db: { url } } : undefined,
      });
    },
  },
  {
    provide: USER_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) => new PrismaUserRepository(client),
  },
  {
    provide: ORGANIZATION_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaOrganizationRepository(client),
  },
  {
    provide: MEMBERSHIP_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaMembershipRepository(client),
  },
  {
    provide: SESSION_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) => new PrismaSessionRepository(client),
  },
  {
    provide: API_KEY_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) => new PrismaApiKeyRepository(client),
  },
  {
    provide: VERIFICATION_TOKEN_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaVerificationTokenRepository(client),
  },
  {
    provide: UNIT_OF_WORK,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) => new PrismaUnitOfWork(client),
  },
];

@Module({
  providers,
  exports: [
    USER_REPOSITORY,
    ORGANIZATION_REPOSITORY,
    MEMBERSHIP_REPOSITORY,
    SESSION_REPOSITORY,
    API_KEY_REPOSITORY,
    VERIFICATION_TOKEN_REPOSITORY,
    UNIT_OF_WORK,
  ],
})
export class PrismaInfraModule
  implements OnModuleInit, OnApplicationShutdown
{
  constructor() {}

  async onModuleInit(): Promise<void> {
    // PrismaClient connects lazily on first query; nothing to do here.
  }

  async onApplicationShutdown(): Promise<void> {
    // Disconnect handled by PrismaClient on SIGTERM; keep this empty for now.
  }
}
```

- [ ] **Step 3: `mongoose-infra.module.ts`**

```ts
import {
  Module,
  OnApplicationShutdown,
  type OnModuleInit,
  type Provider,
} from '@nestjs/common';
import mongoose, { type Connection } from 'mongoose';

import {
  MongooseApiKeyRepository,
  MongooseMembershipRepository,
  MongooseOrganizationRepository,
  MongooseSessionRepository,
  MongooseUnitOfWork,
  MongooseUserRepository,
  MongooseVerificationTokenRepository,
} from '@repo/db-mongoose';

import { EnvService } from '../config/env.service.js';
import {
  API_KEY_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from './database.tokens.js';

const MONGOOSE_CONNECTION = Symbol('MONGOOSE_CONNECTION');

const providers: Provider[] = [
  {
    provide: MONGOOSE_CONNECTION,
    inject: [EnvService],
    useFactory: async (env: EnvService): Promise<Connection> => {
      const url = env.get('MONGO_URL');
      if (!url) {
        throw new Error('MONGO_URL is not set (should have been validated)');
      }
      const connection = mongoose.createConnection(url);
      await connection.asPromise();
      return connection;
    },
  },
  {
    provide: USER_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseUserRepository(connection),
  },
  {
    provide: ORGANIZATION_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseOrganizationRepository(connection),
  },
  {
    provide: MEMBERSHIP_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseMembershipRepository(connection),
  },
  {
    provide: SESSION_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseSessionRepository(connection),
  },
  {
    provide: API_KEY_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseApiKeyRepository(connection),
  },
  {
    provide: VERIFICATION_TOKEN_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseVerificationTokenRepository(connection),
  },
  {
    provide: UNIT_OF_WORK,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseUnitOfWork(connection),
  },
];

@Module({
  providers,
  exports: [
    USER_REPOSITORY,
    ORGANIZATION_REPOSITORY,
    MEMBERSHIP_REPOSITORY,
    SESSION_REPOSITORY,
    API_KEY_REPOSITORY,
    VERIFICATION_TOKEN_REPOSITORY,
    UNIT_OF_WORK,
  ],
})
export class MongooseInfraModule
  implements OnModuleInit, OnApplicationShutdown
{
  async onModuleInit(): Promise<void> {
    // Connection is established in the factory above.
  }

  async onApplicationShutdown(): Promise<void> {
    // Connection cleanup happens when the Nest app closes the module.
  }
}
```

- [ ] **Step 4: `database.module.ts`**

```ts
import { Global, Module, type DynamicModule } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';
import { MongooseInfraModule } from './mongoose-infra.module.js';
import { PrismaInfraModule } from './prisma-infra.module.js';

@Global()
@Module({})
export class DatabaseModule {
  static forRoot(): DynamicModule {
    const driver = process.env.DB_DRIVER;
    const infraModule =
      driver === 'mongoose' ? MongooseInfraModule : PrismaInfraModule;

    return {
      module: DatabaseModule,
      imports: [infraModule],
      exports: [infraModule],
    };
  }
}
```

Note: we read `DB_DRIVER` directly from `process.env` here rather than from `EnvService` because the selection happens at module-definition time, before the DI container has instantiated providers. The actual validation (via `parseEnv`) already ran inside `ConfigModule.forRoot()` earlier in `AppModule`, so by the time this runs we know the value is valid.

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/database
git commit -m "feat(api): add DatabaseModule with conditional Prisma/Mongoose driver selection"
```

---

## Task 4: Health controller + AppModule wiring

**Files:**
- Create: `apps/api/src/health/health.controller.ts`
- Create: `apps/api/src/health/health.module.ts`
- Modify: `apps/api/src/app.module.ts`

- [ ] **Step 1: `health.controller.ts`**

```ts
import { Controller, Get } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly env: EnvService) {}

  @Get()
  check(): { ok: true; driver: 'prisma' | 'mongoose'; env: string } {
    return {
      ok: true,
      driver: this.env.get('DB_DRIVER'),
      env: this.env.get('NODE_ENV'),
    };
  }
}
```

- [ ] **Step 2: `health.module.ts`**

```ts
import { Module } from '@nestjs/common';

import { HealthController } from './health.controller.js';

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
```

- [ ] **Step 3: Wire `AppModule`**

Replace `apps/api/src/app.module.ts` with:

```ts
import { Module } from '@nestjs/common';

import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';

@Module({
  imports: [ConfigModule.forRoot(), DatabaseModule.forRoot(), HealthModule],
})
export class AppModule {}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src
git commit -m "feat(api): wire ConfigModule, DatabaseModule and HealthModule"
```

---

## Task 5: `.env.example` at the repo root

**Files:**
- Create: `.env.example`
- Modify: `.gitignore` to explicitly ignore `.env`

- [ ] **Step 1: Create `.env.example` at the repo root**

```bash
# ===== Runtime =====
NODE_ENV=development
API_PORT=3000
API_URL=http://localhost:3000
APP_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173

# ===== Database =====
DB_DRIVER=prisma                   # prisma | mongoose
DB_PROVIDER=sqlite                 # sqlite | postgresql | mysql (Prisma only)
DATABASE_URL=file:./dev.db

# For DB_DRIVER=mongoose, uncomment and set:
# MONGO_URL=mongodb://localhost:27017/nrk_dev?replicaSet=rs0

# ===== Auth / Sessions =====
JWT_ACCESS_SECRET=dev-access-secret-change-me-min-32-chars-long
JWT_ACCESS_TTL_SECONDS=900
SESSION_REFRESH_TTL_DAYS=30

PASSWORD_MIN_LENGTH=8
MAX_FAILED_LOGIN_ATTEMPTS=5
LOCKOUT_MINUTES=15
MAGIC_LINK_TTL_MINUTES=15
PASSWORD_RESET_TTL_MINUTES=30
EMAIL_VERIFICATION_TTL_HOURS=24
INVITATION_TTL_DAYS=7

# ===== Email =====
EMAIL_DRIVER=console               # console | smtp | file
EMAIL_FROM="nest-react-kit <no-reply@localhost>"
EMAIL_APP_NAME="nest-react-kit"

# For EMAIL_DRIVER=smtp, uncomment and set:
# SMTP_HOST=localhost
# SMTP_PORT=1025
# SMTP_SECURE=false
# SMTP_USER=
# SMTP_PASS=
```

- [ ] **Step 2: Verify `.gitignore` already ignores `.env`**

The root `.gitignore` should already contain a `.env` line. If not, append it:

```
.env
.env.local
```

- [ ] **Step 3: Commit**

```bash
git add .env.example .gitignore
git commit -m "feat: add root .env.example for apps/api"
```

---

## Task 6: Final verification — boot the server end-to-end

- [ ] **Step 1: Create a working `.env` file**

Copy the example:

```bash
cp .env.example .env
```

(Developer-local file. `.gitignore` keeps it out of version control.)

- [ ] **Step 2: Generate the Prisma client and push the schema into a local SQLite file**

The health endpoint does not hit the database, but we want to verify the full startup path does not error on the Prisma driver bootstrap.

```bash
pnpm --filter @repo/db-prisma exec prisma generate --schema=./prisma/schema.prisma
DATABASE_URL="file:$(pwd)/dev.db" pnpm --filter @repo/db-prisma exec prisma db push --schema=./prisma/schema.prisma --skip-generate --accept-data-loss
```

Update `.env` so `DATABASE_URL` points to the absolute path created above. (Or leave it as `file:./dev.db` relative — Prisma resolves relative to the schema file location, which is `packages/db-prisma/prisma/`. For testing purposes, the absolute path is simpler.)

- [ ] **Step 3: Boot the API in the background**

```bash
set -a; source .env; set +a
pnpm --filter @repo/api start &
API_PID=$!
```

Wait up to 5 seconds for the server to print `[api] listening on http://localhost:3000`. The first boot may take an extra second while SWC compiles the source files.

- [ ] **Step 4: Hit the health endpoint**

```bash
curl -sS http://localhost:3000/health
```

Expected output (something like):

```json
{"ok":true,"driver":"prisma","env":"development"}
```

- [ ] **Step 5: Stop the server**

```bash
kill $API_PID
wait $API_PID 2>/dev/null || true
```

- [ ] **Step 6: Run the full monorepo build + tests as a regression check**

```bash
pnpm build
pnpm --filter @repo/api test
pnpm --filter @repo/auth test
pnpm --filter @repo/db-prisma test
pnpm --filter @repo/db-mongoose test
pnpm --filter @repo/emails test
```

Expected:
- `pnpm build`: 8/8 successful (now `@repo/api` uses `tsc --noEmit`).
- `@repo/api`: 10 env schema tests pass.
- `@repo/auth`: 138 tests.
- `@repo/db-prisma`: 46 tests.
- `@repo/db-mongoose`: 46 tests.
- `@repo/emails`: 5 tests.

- [ ] **Step 7: Plan complete**

`apps/api` now:
- Boots under ESM + tsx.
- Validates environment at startup with a clear error on misconfiguration.
- Picks between Prisma and Mongoose drivers via `DB_DRIVER` and exposes all six repository + `UnitOfWork` tokens regardless.
- Responds to `GET /health` confirming the active driver.

Plan 5b can begin adding infra services (BcryptPasswordHasher, CryptoTokenGenerator, SystemClock, UlidGenerator, JwtAccessTokenSigner) and the EmailModule with three `EmailSender` implementations.
