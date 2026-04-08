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

export interface ApiTestEnv {
  app: INestApplication;
  moduleRef: TestingModule;
  baseUrl: string;
  teardown: () => Promise<void>;
}

export async function buildApiTestEnv(): Promise<ApiTestEnv> {
  const dir = mkdtempSync(join(tmpdir(), 'nrk-api-'));
  const dbPath = join(dir, 'test.db');
  const url = `file:${dbPath}`;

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
    EMAIL_DRIVER: 'console',
    EMAIL_FROM: 'nest-react-kit <no-reply@localhost>',
    EMAIL_APP_NAME: 'nest-react-kit',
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
    teardown: async () => {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
