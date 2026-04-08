import type { Connection } from 'mongoose';

/**
 * Drops every collection managed by the schemas. Must be called between
 * tests to keep them isolated.
 */
export async function resetDatabase(connection: Connection): Promise<void> {
  const collections = await connection.db?.listCollections().toArray();
  if (!collections) return;
  for (const { name } of collections) {
    await connection.db?.collection(name).deleteMany({});
  }
}
