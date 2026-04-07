import type { Id } from '../ids.js';
import type {
  VerificationToken,
  VerificationPurpose,
} from '../entities/verification-token.js';

export interface VerificationTokenRepository {
  findById(id: Id): Promise<VerificationToken | null>;
  findByHashedToken(hash: string): Promise<VerificationToken | null>;
  create(
    data: Omit<VerificationToken, 'id' | 'createdAt' | 'consumedAt'>,
  ): Promise<VerificationToken>;
  consume(id: Id): Promise<void>;
  deleteExpired(): Promise<number>;
  deletePendingByUserAndPurpose(
    userId: Id,
    purpose: VerificationPurpose,
  ): Promise<void>;
}
