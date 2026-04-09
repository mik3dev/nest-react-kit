import type { PrismaClient } from '@prisma/client';

/**
 * Truncates every table managed by the schema. Must be called between
 * tests to keep them isolated. Order matters because of FK constraints.
 */
export async function resetDatabase(client: PrismaClient): Promise<void> {
  await client.auditEvent.deleteMany();
  await client.verificationToken.deleteMany();
  await client.apiKey.deleteMany();
  await client.session.deleteMany();
  await client.membership.deleteMany();
  await client.organization.deleteMany();
  await client.user.deleteMany();
}
