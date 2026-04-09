import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';
import type {
  VerificationToken,
  VerificationPurpose,
} from '../entities/verification-token.js';

export interface VerificationTokenRepository {
  findById(id: Id): Promise<VerificationToken | null>;
  findByHashedToken(hash: string): Promise<VerificationToken | null>;
  create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt' | 'revokedAt'>,
  ): Promise<VerificationToken>;
  consume(id: Id): Promise<void>;
  deleteExpired(): Promise<number>;
  deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void>;
  listPendingByOrganizationAndPurpose(
    organizationId: Id,
    purpose: VerificationPurpose,
    now: Timestamp,
  ): Promise<VerificationToken[]>;
  revoke(id: Id, revokedAt: Timestamp): Promise<void>;
  deleteAllForUser(userId: Id): Promise<void>;
}
