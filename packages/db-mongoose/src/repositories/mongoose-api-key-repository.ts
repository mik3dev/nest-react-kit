import type { Connection, Model } from 'mongoose';
import { ulid } from 'ulid';

import {
  type ApiKey,
  type ApiKeyRepository,
  type Id,
} from '@repo/core';

import { apiKeyModel, type ApiKeyDoc } from '../schemas/api-key.schema.js';
import { toDomainApiKey } from '../mappers/api-key-mapper.js';

export class MongooseApiKeyRepository implements ApiKeyRepository {
  private readonly model: Model<ApiKeyDoc>;

  constructor(connection: Connection) {
    this.model = connection.model<ApiKeyDoc>(
      'ApiKey',
      apiKeyModel().schema,
      'apiKeys',
    );
  }

  async findById(id: Id): Promise<ApiKey | null> {
    const doc = await this.model.findById(id).lean<ApiKeyDoc | null>();
    return doc ? toDomainApiKey(doc) : null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    const doc = await this.model.findOne({ prefix }).lean<ApiKeyDoc | null>();
    return doc ? toDomainApiKey(doc) : null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    const docs = await this.model
      .find({ organizationId })
      .lean<ApiKeyDoc[]>();
    return docs.map(toDomainApiKey);
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    const created = await this.model.create({
      _id: ulid(),
      organizationId: data.organizationId,
      createdByUserId: data.createdByUserId,
      name: data.name,
      prefix: data.prefix,
      hashedSecret: data.hashedSecret,
      scopes: [...data.scopes],
      ipAllowlist: [...data.ipAllowlist],
      expiresAt: data.expiresAt,
      createdAt: new Date(),
    });
    return toDomainApiKey(created.toObject());
  }

  async touch(id: Id): Promise<void> {
    await this.model.findByIdAndUpdate(id, { $set: { lastUsedAt: new Date() } });
  }

  async revoke(id: Id): Promise<void> {
    await this.model.findByIdAndUpdate(id, { $set: { revokedAt: new Date() } });
  }

  async deleteByCreatedByUserId(userId: Id): Promise<void> {
    await this.model.deleteMany({ createdByUserId: userId });
  }
}
