import { ulid } from 'ulid';
import {
  type Id,
  type Timestamp,
  type VerificationPurpose,
  type VerificationToken,
  type VerificationTokenRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import {
  serializeMetadata,
  toDomainVerificationToken,
} from '../mappers/verification-token-mapper.js';

export class PrismaVerificationTokenRepository
  implements VerificationTokenRepository
{
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<VerificationToken | null> {
    const row = await this.client.verificationToken.findUnique({ where: { id } });
    return row ? toDomainVerificationToken(row) : null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    const row = await this.client.verificationToken.findUnique({
      where: { hashedToken: hash },
    });
    return row ? toDomainVerificationToken(row) : null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt' | 'revokedAt'>,
  ): Promise<VerificationToken> {
    const row = await this.client.verificationToken.create({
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
      await this.client.verificationToken.update({
        where: { id },
        data: { consumedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }

  async deleteExpired(): Promise<number> {
    const result = await this.client.verificationToken.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    return result.count;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    await this.client.verificationToken.deleteMany({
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
    const rows = await this.client.verificationToken.findMany({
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
      await this.client.verificationToken.update({
        where: { id },
        data: { revokedAt },
      });
    } catch {
      // idempotent on missing
    }
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.client.verificationToken.deleteMany({ where: { userId } });
  }
}
