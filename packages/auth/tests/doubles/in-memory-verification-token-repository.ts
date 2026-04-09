import type {
  Id,
  Timestamp,
  VerificationPurpose,
  VerificationToken,
  VerificationTokenRepository,
} from '@repo/core';

export class InMemoryVerificationTokenRepository
  implements VerificationTokenRepository
{
  readonly tokens = new Map<Id, VerificationToken>();
  private seq = 0;

  async findById(id: Id): Promise<VerificationToken | null> {
    return this.tokens.get(id) ?? null;
  }

  async findByHashedToken(hash: string): Promise<VerificationToken | null> {
    for (const token of this.tokens.values()) {
      if (token.hashedToken === hash) return token;
    }
    return null;
  }

  async create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt' | 'revokedAt'>,
  ): Promise<VerificationToken> {
    this.seq += 1;
    const id = `vt_${this.seq}`;
    const token: VerificationToken = {
      ...data,
      id,
      createdAt: new Date(),
      consumedAt: null,
      revokedAt: null,
    };
    this.tokens.set(id, token);
    return token;
  }

  async consume(id: Id): Promise<void> {
    const existing = this.tokens.get(id);
    if (!existing) return;
    this.tokens.set(id, { ...existing, consumedAt: new Date() });
  }

  async deleteExpired(): Promise<number> {
    const now = Date.now();
    let deleted = 0;
    for (const [id, token] of this.tokens.entries()) {
      if (token.expiresAt.getTime() <= now) {
        this.tokens.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void> {
    for (const [id, token] of this.tokens.entries()) {
      if (
        token.userId === userId &&
        token.purpose === purpose &&
        token.consumedAt === null
      ) {
        this.tokens.delete(id);
      }
    }
  }

  async listPendingByOrganizationAndPurpose(
    organizationId: Id,
    purpose: VerificationPurpose,
    now: Timestamp,
  ): Promise<VerificationToken[]> {
    const results: VerificationToken[] = [];
    for (const token of this.tokens.values()) {
      if (
        token.organizationId === organizationId &&
        token.purpose === purpose &&
        token.consumedAt === null &&
        token.revokedAt === null &&
        token.expiresAt > now
      ) {
        results.push(token);
      }
    }
    return results.sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async revoke(id: Id, revokedAt: Timestamp): Promise<void> {
    const existing = this.tokens.get(id);
    if (!existing) return;
    this.tokens.set(id, { ...existing, revokedAt });
  }

  async deleteAllForUser(userId: Id): Promise<void> {
    for (const [id, token] of this.tokens.entries()) {
      if (token.userId === userId) {
        this.tokens.delete(id);
      }
    }
  }
}
