import type { User } from '@repo/core';
import type { User as PrismaUser } from '@prisma/client';

export function toDomainUser(row: PrismaUser): User {
  return {
    id: row.id,
    email: row.email,
    hashedPassword: row.hashedPassword,
    name: row.name,
    emailVerifiedAt: row.emailVerifiedAt,
    failedLoginAttempts: row.failedLoginAttempts,
    lockedUntil: row.lockedUntil,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
