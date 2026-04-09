import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export type VerificationPurpose =
  | 'email_verification'
  | 'password_reset'
  | 'magic_link'
  | 'organization_invitation'
  | 'email_change';

export interface VerificationToken {
  id: Id;
  purpose: VerificationPurpose;
  hashedToken: string;
  userId: Id | null;
  email: string | null;
  organizationId: Id | null;
  metadata: Record<string, unknown>;
  expiresAt: Timestamp;
  consumedAt: Timestamp | null;
  revokedAt: Timestamp | null;
  createdAt: Timestamp;
}
