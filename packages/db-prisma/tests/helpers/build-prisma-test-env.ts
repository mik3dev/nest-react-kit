import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaClient } from '@prisma/client';

import { prismaTransactionAls } from '../../src/als.js';
import { resetDatabase } from './reset-database.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SCHEMA_PATH = resolve(HERE, '../../prisma/schema.prisma');

export interface PrismaTestEnv {
  client: PrismaClient;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

/**
 * Creates a fresh SQLite database in a temp directory and pushes the
 * Prisma schema into it. Must be awaited once per test file (typically
 * in beforeAll). The returned `reset` should be called in beforeEach,
 * and `teardown` in afterAll.
 *
 * The `prismaTransactionAls` singleton is exported by the package and
 * shared between repos and PrismaUnitOfWork.
 */
export async function buildPrismaTestEnv(): Promise<PrismaTestEnv> {
  const dir = mkdtempSync(join(tmpdir(), 'nrk-prisma-'));
  const dbPath = join(dir, 'test.db');
  const url = `file:${dbPath}`;

  execSync(
    `pnpm exec prisma db push --schema="${SCHEMA_PATH}" --skip-generate --accept-data-loss`,
    {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    },
  );

  const client = new PrismaClient({
    datasources: { db: { url } },
  });

  return {
    client,
    reset: () => resetDatabase(client),
    teardown: async () => {
      await client.$disconnect();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export { prismaTransactionAls };
