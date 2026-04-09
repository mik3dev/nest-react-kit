import type { AuditEvent, AuditEventRepository, Id } from '@repo/core';

export class InMemoryAuditEventRepository implements AuditEventRepository {
  readonly events: AuditEvent[] = [];
  private seq = 0;

  async create(data: Omit<AuditEvent, 'id' | 'createdAt'>): Promise<AuditEvent> {
    this.seq += 1;
    const event: AuditEvent = {
      ...data,
      id: `audit_${this.seq}`,
      createdAt: new Date(),
    };
    this.events.push(event);
    return event;
  }

  async listByOrganization(
    orgId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]> {
    const filtered = this.events
      .filter((e) => e.organizationId === orgId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const offset = opts?.offset ?? 0;
    const limit = opts?.limit ?? 50;
    return filtered.slice(offset, offset + limit);
  }

  async listByActor(
    actorId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]> {
    const filtered = this.events
      .filter((e) => e.actorId === actorId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const offset = opts?.offset ?? 0;
    const limit = opts?.limit ?? 50;
    return filtered.slice(offset, offset + limit);
  }
}
