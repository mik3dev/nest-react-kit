import type { VerificationPurpose, VerificationToken } from '@repo/core';
import type { VerificationTokenDoc } from '../schemas/verification-token.schema.js';

export function toDomainVerificationToken(
  doc: VerificationTokenDoc,
): VerificationToken {
  return {
    id: doc._id,
    purpose: doc.purpose as VerificationPurpose,
    hashedToken: doc.hashedToken,
    userId: doc.userId,
    email: doc.email,
    organizationId: doc.organizationId,
    metadata: { ...(doc.metadata ?? {}) },
    expiresAt: doc.expiresAt,
    consumedAt: doc.consumedAt,
    revokedAt: doc.revokedAt ?? null,
    createdAt: doc.createdAt,
  };
}
