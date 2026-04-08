import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  SessionNotFoundError,
  type Id,
  type Session,
  type SessionRepository,
} from '@repo/core';

import { sessionModel, type SessionDoc } from '../schemas/session.schema.js';
import { toDomainSession } from '../mappers/session-mapper.js';

export class MongooseSessionRepository implements SessionRepository {
  private readonly model: Model<SessionDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<SessionDoc>(
      'Session',
      sessionModel().schema,
      'sessions',
    );
  }

  async findById(id: Id): Promise<Session | null> {
    const doc = await this.model.findById(id).lean<SessionDoc | null>();
    return doc ? toDomainSession(doc) : null;
  }

  async create(
    data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<Session> {
    const now = new Date();
    const created = await this.model.create({
      _id: ulid(),
      userId: data.userId,
      currentOrganizationId: data.currentOrganizationId,
      hashedRefreshToken: data.hashedRefreshToken,
      userAgent: data.userAgent,
      ip: data.ip,
      expiresAt: data.expiresAt,
      createdAt: now,
      lastUsedAt: now,
    });
    return toDomainSession(created.toObject());
  }

  async update(
    id: Id,
    patch: Partial<Omit<Session, 'id' | 'createdAt'>>,
  ): Promise<Session> {
    const $set: Record<string, unknown> = {};
    if (patch.userId !== undefined) $set.userId = patch.userId;
    if (patch.currentOrganizationId !== undefined) {
      $set.currentOrganizationId = patch.currentOrganizationId;
    }
    if (patch.hashedRefreshToken !== undefined) {
      $set.hashedRefreshToken = patch.hashedRefreshToken;
    }
    if (patch.userAgent !== undefined) $set.userAgent = patch.userAgent;
    if (patch.ip !== undefined) $set.ip = patch.ip;
    if (patch.expiresAt !== undefined) $set.expiresAt = patch.expiresAt;
    if (patch.lastUsedAt !== undefined) $set.lastUsedAt = patch.lastUsedAt;

    const doc = await this.model
      .findByIdAndUpdate(id, { $set }, { new: true })
      .lean<SessionDoc | null>();

    if (!doc) throw new SessionNotFoundError();
    return toDomainSession(doc);
  }

  async touch(id: Id): Promise<void> {
    const doc = await this.model
      .findByIdAndUpdate(id, { $set: { lastUsedAt: new Date() } }, { new: true })
      .lean<SessionDoc | null>();
    if (!doc) throw new SessionNotFoundError();
  }

  async delete(id: Id): Promise<void> {
    await this.model.deleteOne({ _id: id });
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    await this.model.deleteMany({ userId });
  }

  async listByUser(userId: Id): Promise<Session[]> {
    const docs = await this.model.find({ userId }).lean<SessionDoc[]>();
    return docs.map(toDomainSession);
  }
}
