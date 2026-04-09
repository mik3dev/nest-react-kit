import type { Id } from '../ids.js';
import type { AuditEvent } from '../entities/audit-event.js';

export interface AuditEventRepository {
  create(data: Omit<AuditEvent, 'id' | 'createdAt'>): Promise<AuditEvent>;
  listByOrganization(
    orgId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]>;
  listByActor(
    actorId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]>;
}
