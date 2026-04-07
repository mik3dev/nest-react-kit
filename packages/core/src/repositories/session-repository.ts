import type { Id } from '../ids.js';
import type { Session } from '../entities/session.js';

export interface SessionRepository {
  findById(id: Id): Promise<Session | null>;
  create(data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>): Promise<Session>;
  update(id: Id, patch: Partial<Omit<Session, 'id' | 'createdAt'>>): Promise<Session>;
  touch(id: Id): Promise<void>;
  delete(id: Id): Promise<void>;
  deleteAllForUser(userId: Id): Promise<void>;
  listByUser(userId: Id): Promise<Session[]>;
}
