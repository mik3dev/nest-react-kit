import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface ApiKey {
  id: Id;
  organizationId: Id;
  createdByUserId: Id;
  name: string;
  prefix: string;
  hashedSecret: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: Timestamp | null;
  lastUsedAt: Timestamp | null;
  revokedAt: Timestamp | null;
  createdAt: Timestamp;
}
