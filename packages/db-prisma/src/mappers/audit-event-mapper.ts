import type { AuditAction, AuditEvent } from '@repo/core';
import type { AuditEvent as PrismaAuditEvent } from '@prisma/client';

export function toDomainAuditEvent(row: PrismaAuditEvent): AuditEvent {
  return {
    id: row.id,
    action: row.action as AuditAction,
    actorType: row.actorType as 'user' | 'api_key' | 'system',
    actorId: row.actorId,
    organizationId: row.organizationId,
    targetType: row.targetType,
    targetId: row.targetId,
    metadata: JSON.parse(row.metadata) as Record<string, unknown>,
    ip: row.ip,
    createdAt: row.createdAt,
  };
}
