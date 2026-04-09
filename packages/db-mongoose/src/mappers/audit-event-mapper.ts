import type { AuditAction, AuditEvent } from '@repo/core';
import type { AuditEventDoc } from '../schemas/audit-event.schema.js';

export function toDomainAuditEvent(doc: AuditEventDoc): AuditEvent {
  return {
    id: doc._id,
    action: doc.action as AuditAction,
    actorType: doc.actorType as 'user' | 'api_key' | 'system',
    actorId: doc.actorId,
    organizationId: doc.organizationId,
    targetType: doc.targetType,
    targetId: doc.targetId,
    metadata: JSON.parse(doc.metadata) as Record<string, unknown>,
    ip: doc.ip,
    createdAt: doc.createdAt,
  };
}
