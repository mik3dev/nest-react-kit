import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildPrismaTestEnv, prismaTransactionAls, type PrismaTestEnv } from './helpers/build-prisma-test-env.js';
import { PrismaUnitOfWork } from '../src/prisma-unit-of-work.js';

describe('PrismaUnitOfWork', () => {
  let env: PrismaTestEnv;
  let uow: PrismaUnitOfWork;

  beforeAll(async () => {
    env = await buildPrismaTestEnv();
    uow = new PrismaUnitOfWork(env.client, prismaTransactionAls);
  });

  beforeEach(async () => {
    await env.reset();
  });

  afterAll(async () => {
    await env.teardown();
  });

  it('runs the work callback and returns its result', async () => {
    const result = await uow.run(async (ctx) => {
      expect(ctx._tag).toBe('TransactionContext');
      return 'ok';
    });
    expect(result).toBe('ok');
  });

  it('propagates errors thrown inside the work callback', async () => {
    await expect(
      uow.run(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });

  it('allows nested async operations to complete', async () => {
    const result = await uow.run(async () => {
      const a = await Promise.resolve(1);
      const b = await Promise.resolve(2);
      return a + b;
    });
    expect(result).toBe(3);
  });
});
