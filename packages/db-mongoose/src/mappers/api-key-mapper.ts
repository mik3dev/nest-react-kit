import type { ApiKey } from '@repo/core';
import type { ApiKeyDoc } from '../schemas/api-key.schema.js';

export function toDomainApiKey(doc: ApiKeyDoc): ApiKey {
  return {
    id: doc._id,
    organizationId: doc.organizationId,
    createdByUserId: doc.createdByUserId,
    name: doc.name,
    prefix: doc.prefix,
    hashedSecret: doc.hashedSecret,
    scopes: [...doc.scopes],
    ipAllowlist: [...doc.ipAllowlist],
    expiresAt: doc.expiresAt,
    lastUsedAt: doc.lastUsedAt,
    revokedAt: doc.revokedAt,
    createdAt: doc.createdAt,
  };
}
