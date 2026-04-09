import type { ApiKey, ApiKeyRepository, Id } from '@repo/core';

export class InMemoryApiKeyRepository implements ApiKeyRepository {
  readonly apiKeys = new Map<Id, ApiKey>();
  private seq = 0;

  async findById(id: Id): Promise<ApiKey | null> {
    return this.apiKeys.get(id) ?? null;
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    for (const key of this.apiKeys.values()) {
      if (key.prefix === prefix) return key;
    }
    return null;
  }

  async listByOrganization(organizationId: Id): Promise<ApiKey[]> {
    return Array.from(this.apiKeys.values()).filter(
      (k) => k.organizationId === organizationId,
    );
  }

  async create(
    data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>,
  ): Promise<ApiKey> {
    this.seq += 1;
    const id = `key_${this.seq}`;
    const apiKey: ApiKey = {
      ...data,
      id,
      createdAt: new Date(),
      lastUsedAt: null,
      revokedAt: null,
    };
    this.apiKeys.set(id, apiKey);
    return apiKey;
  }

  async touch(id: Id): Promise<void> {
    const existing = this.apiKeys.get(id);
    if (!existing) return;
    this.apiKeys.set(id, { ...existing, lastUsedAt: new Date() });
  }

  async revoke(id: Id): Promise<void> {
    const existing = this.apiKeys.get(id);
    if (!existing) return;
    this.apiKeys.set(id, { ...existing, revokedAt: new Date() });
  }

  async deleteByCreatedByUserId(userId: Id): Promise<void> {
    for (const [id, key] of this.apiKeys.entries()) {
      if (key.createdByUserId === userId) {
        this.apiKeys.delete(id);
      }
    }
  }
}
