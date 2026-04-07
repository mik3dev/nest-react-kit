import type { ApiKey } from '@repo/core';
import type { ApiKey as PrismaApiKey } from '@prisma/client';

export function toDomainApiKey(row: PrismaApiKey): ApiKey {
  return {
    id: row.id,
    organizationId: row.organizationId,
    createdByUserId: row.createdByUserId,
    name: row.name,
    prefix: row.prefix,
    hashedSecret: row.hashedSecret,
    scopes: parseStringArray(row.scopes),
    ipAllowlist: parseStringArray(row.ipAllowlist),
    expiresAt: row.expiresAt,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export function serializeStringArray(values: readonly string[]): string {
  return JSON.stringify([...values]);
}

function parseStringArray(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string');
    }
    return [];
  } catch {
    return [];
  }
}
