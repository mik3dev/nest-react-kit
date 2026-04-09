import { ulid } from 'ulid';
import {
  UserNotFoundError,
  type Id,
  type User,
  type UserRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import { toDomainUser } from '../mappers/user-mapper.js';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<User | null> {
    const row = await this.client.user.findUnique({ where: { id } });
    return row ? toDomainUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.client.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    return row ? toDomainUser(row) : null;
  }

  async create(
    data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<User> {
    const row = await this.client.user.create({
      data: {
        id: ulid(),
        email: data.email.toLowerCase(),
        hashedPassword: data.hashedPassword,
        name: data.name,
        emailVerifiedAt: data.emailVerifiedAt,
        failedLoginAttempts: data.failedLoginAttempts,
        lockedUntil: data.lockedUntil,
      },
    });
    return toDomainUser(row);
  }

  async update(
    id: Id,
    patch: Partial<Omit<User, 'id' | 'createdAt'>>,
  ): Promise<User> {
    try {
      const row = await this.client.user.update({
        where: { id },
        data: {
          ...(patch.email !== undefined && { email: patch.email.toLowerCase() }),
          ...(patch.hashedPassword !== undefined && {
            hashedPassword: patch.hashedPassword,
          }),
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.emailVerifiedAt !== undefined && {
            emailVerifiedAt: patch.emailVerifiedAt,
          }),
          ...(patch.failedLoginAttempts !== undefined && {
            failedLoginAttempts: patch.failedLoginAttempts,
          }),
          ...(patch.lockedUntil !== undefined && {
            lockedUntil: patch.lockedUntil,
          }),
        },
      });
      return toDomainUser(row);
    } catch {
      throw new UserNotFoundError();
    }
  }

  async incrementFailedAttempts(id: Id): Promise<number> {
    try {
      const row = await this.client.user.update({
        where: { id },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      return row.failedLoginAttempts;
    } catch {
      throw new UserNotFoundError();
    }
  }

  async resetFailedAttempts(id: Id): Promise<void> {
    try {
      await this.client.user.update({
        where: { id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    } catch {
      throw new UserNotFoundError();
    }
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.client.user.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }
}
