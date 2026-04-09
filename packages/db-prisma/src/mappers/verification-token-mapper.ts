import type {
  VerificationPurpose,
  VerificationToken,
} from '@repo/core';
import type { VerificationToken as PrismaVerificationToken } from '@prisma/client';

export function toDomainVerificationToken(
  row: PrismaVerificationToken,
): VerificationToken {
  return {
    id: row.id,
    purpose: row.purpose as VerificationPurpose,
    hashedToken: row.hashedToken,
    userId: row.userId,
    email: row.email,
    organizationId: row.organizationId,
    metadata: parseMetadata(row.metadata),
    expiresAt: row.expiresAt,
    consumedAt: row.consumedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export function serializeMetadata(metadata: Record<string, unknown>): string {
  return JSON.stringify(metadata ?? {});
}

function parseMetadata(raw: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}
