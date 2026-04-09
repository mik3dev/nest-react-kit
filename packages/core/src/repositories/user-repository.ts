import type { Id } from '../ids.js';
import type { User } from '../entities/user.js';

export interface UserRepository {
  findById(id: Id): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  create(data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User>;
  update(id: Id, patch: Partial<Omit<User, 'id' | 'createdAt'>>): Promise<User>;
  incrementFailedAttempts(id: Id): Promise<number>;
  resetFailedAttempts(id: Id): Promise<void>;
  delete(id: Id): Promise<void>;
}
