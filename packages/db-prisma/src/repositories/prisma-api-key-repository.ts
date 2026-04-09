import { AsyncLocalStorage } from 'node:async_hooks';
import { ulid } from 'ulid';
import {
  type ApiKey,
  type ApiKeyRepository,
  type Id,
} from '@repo/core';
import type { Prisma, PrismaClient } from '@prisma/client';

import {
  serializeStringArray,
  toDomainApiKey,
} from '../mappers/api-key-mapper.js';

export class PrismaApiKeyRepository implements ApiKeyRepository {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  private get db(): PrismaClient | Prisma.TransactionClient {
    return this.als.getStore() ?? this.client;
  }

  async findById(id: Id): Promise<ApiKey | null> {
    const row = await this.db.apiKey.findUnique({ where: { id } });
    return row ? toDomainApiKey(row) : null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    const row = await this.db.apiKey.findUnique({ where: { prefix } });
    return row ? toDomainApiKey(row) : null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    const rows = await this.db.apiKey.findMany({
      where: { organizationId },
    });
    return rows.map(toDomainApiKey);
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    const row = await this.db.apiKey.create({
      data: {
        id: ulid(),
        organizationId: data.organizationId,
        createdByUserId: data.createdByUserId,
        name: data.name,
        prefix: data.prefix,
        hashedSecret: data.hashedSecret,
        scopes: serializeStringArray(data.scopes),
        ipAllowlist: serializeStringArray(data.ipAllowlist),
        expiresAt: data.expiresAt,
      },
    });
    return toDomainApiKey(row);
  }

  async touch(id: Id): Promise<void> {
    try {
      await this.db.apiKey.update({
        where: { id },
        data: { lastUsedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }

  async revoke(id: Id): Promise<void> {
    try {
      await this.db.apiKey.update({
        where: { id },
        data: { revokedAt: new Date() },
      });
    } catch {
      // idempotent on missing
    }
  }

  async deleteByCreatedByUserId(userId: Id): Promise<void> {
    await this.db.apiKey.deleteMany({ where: { createdByUserId: userId } });
  }
}
