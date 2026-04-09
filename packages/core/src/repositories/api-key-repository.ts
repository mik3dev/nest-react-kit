import type { Id } from '../ids.js';
import type { ApiKey } from '../entities/api-key.js';

export interface ApiKeyRepository {
  findById(id: Id): Promise<ApiKey | null>;
  findByPrefix(prefix: string): Promise<ApiKey | null>;
  listByOrganization(orgId: Id): Promise<ApiKey[]>;
  create(data: Omit<ApiKey, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>): Promise<ApiKey>;
  touch(id: Id): Promise<void>;
  revoke(id: Id): Promise<void>;
  deleteByCreatedByUserId(userId: Id): Promise<void>;
}
