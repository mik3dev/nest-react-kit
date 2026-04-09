import { AsyncLocalStorage } from 'node:async_hooks';
import { ulid } from 'ulid';
import type { AuditEvent, AuditEventRepository, Id } from '@repo/core';
import type { Prisma, PrismaClient } from '@prisma/client';

import { toDomainAuditEvent } from '../mappers/audit-event-mapper.js';

export class PrismaAuditEventRepository implements AuditEventRepository {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  private get db(): PrismaClient | Prisma.TransactionClient {
    return this.als.getStore() ?? this.client;
  }

  async create(
    data: Omit<AuditEvent, 'id' | 'createdAt'>,
  ): Promise<AuditEvent> {
    const row = await this.db.auditEvent.create({
      data: {
        id: ulid(),
        action: data.action,
        actorType: data.actorType,
        actorId: data.actorId,
        organizationId: data.organizationId ?? null,
        targetType: data.targetType ?? null,
        targetId: data.targetId ?? null,
        metadata: JSON.stringify(data.metadata),
        ip: data.ip ?? null,
      },
    });
    return toDomainAuditEvent(row);
  }

  async listByOrganization(
    orgId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]> {
    const limit = Math.min(opts?.limit ?? 50, 100);
    const offset = opts?.offset ?? 0;
    const rows = await this.db.auditEvent.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
    return rows.map(toDomainAuditEvent);
  }

  async listByActor(
    actorId: Id,
    opts?: { limit?: number; offset?: number },
  ): Promise<AuditEvent[]> {
    const limit = Math.min(opts?.limit ?? 50, 100);
    const offset = opts?.offset ?? 0;
    const rows = await this.db.auditEvent.findMany({
      where: { actorId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
    return rows.map(toDomainAuditEvent);
  }
}
