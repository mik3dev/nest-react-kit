import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  buildMongooseTestEnv,
  mongooseSessionAls,
  type MongooseTestEnv,
} from './helpers/build-mongoose-test-env.js';
import { MongooseUnitOfWork } from '../src/mongoose-unit-of-work.js';

describe('MongooseUnitOfWork', () => {
  let env: MongooseTestEnv;
  let uow: MongooseUnitOfWork;

  beforeAll(async () => {
    env = await buildMongooseTestEnv();
    uow = new MongooseUnitOfWork(env.connection, mongooseSessionAls);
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

  it('propagates errors thrown inside the callback', async () => {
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
