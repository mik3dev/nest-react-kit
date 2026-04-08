import type { Session } from '@repo/core';
import type { SessionDoc } from '../schemas/session.schema.js';

export function toDomainSession(doc: SessionDoc): Session {
  return {
    id: doc._id,
    userId: doc.userId,
    currentOrganizationId: doc.currentOrganizationId,
    hashedRefreshToken: doc.hashedRefreshToken,
    userAgent: doc.userAgent,
    ip: doc.ip,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    lastUsedAt: doc.lastUsedAt,
  };
}
