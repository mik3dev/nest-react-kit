import type { Id, User, UserRepository } from '@repo/core';
import { UserNotFoundError } from '@repo/core';

export class InMemoryUserRepository implements UserRepository {
  readonly users = new Map<Id, User>();
  private seq = 0;

  async findById(id: Id): Promise<User | null> {
    return this.users.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === normalized) return user;
    }
    return null;
  }

  async create(
    data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<User> {
    this.seq += 1;
    const id = `user_${this.seq}`;
    const now = new Date();
    const user: User = { ...data, id, createdAt: now, updatedAt: now };
    this.users.set(id, user);
    return user;
  }

  async update(
    id: Id,
    patch: Partial<Omit<User, 'id' | 'createdAt'>>,
  ): Promise<User> {
    const existing = this.users.get(id);
    if (!existing) throw new UserNotFoundError();
    const updated: User = { ...existing, ...patch, updatedAt: new Date() };
    this.users.set(id, updated);
    return updated;
  }

  async incrementFailedAttempts(id: Id): Promise<number> {
    const existing = this.users.get(id);
    if (!existing) throw new UserNotFoundError();
    const next = existing.failedLoginAttempts + 1;
    this.users.set(id, {
      ...existing,
      failedLoginAttempts: next,
      updatedAt: new Date(),
    });
    return next;
  }

  async resetFailedAttempts(id: Id): Promise<void> {
    const existing = this.users.get(id);
    if (!existing) throw new UserNotFoundError();
    this.users.set(id, {
      ...existing,
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date(),
    });
  }

  async delete(id: Id): Promise<void> {
    this.users.delete(id);
  }
}
