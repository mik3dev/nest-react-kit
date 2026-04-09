import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection, Model, Query } from 'mongoose';
import { ulid } from 'ulid';

import {
  UserNotFoundError,
  type Id,
  type User,
  type UserRepository,
} from '@repo/core';

import { userModel, type UserDoc } from '../schemas/user.schema.js';
import { toDomainUser } from '../mappers/user-mapper.js';

export class MongooseUserRepository implements UserRepository {
  private readonly model: Model<UserDoc>;

  constructor(
    connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {
    this.model = connection.model<UserDoc>(
      'User',
      userModel().schema,
      'users',
    );
  }

  private sessioned<T extends Query<unknown, unknown>>(q: T): T {
    const session = this.als.getStore();
    return session ? (q.session(session) as T) : q;
  }

  async findById(id: Id): Promise<User | null> {
    const doc = await this.sessioned(
      this.model.findById(id),
    ).lean<UserDoc | null>();
    return doc ? toDomainUser(doc) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const doc = await this.sessioned(
      this.model.findOne({ email: email.toLowerCase() }),
    ).lean<UserDoc | null>();
    return doc ? toDomainUser(doc) : null;
  }

  async create(
    data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<User> {
    const now = new Date();
    const session = this.als.getStore();
    const [created] = await this.model.create(
      [
        {
          _id: ulid(),
          email: data.email.toLowerCase(),
          hashedPassword: data.hashedPassword,
          name: data.name,
          emailVerifiedAt: data.emailVerifiedAt,
          failedLoginAttempts: data.failedLoginAttempts,
          lockedUntil: data.lockedUntil,
          createdAt: now,
          updatedAt: now,
        },
      ],
      session ? { session } : {},
    );
    if (!created) throw new Error('User creation returned no document');
    return toDomainUser(created.toObject());
  }

  async update(
    id: Id,
    patch: Partial<Omit<User, 'id' | 'createdAt'>>,
  ): Promise<User> {
    const $set: Record<string, unknown> = {};
    if (patch.email !== undefined) $set.email = patch.email.toLowerCase();
    if (patch.hashedPassword !== undefined) $set.hashedPassword = patch.hashedPassword;
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.emailVerifiedAt !== undefined) $set.emailVerifiedAt = patch.emailVerifiedAt;
    if (patch.failedLoginAttempts !== undefined) $set.failedLoginAttempts = patch.failedLoginAttempts;
    if (patch.lockedUntil !== undefined) $set.lockedUntil = patch.lockedUntil;

    const doc = await this.sessioned(
      this.model.findByIdAndUpdate(id, { $set }, { new: true, timestamps: true }),
    ).lean<UserDoc | null>();

    if (!doc) throw new UserNotFoundError();
    return toDomainUser(doc);
  }

  async incrementFailedAttempts(id: Id): Promise<number> {
    const doc = await this.sessioned(
      this.model.findByIdAndUpdate(
        id,
        { $inc: { failedLoginAttempts: 1 } },
        { new: true, timestamps: true },
      ),
    ).lean<UserDoc | null>();
    if (!doc) throw new UserNotFoundError();
    return doc.failedLoginAttempts;
  }

  async resetFailedAttempts(id: Id): Promise<void> {
    const doc = await this.sessioned(
      this.model.findByIdAndUpdate(
        id,
        { $set: { failedLoginAttempts: 0, lockedUntil: null } },
        { new: true, timestamps: true },
      ),
    ).lean<UserDoc | null>();
    if (!doc) throw new UserNotFoundError();
  }

  async delete(id: Id): Promise<void> {
    await this.sessioned(
      this.model.findByIdAndDelete(id),
    ).lean();
  }
}
