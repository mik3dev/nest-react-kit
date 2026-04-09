import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection, Model, Query } from 'mongoose';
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

  constructor(
    connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {
    this.model = connection.model<VerificationTokenDoc>(
      'VerificationToken',
      verificationTokenModel().schema,
      'verificationTokens',
    );
  }

  private sessioned<T extends Query<unknown, unknown>>(q: T): T {
    const session = this.als.getStore();
    return session ? (q.session(session) as T) : q;
  }

  async findById(id: Id): Promise<VerificationToken | null> {
    const doc = await this.sessioned(
      this.model.findById(id),
    ).lean<VerificationTokenDoc | null>();
    return doc ? toDomainVerificationToken(doc) : null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    const doc = await this.sessioned(
      this.model.findOne({ hashedToken: hash }),
    ).lean<VerificationTokenDoc | null>();
    return doc ? toDomainVerificationToken(doc) : null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt' | 'revokedAt'>,
  ): Promise<VerificationToken> {
    const session = this.als.getStore();
    const [created] = await this.model.create(
      [
        {
          _id: ulid(),
          purpose: data.purpose,
          hashedToken: data.hashedToken,
          userId: data.userId,
          email: data.email,
          organizationId: data.organizationId,
          metadata: { ...data.metadata },
          expiresAt: data.expiresAt,
          createdAt: new Date(),
        },
      ],
      session ? { session } : {},
    );
    if (!created) throw new Error('VerificationToken creation returned no document');
    return toDomainVerificationToken(created.toObject());
  }

  async consume(id: Id): Promise<void> {
    await this.sessioned(
      this.model.findByIdAndUpdate(id, {
        $set: { consumedAt: new Date() },
      }),
    ).lean();
  }

  async deleteExpired(): Promise<number> {
    const session = this.als.getStore();
    const result = session
      ? await this.model.deleteMany({ expiresAt: { $lte: new Date() } }, { session })
      : await this.model.deleteMany({ expiresAt: { $lte: new Date() } });
    return result.deletedCount ?? 0;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    const session = this.als.getStore();
    if (session) {
      await this.model.deleteMany({ userId, purpose, consumedAt: null }, { session });
    } else {
      await this.model.deleteMany({ userId, purpose, consumedAt: null });
    }
  }

  async listPendingByOrganizationAndPurpose(
    organizationId: Id,
    purpose: VerificationPurpose,
    now: Timestamp,
  ): Promise<VerificationToken[]> {
    const docs = await this.sessioned(
      this.model
        .find({
          organizationId,
          purpose,
          consumedAt: null,
          $or: [{ revokedAt: null }, { revokedAt: { $exists: false } }],
          expiresAt: { $gt: now },
        })
        .sort({ createdAt: -1 }),
    ).lean<VerificationTokenDoc[]>();
    return docs.map(toDomainVerificationToken);
  }

  async revoke(id: Id, revokedAt: Timestamp): Promise<void> {
    await this.sessioned(
      this.model.findByIdAndUpdate(id, {
        $set: { revokedAt },
      }),
    ).lean();
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    const session = this.als.getStore();
    if (session) {
      await this.model.deleteMany({ userId }, { session });
    } else {
      await this.model.deleteMany({ userId });
    }
  }
}
