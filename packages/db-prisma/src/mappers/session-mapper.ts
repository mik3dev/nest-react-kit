import type { Session } from '@repo/core';
import type { Session as PrismaSession } from '@prisma/client';

export function toDomainSession(row: PrismaSession): Session {
  return {
    id: row.id,
    userId: row.userId,
    currentOrganizationId: row.currentOrganizationId,
    hashedRefreshToken: row.hashedRefreshToken,
    userAgent: row.userAgent,
    ip: row.ip,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}
