import type { Id, Session, SessionRepository } from '@repo/core';
import { SessionNotFoundError } from '@repo/core';

export class InMemorySessionRepository implements SessionRepository {
  readonly sessions = new Map<Id, Session>();
  private seq = 0;

  async findById(id: Id): Promise<Session | null> {
    return this.sessions.get(id) ?? null;
  }

  async create(
    data: Omit<Session, 'id' | 'createdAt' | 'lastUsedAt'>,
  ): Promise<Session> {
    this.seq += 1;
    const id = `sess_${this.seq}`;
    const now = new Date();
    const session: Session = {
      ...data,
      id,
      createdAt: now,
      lastUsedAt: now,
    };
    this.sessions.set(id, session);
    return session;
  }

  async update(
    id: Id,
    patch: Partial<Omit<Session, 'id' | 'createdAt'>>,
  ): Promise<Session> {
    const existing = this.sessions.get(id);
    if (!existing) throw new SessionNotFoundError();
    const updated: Session = { ...existing, ...patch };
    this.sessions.set(id, updated);
    return updated;
  }

  async touch(id: Id): Promise<void> {
    const existing = this.sessions.get(id);
    if (!existing) throw new SessionNotFoundError();
    this.sessions.set(id, { ...existing, lastUsedAt: new Date() });
  }

  async delete(id: Id): Promise<void> {
    this.sessions.delete(id);
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId) this.sessions.delete(id);
    }
  }

  async listByUser(userId: Id): Promise<Session[]> {
    return Array.from(this.sessions.values()).filter(
      (s) => s.userId === userId,
    );
  }
}
