import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export type Role = 'owner' | 'admin' | 'member';

export interface Membership {
  id: Id;
  userId: Id;
  organizationId: Id;
  role: Role;
  createdAt: Timestamp;
}
