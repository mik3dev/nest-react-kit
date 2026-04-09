import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection, Model, Query } from 'mongoose';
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

  constructor(
    connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {
    this.model = connection.model<ApiKeyDoc>(
      'ApiKey',
      apiKeyModel().schema,
      'apiKeys',
    );
  }

  private sessioned<T extends Query<unknown, unknown>>(q: T): T {
    const session = this.als.getStore();
    return session ? (q.session(session) as T) : q;
  }

  async findById(id: Id): Promise<ApiKey | null> {
    const doc = await this.sessioned(
      this.model.findById(id),
    ).lean<ApiKeyDoc | null>();
    return doc ? toDomainApiKey(doc) : null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    const doc = await this.sessioned(
      this.model.findOne({ prefix }),
    ).lean<ApiKeyDoc | null>();
    return doc ? toDomainApiKey(doc) : null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    const docs = await this.sessioned(
      this.model.find({ organizationId }),
    ).lean<ApiKeyDoc[]>();
    return docs.map(toDomainApiKey);
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    const session = this.als.getStore();
    const [created] = await this.model.create(
      [
        {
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
        },
      ],
      session ? { session } : {},
    );
    if (!created) throw new Error('ApiKey creation returned no document');
    return toDomainApiKey(created.toObject());
  }

  async touch(id: Id): Promise<void> {
    await this.sessioned(
      this.model.findByIdAndUpdate(id, { $set: { lastUsedAt: new Date() } }),
    ).lean();
  }

  async revoke(id: Id): Promise<void> {
    await this.sessioned(
      this.model.findByIdAndUpdate(id, { $set: { revokedAt: new Date() } }),
    ).lean();
  }

  async deleteByCreatedByUserId(userId: Id): Promise<void> {
    const session = this.als.getStore();
    if (session) {
      await this.model.deleteMany({ createdByUserId: userId }, { session });
    } else {
      await this.model.deleteMany({ createdByUserId: userId });
    }
  }
}
