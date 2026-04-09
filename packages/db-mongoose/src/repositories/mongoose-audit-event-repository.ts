import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection, Model, Query } from 'mongoose';
import { ulid } from 'ulid';

import type { AuditEvent, AuditEventRepository, Id } from '@repo/core';

import { auditEventModel, type AuditEventDoc } from '../schemas/audit-event.schema.js';
import { toDomainAuditEvent } from '../mappers/audit-event-mapper.js';

export class MongooseAuditEventRepository implements AuditEventRepository {
  private readonly model: Model<AuditEventDoc>;

  constructor(
    connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {
    this.model = connection.model<AuditEventDoc>(
      'AuditEvent',
      auditEventModel().schema,
      'audit_events',
    );
  }

  private sessioned<T extends Query<unknown, unknown>>(q: T): T {
    const session = this.als.getStore();
    return session ? (q.session(session) as T) : q;
  }

  async create(
    data: Omit<AuditEvent, 'id' | 'createdAt'>,
  ): Promise<AuditEvent> {
    const session = this.als.getStore();
    const [created] = await this.model.create(
      [
        {
          _id: ulid(),
          action: data.action,
          actorType: data.actorType,
          actorId: data.actorId,
          organizationId: data.organizationId ?? null,
          targetType: data.targetType ?? null,
          targetId: data.targetId ?? null,
          metadata: JSON.stringify(data.metadata),
          ip: data.ip ?? null,
          createdAt: new Date(),
        },
      ],
      session ? { session } : {},
    );
    if (!created) throw new Error('AuditEvent creation returned no document');
    return toDomainAuditEvent(created.toObject());
  }

  async listByOrganization(
    orgId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]> {
    const limit = Math.min(opts?.limit ?? 50, 100);
    const offset = opts?.offset ?? 0;
    const docs = await this.sessioned(
      this.model
        .find({ organizationId: orgId })
        .sort({ createdAt: -1 })
        .skip(offset)
        .limit(limit),
    ).lean<AuditEventDoc[]>();
    return docs.map(toDomainAuditEvent);
  }

  async listByActor(
    actorId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]> {
    const limit = Math.min(opts?.limit ?? 50, 100);
    const offset = opts?.offset ?? 0;
    const docs = await this.sessioned(
      this.model
        .find({ actorId })
        .sort({ createdAt: -1 })
        .skip(offset)
        .limit(limit),
    ).lean<AuditEventDoc[]>();
    return docs.map(toDomainAuditEvent);
  }
}
