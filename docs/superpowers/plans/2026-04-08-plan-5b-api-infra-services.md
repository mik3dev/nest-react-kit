# Plan 5b — `apps/api` Infra Services + EmailModule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the concrete adapters for the ports defined by `@repo/core` (`PasswordHasher`, `TokenGenerator`, `Clock`, `IdGenerator`) and by `@repo/auth` (`EmailSender`), plus a JWT signer for the access token (used by HTTP later in Plan 5d). Wire them as injectable NestJS providers and expose them via DI symbols so use cases (Plan 5c) can consume them without knowing the concrete classes.

**Architecture:** A single `InfraModule` exports all the port adapters via DI tokens (the same pattern we use for repositories). `EmailModule` is separate because it has driver selection logic (`console` / `smtp` / `file`) similar to `DatabaseModule`. Each adapter has a focused unit test that verifies behaviour without going through Nest. JWT is delegated to `jose` (modern, ESM-first, zero-dep besides crypto). The token generator uses `node:crypto` for cryptographically-strong random bytes.

**Tech Stack:** TypeScript 5.6, NestJS 10, bcrypt, jose, ulid, nodemailer, `@repo/core`, `@repo/auth`, `@repo/emails`.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§6 — Infra)

**Milestone:** `pnpm --filter @repo/api test` passes the new infra unit tests (bcrypt round-trip, token generator hash determinism, system clock monotonicity, ulid generator uniqueness, JWT sign/verify round-trip, 3 email senders). `pnpm build` is 8/8. `apps/api` boot still works and `GET /health` responds.

**Out of scope (Plan 5c):** `AuthModule`, use case wiring, controllers, guards, filters.

---

## File Structure

```
apps/api/src/
├── infra/
│   ├── infra.module.ts
│   ├── infra.tokens.ts                        # PASSWORD_HASHER, TOKEN_GENERATOR, etc.
│   ├── hashing/
│   │   └── bcrypt-password-hasher.ts
│   ├── tokens/
│   │   ├── crypto-token-generator.ts
│   │   └── jwt-access-token-signer.ts
│   ├── clock/
│   │   └── system-clock.ts
│   └── ids/
│       └── ulid-id-generator.ts
└── email/
    ├── email.module.ts
    ├── email.tokens.ts                        # EMAIL_SENDER
    ├── console-email-sender.ts
    ├── smtp-email-sender.ts
    └── file-email-sender.ts

apps/api/tests/
├── infra/
│   ├── bcrypt-password-hasher.test.ts
│   ├── crypto-token-generator.test.ts
│   ├── jwt-access-token-signer.test.ts
│   ├── system-clock.test.ts
│   └── ulid-id-generator.test.ts
└── email/
    ├── console-email-sender.test.ts
    ├── file-email-sender.test.ts
    └── smtp-email-sender.test.ts
```

---

## Task 1: Add runtime dependencies

**Files:**
- Modify: `apps/api/package.json`

- [ ] **Step 1: Add deps**

Edit `apps/api/package.json` and add to `dependencies`:

```json
"bcrypt": "^5.1.1",
"jose": "^5.9.6",
"nodemailer": "^6.9.16",
"ulid": "^2.3.0"
```

And to `devDependencies`:

```json
"@types/bcrypt": "^5.0.2",
"@types/nodemailer": "^6.4.17"
```

- [ ] **Step 2: Install + verify**

```bash
pnpm install
pnpm --filter @repo/api build
```

Expected: install succeeds, build still passes. The native `bcrypt` package will compile a binding on install — this is normal and may take 10-30 seconds on first run.

If `bcrypt` fails to install on the local machine (rare on macOS arm64), the alternative is `bcryptjs` which is pure JS. Report the issue but do not silently swap — `bcrypt` is preferred for performance.

- [ ] **Step 3: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml
git commit -m "feat(api): add bcrypt, jose, nodemailer, ulid runtime deps"
```

---

## Task 2: `BcryptPasswordHasher` (TDD)

**Files:**
- Create: `apps/api/src/infra/hashing/bcrypt-password-hasher.ts`
- Create: `apps/api/tests/infra/bcrypt-password-hasher.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/infra/bcrypt-password-hasher.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { BcryptPasswordHasher } from '../../src/infra/hashing/bcrypt-password-hasher.js';

describe('BcryptPasswordHasher', () => {
  it('hashes a password and verifies it', async () => {
    const hasher = new BcryptPasswordHasher(4); // low cost for test speed
    const hashed = await hasher.hash('correct-horse-battery');
    expect(hashed).not.toBe('correct-horse-battery');
    expect(hashed.length).toBeGreaterThan(20);
    expect(await hasher.verify('correct-horse-battery', hashed)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const hashed = await hasher.hash('correct-horse-battery');
    expect(await hasher.verify('wrong', hashed)).toBe(false);
  });

  it('produces different hashes for the same input (salted)', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const a = await hasher.hash('same');
    const b = await hasher.hash('same');
    expect(a).not.toBe(b);
    expect(await hasher.verify('same', a)).toBe(true);
    expect(await hasher.verify('same', b)).toBe(true);
  });

  it('returns false (not throws) for malformed hashes', async () => {
    const hasher = new BcryptPasswordHasher(4);
    expect(await hasher.verify('any', 'not-a-bcrypt-hash')).toBe(false);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

Expected: FAIL — cannot resolve `bcrypt-password-hasher.js`.

- [ ] **Step 3: Implement**

Create `apps/api/src/infra/hashing/bcrypt-password-hasher.ts`:

```ts
import bcrypt from 'bcrypt';
import { Injectable } from '@nestjs/common';

import type { PasswordHasher } from '@repo/core';

@Injectable()
export class BcryptPasswordHasher implements PasswordHasher {
  private readonly rounds: number;

  constructor(rounds = 12) {
    this.rounds = rounds;
  }

  async hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.rounds);
  }

  async verify(plain: string, hashed: string): Promise<boolean> {
    try {
      return await bcrypt.compare(plain, hashed);
    } catch {
      return false;
    }
  }
}
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

Expected: 4 new tests pass.

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/infra/hashing apps/api/tests/infra/bcrypt-password-hasher.test.ts
git commit -m "feat(api): add BcryptPasswordHasher infra adapter"
```

---

## Task 3: `CryptoTokenGenerator` (TDD)

**Files:**
- Create: `apps/api/src/infra/tokens/crypto-token-generator.ts`
- Create: `apps/api/tests/infra/crypto-token-generator.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/infra/crypto-token-generator.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CryptoTokenGenerator } from '../../src/infra/tokens/crypto-token-generator.js';

describe('CryptoTokenGenerator', () => {
  it('generates a plain token and a deterministic hash of it', () => {
    const gen = new CryptoTokenGenerator();
    const { plain, hashed } = gen.generate(32);
    expect(plain).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
    expect(plain.length).toBeGreaterThan(40);
    expect(hashed).toBe(gen.hash(plain));
  });

  it('produces different plain tokens on each call', () => {
    const gen = new CryptoTokenGenerator();
    const a = gen.generate();
    const b = gen.generate();
    expect(a.plain).not.toBe(b.plain);
  });

  it('hashes the same input to the same output', () => {
    const gen = new CryptoTokenGenerator();
    expect(gen.hash('hello')).toBe(gen.hash('hello'));
    expect(gen.hash('hello')).not.toBe(gen.hash('world'));
  });

  it('honours the bytes parameter', () => {
    const gen = new CryptoTokenGenerator();
    const small = gen.generate(8);
    const large = gen.generate(64);
    expect(large.plain.length).toBeGreaterThan(small.plain.length);
  });

  it('hashes are hex strings of fixed length (sha256 = 64 chars)', () => {
    const gen = new CryptoTokenGenerator();
    expect(gen.hash('anything')).toMatch(/^[a-f0-9]{64}$/);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/infra/tokens/crypto-token-generator.ts`:

```ts
import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';

import type { GeneratedToken, TokenGenerator } from '@repo/core';

@Injectable()
export class CryptoTokenGenerator implements TokenGenerator {
  generate(bytes = 32): GeneratedToken {
    const plain = randomBytes(bytes).toString('base64url');
    return { plain, hashed: this.hash(plain) };
  }

  hash(plain: string): string {
    return createHash('sha256').update(plain).digest('hex');
  }
}
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/infra/tokens/crypto-token-generator.ts apps/api/tests/infra/crypto-token-generator.test.ts
git commit -m "feat(api): add CryptoTokenGenerator infra adapter"
```

---

## Task 4: `SystemClock` + `UlidIdGenerator` (TDD, batched)

These are both trivial — one commit per adapter, but written together for efficiency.

**Files:**
- Create: `apps/api/src/infra/clock/system-clock.ts`
- Create: `apps/api/src/infra/ids/ulid-id-generator.ts`
- Create: `apps/api/tests/infra/system-clock.test.ts`
- Create: `apps/api/tests/infra/ulid-id-generator.test.ts`

- [ ] **Step 1: SystemClock test**

Create `apps/api/tests/infra/system-clock.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { SystemClock } from '../../src/infra/clock/system-clock.js';

describe('SystemClock', () => {
  it('returns the current Date', () => {
    const clock = new SystemClock();
    const before = Date.now();
    const now = clock.now();
    const after = Date.now();
    expect(now).toBeInstanceOf(Date);
    expect(now.getTime()).toBeGreaterThanOrEqual(before);
    expect(now.getTime()).toBeLessThanOrEqual(after);
  });

  it('returns a fresh Date each call (not the same reference)', () => {
    const clock = new SystemClock();
    const a = clock.now();
    const b = clock.now();
    expect(a).not.toBe(b);
  });
});
```

- [ ] **Step 2: SystemClock impl**

Create `apps/api/src/infra/clock/system-clock.ts`:

```ts
import { Injectable } from '@nestjs/common';
import type { Clock, Timestamp } from '@repo/core';

@Injectable()
export class SystemClock implements Clock {
  now(): Timestamp {
    return new Date();
  }
}
```

- [ ] **Step 3: SystemClock test passes + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/infra/clock apps/api/tests/infra/system-clock.test.ts
git commit -m "feat(api): add SystemClock infra adapter"
```

- [ ] **Step 4: UlidIdGenerator test**

Create `apps/api/tests/infra/ulid-id-generator.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { UlidIdGenerator } from '../../src/infra/ids/ulid-id-generator.js';

describe('UlidIdGenerator', () => {
  it('generates a 26-character Crockford Base32 ULID', () => {
    const gen = new UlidIdGenerator();
    const id = gen.generate();
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('produces unique values across many calls', () => {
    const gen = new UlidIdGenerator();
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i += 1) ids.add(gen.generate());
    expect(ids.size).toBe(1000);
  });

  it('produces lexicographically increasing ids over time', async () => {
    const gen = new UlidIdGenerator();
    const a = gen.generate();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const b = gen.generate();
    expect(b > a).toBe(true);
  });
});
```

- [ ] **Step 5: UlidIdGenerator impl**

Create `apps/api/src/infra/ids/ulid-id-generator.ts`:

```ts
import { ulid } from 'ulid';
import { Injectable } from '@nestjs/common';

import type { Id, IdGenerator } from '@repo/core';

@Injectable()
export class UlidIdGenerator implements IdGenerator {
  generate(): Id {
    return ulid();
  }
}
```

- [ ] **Step 6: Build + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/infra/ids apps/api/tests/infra/ulid-id-generator.test.ts
git commit -m "feat(api): add UlidIdGenerator infra adapter"
```

---

## Task 5: `JwtAccessTokenSigner` (TDD)

This adapter is API-specific (not a `@repo/core` port). It signs and verifies short-lived access JWTs that the HTTP layer puts into a cookie. Plan 5d will use it inside `SessionAuthGuard`.

**Files:**
- Create: `apps/api/src/infra/tokens/jwt-access-token-signer.ts`
- Create: `apps/api/tests/infra/jwt-access-token-signer.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/infra/jwt-access-token-signer.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { JwtAccessTokenSigner } from '../../src/infra/tokens/jwt-access-token-signer.js';

const SECRET = 'a'.repeat(32);

describe('JwtAccessTokenSigner', () => {
  it('signs a payload and verifies it', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    const token = await signer.sign({
      sub: 'user-1',
      sid: 'session-1',
      org: 'org-1',
    });
    expect(token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);

    const verified = await signer.verify(token);
    expect(verified.sub).toBe('user-1');
    expect(verified.sid).toBe('session-1');
    expect(verified.org).toBe('org-1');
  });

  it('rejects a token signed with a different secret', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    const tampered = new JwtAccessTokenSigner({
      secret: 'b'.repeat(32),
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    const token = await signer.sign({ sub: 'u', sid: 's', org: 'o' });
    await expect(tampered.verify(token)).rejects.toThrow();
  });

  it('rejects an expired token', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 1,
      issuer: 'nrk-test',
    });
    const token = await signer.sign({ sub: 'u', sid: 's', org: 'o' });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await expect(signer.verify(token)).rejects.toThrow();
  });

  it('rejects a malformed token', async () => {
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: 900,
      issuer: 'nrk-test',
    });
    await expect(signer.verify('not-a-jwt')).rejects.toThrow();
  });

  it('embeds an exp claim that matches ttlSeconds', async () => {
    const ttl = 900;
    const signer = new JwtAccessTokenSigner({
      secret: SECRET,
      ttlSeconds: ttl,
      issuer: 'nrk-test',
    });
    const before = Math.floor(Date.now() / 1000);
    const token = await signer.sign({ sub: 'u', sid: 's', org: 'o' });
    const verified = await signer.verify(token);
    const exp = verified.exp;
    expect(typeof exp).toBe('number');
    expect(exp).toBeGreaterThanOrEqual(before + ttl - 2);
    expect(exp).toBeLessThanOrEqual(before + ttl + 2);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/infra/tokens/jwt-access-token-signer.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';

export interface JwtAccessTokenSignerConfig {
  secret: string;
  ttlSeconds: number;
  issuer: string;
}

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  org: string;
}

export interface VerifiedAccessToken extends AccessTokenClaims {
  iat: number;
  exp: number;
  iss: string;
}

@Injectable()
export class JwtAccessTokenSigner {
  private readonly key: Uint8Array;

  constructor(private readonly config: JwtAccessTokenSignerConfig) {
    this.key = new TextEncoder().encode(config.secret);
  }

  async sign(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setIssuer(this.config.issuer)
      .setIssuedAt()
      .setExpirationTime(`${this.config.ttlSeconds}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<VerifiedAccessToken> {
    const { payload } = await jwtVerify(token, this.key, {
      issuer: this.config.issuer,
    });
    return payload as unknown as VerifiedAccessToken;
  }
}
```

- [ ] **Step 4: Run — verify PASSES**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/infra/tokens/jwt-access-token-signer.ts apps/api/tests/infra/jwt-access-token-signer.test.ts
git commit -m "feat(api): add JwtAccessTokenSigner with jose"
```

---

## Task 6: `InfraModule` wiring

Wire all five infra adapters into a single `InfraModule` that exports DI tokens, following the same pattern as `DatabaseModule`. Use case classes (Plan 5c) will inject these via `@Inject(SYMBOL)`.

**Files:**
- Create: `apps/api/src/infra/infra.tokens.ts`
- Create: `apps/api/src/infra/infra.module.ts`
- Modify: `apps/api/src/app.module.ts`

- [ ] **Step 1: `infra.tokens.ts`**

```ts
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export const TOKEN_GENERATOR = Symbol('TOKEN_GENERATOR');
export const CLOCK = Symbol('CLOCK');
export const ID_GENERATOR = Symbol('ID_GENERATOR');
export const JWT_ACCESS_TOKEN_SIGNER = Symbol('JWT_ACCESS_TOKEN_SIGNER');
```

- [ ] **Step 2: `infra.module.ts`**

```ts
import { Global, Module, type Provider } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';
import { SystemClock } from './clock/system-clock.js';
import { BcryptPasswordHasher } from './hashing/bcrypt-password-hasher.js';
import { UlidIdGenerator } from './ids/ulid-id-generator.js';
import {
  CLOCK,
  ID_GENERATOR,
  JWT_ACCESS_TOKEN_SIGNER,
  PASSWORD_HASHER,
  TOKEN_GENERATOR,
} from './infra.tokens.js';
import { CryptoTokenGenerator } from './tokens/crypto-token-generator.js';
import { JwtAccessTokenSigner } from './tokens/jwt-access-token-signer.js';

const providers: Provider[] = [
  {
    provide: PASSWORD_HASHER,
    useFactory: () => new BcryptPasswordHasher(),
  },
  {
    provide: TOKEN_GENERATOR,
    useFactory: () => new CryptoTokenGenerator(),
  },
  {
    provide: CLOCK,
    useFactory: () => new SystemClock(),
  },
  {
    provide: ID_GENERATOR,
    useFactory: () => new UlidIdGenerator(),
  },
  {
    provide: JWT_ACCESS_TOKEN_SIGNER,
    inject: [EnvService],
    useFactory: (env: EnvService) =>
      new JwtAccessTokenSigner({
        secret: env.get('JWT_ACCESS_SECRET'),
        ttlSeconds: env.get('JWT_ACCESS_TTL_SECONDS'),
        issuer: env.get('EMAIL_APP_NAME'),
      }),
  },
];

@Global()
@Module({
  providers,
  exports: [
    PASSWORD_HASHER,
    TOKEN_GENERATOR,
    CLOCK,
    ID_GENERATOR,
    JWT_ACCESS_TOKEN_SIGNER,
  ],
})
export class InfraModule {}
```

Note: `@Global()` removes the need to re-import `InfraModule` everywhere. Use case modules will inject by token.

- [ ] **Step 3: Wire `AppModule`**

Edit `apps/api/src/app.module.ts` — append `InfraModule` to the imports list. The current contents are:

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

Update to:

```ts
import { Module } from '@nestjs/common';

import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { InfraModule } from './infra/infra.module.js';

@Module({
  imports: [
    ConfigModule.forRoot(),
    DatabaseModule.forRoot(),
    InfraModule,
    HealthModule,
  ],
})
export class AppModule {}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/infra/infra.tokens.ts apps/api/src/infra/infra.module.ts apps/api/src/app.module.ts
git commit -m "feat(api): wire InfraModule with all port adapters"
```

---

## Task 7: `ConsoleEmailSender` (TDD)

**Files:**
- Create: `apps/api/src/email/console-email-sender.ts`
- Create: `apps/api/tests/email/console-email-sender.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/email/console-email-sender.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { ConsoleEmailSender } from '../../src/email/console-email-sender.js';

describe('ConsoleEmailSender', () => {
  it('writes the email to the configured logger', async () => {
    const lines: string[] = [];
    const logger = { log: (line: string) => lines.push(line) };
    const sender = new ConsoleEmailSender(logger);

    await sender.send({
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello</p>',
      text: 'Hello',
    });

    const all = lines.join('\n');
    expect(all).toContain('miguel@example.com');
    expect(all).toContain('Hello');
  });

  it('falls back to console.log if no logger is provided', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const sender = new ConsoleEmailSender();
      await sender.send({
        to: 'a@b.com',
        subject: 'subj',
        html: '<p>html</p>',
        text: 'text',
      });
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/email/console-email-sender.ts`:

```ts
import { Injectable } from '@nestjs/common';
import type { EmailMessage, EmailSender } from '@repo/auth';

interface Logger {
  log(line: string): void;
}

@Injectable()
export class ConsoleEmailSender implements EmailSender {
  constructor(private readonly logger: Logger = console) {}

  async send(message: EmailMessage): Promise<void> {
    const banner = '─'.repeat(60);
    this.logger.log(banner);
    this.logger.log(`[email] To:      ${message.to}`);
    this.logger.log(`[email] Subject: ${message.subject}`);
    this.logger.log(banner);
    this.logger.log(message.text);
    this.logger.log(banner);
  }
}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/email/console-email-sender.ts apps/api/tests/email/console-email-sender.test.ts
git commit -m "feat(api): add ConsoleEmailSender (default dev sender)"
```

---

## Task 8: `FileEmailSender` (TDD)

Writes each email as an HTML file in a configured directory. Used for e2e tests in Plan 5f.

**Files:**
- Create: `apps/api/src/email/file-email-sender.ts`
- Create: `apps/api/tests/email/file-email-sender.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/email/file-email-sender.test.ts`:

```ts
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileEmailSender } from '../../src/email/file-email-sender.js';

describe('FileEmailSender', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'nrk-emails-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes the email to a file in the directory', async () => {
    const sender = new FileEmailSender(dir);
    await sender.send({
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello, Miguel</p>',
      text: 'Hello, Miguel',
    });

    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    const file = files[0]!;
    expect(file).toContain('miguel');
    expect(file.endsWith('.html')).toBe(true);
    const contents = readFileSync(join(dir, file), 'utf8');
    expect(contents).toContain('Hello, Miguel');
  });

  it('writes one file per send call', async () => {
    const sender = new FileEmailSender(dir);
    await sender.send({
      to: 'a@example.com',
      subject: 's',
      html: '<p>1</p>',
      text: '1',
    });
    await sender.send({
      to: 'b@example.com',
      subject: 's',
      html: '<p>2</p>',
      text: '2',
    });
    expect(readdirSync(dir)).toHaveLength(2);
  });

  it('creates the directory if it does not exist', async () => {
    const subdir = join(dir, 'nested', 'further');
    const sender = new FileEmailSender(subdir);
    await sender.send({
      to: 'a@example.com',
      subject: 's',
      html: '<p>x</p>',
      text: 'x',
    });
    expect(readdirSync(subdir).length).toBe(1);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/email/file-email-sender.ts`:

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';

import type { EmailMessage, EmailSender } from '@repo/auth';

@Injectable()
export class FileEmailSender implements EmailSender {
  constructor(private readonly directory: string) {}

  async send(message: EmailMessage): Promise<void> {
    mkdirSync(this.directory, { recursive: true });
    const safeRecipient = message.to.replace(/[^a-z0-9._-]+/gi, '_');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `${stamp}-${safeRecipient}.html`;
    const body = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(message.subject)}</title>
  </head>
  <body>
    <p><strong>To:</strong> ${escapeHtml(message.to)}</p>
    <p><strong>Subject:</strong> ${escapeHtml(message.subject)}</p>
    <hr>
    ${message.html}
  </body>
</html>
`;
    writeFileSync(join(this.directory, filename), body, 'utf8');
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

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/email/file-email-sender.ts apps/api/tests/email/file-email-sender.test.ts
git commit -m "feat(api): add FileEmailSender"
```

---

## Task 9: `SmtpEmailSender` (TDD)

This wraps `nodemailer`. The test does NOT spin up a real SMTP server — it injects a fake transporter that records calls.

**Files:**
- Create: `apps/api/src/email/smtp-email-sender.ts`
- Create: `apps/api/tests/email/smtp-email-sender.test.ts`

- [ ] **Step 1: Failing test**

Create `apps/api/tests/email/smtp-email-sender.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { SmtpEmailSender } from '../../src/email/smtp-email-sender.js';

describe('SmtpEmailSender', () => {
  it('forwards the message to the underlying transporter', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'msg-1' });
    const transporter = { sendMail };
    const sender = new SmtpEmailSender(transporter, 'noreply@app.test');

    await sender.send({
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello</p>',
      text: 'Hello',
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith({
      from: 'noreply@app.test',
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello</p>',
      text: 'Hello',
    });
  });

  it('propagates transporter errors', async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error('SMTP down'));
    const sender = new SmtpEmailSender({ sendMail }, 'a@b.com');
    await expect(
      sender.send({ to: 't', subject: 's', html: 'h', text: 't' }),
    ).rejects.toThrow('SMTP down');
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/api test
```

- [ ] **Step 3: Implement**

Create `apps/api/src/email/smtp-email-sender.ts`:

```ts
import { Injectable } from '@nestjs/common';
import type { EmailMessage, EmailSender } from '@repo/auth';

export interface SmtpTransporter {
  sendMail(input: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<unknown>;
}

@Injectable()
export class SmtpEmailSender implements EmailSender {
  constructor(
    private readonly transporter: SmtpTransporter,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  }
}
```

Note: the constructor accepts an `SmtpTransporter` interface, NOT `nodemailer.Transporter` directly. This makes the class testable without spinning up SMTP. The actual `nodemailer` import lives in `email.module.ts`, which builds the real transporter from env config.

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/api build
git add apps/api/src/email/smtp-email-sender.ts apps/api/tests/email/smtp-email-sender.test.ts
git commit -m "feat(api): add SmtpEmailSender wrapping nodemailer"
```

---

## Task 10: `EmailModule` with driver selection

Wires the three senders behind a single `EMAIL_SENDER` token, picking which one based on `EnvService.get('EMAIL_DRIVER')`.

**Files:**
- Create: `apps/api/src/email/email.tokens.ts`
- Create: `apps/api/src/email/email.module.ts`
- Modify: `apps/api/src/app.module.ts`

- [ ] **Step 1: `email.tokens.ts`**

```ts
export const EMAIL_SENDER = Symbol('EMAIL_SENDER');
```

- [ ] **Step 2: `email.module.ts`**

```ts
import { resolve } from 'node:path';
import { Global, Module, type Provider } from '@nestjs/common';
import nodemailer from 'nodemailer';

import { EnvService } from '../config/env.service.js';
import { ConsoleEmailSender } from './console-email-sender.js';
import { EMAIL_SENDER } from './email.tokens.js';
import { FileEmailSender } from './file-email-sender.js';
import { SmtpEmailSender } from './smtp-email-sender.js';

const provider: Provider = {
  provide: EMAIL_SENDER,
  inject: [EnvService],
  useFactory: (env: EnvService) => {
    const driver = env.get('EMAIL_DRIVER');
    if (driver === 'smtp') {
      const host = env.get('SMTP_HOST');
      if (!host) throw new Error('SMTP_HOST required when EMAIL_DRIVER=smtp');
      const transporter = nodemailer.createTransport({
        host,
        port: env.get('SMTP_PORT') ?? 587,
        secure: env.get('SMTP_SECURE') ?? false,
        auth:
          env.get('SMTP_USER') && env.get('SMTP_PASS')
            ? { user: env.get('SMTP_USER')!, pass: env.get('SMTP_PASS')! }
            : undefined,
      });
      return new SmtpEmailSender(transporter, env.get('EMAIL_FROM'));
    }
    if (driver === 'file') {
      const dir = resolve(process.cwd(), 'tmp/emails');
      return new FileEmailSender(dir);
    }
    return new ConsoleEmailSender();
  },
};

@Global()
@Module({
  providers: [provider],
  exports: [EMAIL_SENDER],
})
export class EmailModule {}
```

- [ ] **Step 3: Wire into `AppModule`**

Edit `apps/api/src/app.module.ts` and add `EmailModule`:

```ts
import { Module } from '@nestjs/common';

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
    HealthModule,
  ],
})
export class AppModule {}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/api build
git add apps/api/src/email/email.tokens.ts apps/api/src/email/email.module.ts apps/api/src/app.module.ts
git commit -m "feat(api): wire EmailModule with console/smtp/file driver selection"
```

---

## Task 11: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 8/8 successful.

- [ ] **Step 2: Full api test run**

```bash
pnpm --filter @repo/api test
```

Expected: env schema (10) + bcrypt (4) + crypto-token (5) + system-clock (2) + ulid (3) + jwt (5) + console-email (2) + file-email (3) + smtp-email (2) = ~36 tests pass.

- [ ] **Step 3: Boot the server end-to-end**

```bash
cp .env.example .env
DB_PATH="$(pwd)/dev.db"
DATABASE_URL="file:$DB_PATH" pnpm --filter @repo/db-prisma exec prisma db push --schema=./prisma/schema.prisma --skip-generate --accept-data-loss
sed -i.bak "s|DATABASE_URL=file:./dev.db|DATABASE_URL=file:$DB_PATH|" .env && rm .env.bak
set -a; source .env; set +a
pnpm --filter @repo/api start &
API_PID=$!
sleep 3
curl -sS http://localhost:3000/health
kill $API_PID
wait $API_PID 2>/dev/null || true
```

Expected: `{"ok":true,"driver":"prisma","env":"development"}`.

- [ ] **Step 4: Regression checks**

```bash
pnpm --filter @repo/auth test       # 138 tests
pnpm --filter @repo/db-prisma test  # 46 tests
pnpm --filter @repo/db-mongoose test # 46 tests
pnpm --filter @repo/emails test     # 5 tests
```

All still green.

- [ ] **Step 5: Plan complete**

`apps/api` now has:
- Bcrypt password hashing
- Cryptographically-strong token generation with sha256 hashing
- System clock + ULID id generator
- jose-based JWT signer for access tokens
- Three email senders behind a single `EMAIL_SENDER` token
- All wired via `InfraModule` and `EmailModule` (both `@Global`)

Plan 5c can begin building `AuthModule` that wires the 25 use cases against these adapters and the database tokens.
