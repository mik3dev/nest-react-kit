import mongoose, { type Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

import { mongooseSessionAls } from '../../src/als.js';
import { resetDatabase } from './reset-database.js';

export interface MongooseTestEnv {
  connection: Connection;
  reset: () => Promise<void>;
  teardown: () => Promise<void>;
}

/**
 * Boots a single-node Mongo replica set in-memory and opens a Mongoose
 * connection to it. The replica set is required because use cases that
 * rely on transactions need one (Mongo does not support multi-document
 * transactions on standalone servers).
 *
 * Call once per test file (typically in beforeAll). Use `reset` in
 * beforeEach and `teardown` in afterAll.
 */
export async function buildMongooseTestEnv(): Promise<MongooseTestEnv> {
  const server = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = server.getUri();

  const connection = mongoose.createConnection(uri, {
    directConnection: true,
  });
  await connection.asPromise();

  return {
    connection,
    reset: () => resetDatabase(connection),
    teardown: async () => {
      await connection.close();
      await server.stop();
    },
  };
}

export { mongooseSessionAls };
