import type { Membership, Role } from '@repo/core';
import type { Membership as PrismaMembership } from '@prisma/client';

export function toDomainMembership(row: PrismaMembership): Membership {
  return {
    id: row.id,
    userId: row.userId,
    organizationId: row.organizationId,
    role: row.role as Role,
    createdAt: row.createdAt,
  };
}
