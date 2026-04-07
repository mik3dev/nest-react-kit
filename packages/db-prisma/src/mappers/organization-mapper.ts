import type { Organization } from '@repo/core';
import type { Organization as PrismaOrganization } from '@prisma/client';

export function toDomainOrganization(row: PrismaOrganization): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    isPersonal: row.isPersonal,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
