import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  type Id,
  type Timestamp,
  type VerificationPurpose,
  type VerificationToken,
  type VerificationTokenRepository,
} from '@repo/core';

import {
  verificationTokenModel,
  type VerificationTokenDoc,
} from '../schemas/verification-token.schema.js';
import { toDomainVerificationToken } from '../mappers/verification-token-mapper.js';

export class MongooseVerificationTokenRepository
  implements VerificationTokenRepository
{
  private readonly model: Model<VerificationTokenDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<VerificationTokenDoc>(
      'VerificationToken',
      verificationTokenModel().schema,
      'verificationTokens',
    );
  }

  async findById(id: Id): Promise<VerificationToken | null> {
    const doc = await this.model
      .findById(id)
      .lean<VerificationTokenDoc | null>();
    return doc ? toDomainVerificationToken(doc) : null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    const doc = await this.model
      .findOne({ hashedToken: hash })
      .lean<VerificationTokenDoc | null>();
    return doc ? toDomainVerificationToken(doc) : null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt' | 'revokedAt'>,
  ): Promise<VerificationToken> {
    const created = await this.model.create({
      _id: ulid(),
      purpose: data.purpose,
      hashedToken: data.hashedToken,
      userId: data.userId,
      email: data.email,
      organizationId: data.organizationId,
      metadata: { ...data.metadata },
      expiresAt: data.expiresAt,
      createdAt: new Date(),
    });
    return toDomainVerificationToken(created.toObject());
  }

  async consume(id: Id): Promise<void> {
    await this.model.findByIdAndUpdate(id, {
      $set: { consumedAt: new Date() },
    });
  }

  async deleteExpired(): Promise<number> {
    const result = await this.model.deleteMany({
      expiresAt: { $lte: new Date() },
    });
    return result.deletedCount ?? 0;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    await this.model.deleteMany({
      userId,
      purpose,
      consumedAt: null,
    });
  }

  async listPendingByOrganizationAndPurpose(
    organizationId: Id,
    purpose: VerificationPurpose,
    now: Timestamp,
  ): Promise<VerificationToken[]> {
    const docs = await this.model
      .find({
        organizationId,
        purpose,
        consumedAt: null,
        $or: [{ revokedAt: null }, { revokedAt: { $exists: false } }],
        expiresAt: { $gt: now },
      })
      .sort({ createdAt: -1 })
      .lean<VerificationTokenDoc[]>();
    return docs.map(toDomainVerificationToken);
  }

  async revoke(id: Id, revokedAt: Timestamp): Promise<void> {
    await this.model.findByIdAndUpdate(id, {
      $set: { revokedAt },
    });
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.model.deleteMany({ userId });
  }
}
