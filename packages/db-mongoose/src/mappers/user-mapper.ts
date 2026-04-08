import type { User } from '@repo/core';
import type { UserDoc } from '../schemas/user.schema.js';

export function toDomainUser(doc: UserDoc): User {
  return {
    id: doc._id,
    email: doc.email,
    hashedPassword: doc.hashedPassword,
    name: doc.name,
    emailVerifiedAt: doc.emailVerifiedAt,
    failedLoginAttempts: doc.failedLoginAttempts,
    lockedUntil: doc.lockedUntil,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
