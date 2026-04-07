import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface Session {
  id: Id;
  userId: Id;
  currentOrganizationId: Id;
  hashedRefreshToken: string;
  userAgent: string | null;
  ip: string | null;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  lastUsedAt: Timestamp;
}
