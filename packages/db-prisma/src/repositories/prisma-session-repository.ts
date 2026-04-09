import { AsyncLocalStorage } from 'node:async_hooks';
import { ulid } from 'ulid';
import {
  SessionNotFoundError,
  type Id,
  type Session,
  type SessionRepository,
} from '@repo/core';
import type { Prisma, PrismaClient } from '@prisma/client';

import { toDomainSession } from '../mappers/session-mapper.js';

export class PrismaSessionRepository implements SessionRepository {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  private get db(): PrismaClient | Prisma.TransactionClient {
    return this.als.getStore() ?? this.client;
  }

  async findById(id: Id): Promise<Session | null> {
    const row = await this.db.session.findUnique({ where: { id } });
    return row ? toDomainSession(row) : null;
  }

  async create(
    data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<Session> {
    const row = await this.db.session.create({
      data: {
        id: ulid(),
        userId: data.userId,
        currentOrganizationId: data.currentOrganizationId,
        hashedRefreshToken: data.hashedRefreshToken,
        userAgent: data.userAgent,
        ip: data.ip,
        expiresAt: data.expiresAt,
      },
    });
    return toDomainSession(row);
  }

  async update(
    id: Id,
    patch: Partial<Omit<Session, 'id' | 'createdAt'>>,
  ): Promise<Session> {
    try {
      const row = await this.db.session.update({
        where: { id },
        data: {
          ...(patch.userId !== undefined && { userId: patch.userId }),
          ...(patch.currentOrganizationId !== undefined && {
            currentOrganizationId: patch.currentOrganizationId,
          }),
          ...(patch.hashedRefreshToken !== undefined && {
            hashedRefreshToken: patch.hashedRefreshToken,
          }),
          ...(patch.userAgent !== undefined && { userAgent: patch.userAgent }),
          ...(patch.ip !== undefined && { ip: patch.ip }),
          ...(patch.expiresAt !== undefined && { expiresAt: patch.expiresAt }),
          ...(patch.lastUsedAt !== undefined && { lastUsedAt: patch.lastUsedAt }),
        },
      });
      return toDomainSession(row);
    } catch {
      throw new SessionNotFoundError();
    }
  }

  async touch(id: Id): Promise<void> {
    try {
      await this.db.session.update({
        where: { id },
        data: { lastUsedAt: new Date() },
      });
    } catch {
      throw new SessionNotFoundError();
    }
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.db.session.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.db.session.deleteMany({ where: { userId } });
  }

  async listByUser(userId: Id): Promise<Session[]> {
    const rows = await this.db.session.findMany({ where: { userId } });
    return rows.map(toDomainSession);
  }
}
