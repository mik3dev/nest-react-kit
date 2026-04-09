import { AsyncLocalStorage } from 'node:async_hooks';
import { ulid } from 'ulid';
import {
  type Id,
  type Timestamp,
  type VerificationPurpose,
  type VerificationToken,
  type VerificationTokenRepository,
} from '@repo/core';
import type { Prisma, PrismaClient } from '@prisma/client';

import {
  serializeMetadata,
  toDomainVerificationToken,
} from '../mappers/verification-token-mapper.js';

export class PrismaVerificationTokenRepository
  implements VerificationTokenRepository
{
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  private get db(): PrismaClient | Prisma.TransactionClient {
    return this.als.getStore() ?? this.client;
  }

  async findById(id: Id): Promise<VerificationToken | null> {
    const row = await this.db.verificationToken.findUnique({ where: { id } });
    return row ? toDomainVerificationToken(row) : null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    const row = await this.db.verificationToken.findUnique({
      where: { hashedToken: hash },
    });
    return row ? toDomainVerificationToken(row) : null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt' | 'revokedAt'>,
  ): Promise<VerificationToken> {
    const row = await this.db.verificationToken.create({
      data: {
        id: ulid(),
        purpose: data.purpose,
        hashedToken: data.hashedToken,
        userId: data.userId,
        email: data.email,
        organizationId: data.organizationId,
        metadata: serializeMetadata(data.metadata),
        expiresAt: data.expiresAt,
      },
    });
    return toDomainVerificationToken(row);
  }

  async consume(id: Id): Promise<void> {
    try {
      await this.db.verificationToken.update({
        where: { id },
        data: { consumedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }

  async deleteExpired(): Promise<number> {
    const result = await this.db.verificationToken.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    return result.count;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    await this.db.verificationToken.deleteMany({
      where: {
        userId,
        purpose,
        consumedAt: null,
      },
    });
  }

  async listPendingByOrganizationAndPurpose(
    organizationId: Id,
    purpose: VerificationPurpose,
    now: Timestamp,
  ): Promise<VerificationToken[]> {
    const rows = await this.db.verificationToken.findMany({
      where: {
        organizationId,
        purpose,
        consumedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toDomainVerificationToken);
  }

  async revoke(id: Id, revokedAt: Timestamp): Promise<void> {
    try {
      await this.db.verificationToken.update({
        where: { id },
        data: { revokedAt },
      });
    } catch {
      // idempotent on missing
    }
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.db.verificationToken.deleteMany({ where: { userId } });
  }
}
