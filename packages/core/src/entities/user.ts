import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface User {
  id: Id;
  email: string;
  hashedPassword: string | null;
  name: string;
  emailVerifiedAt: Timestamp | null;
  failedLoginAttempts: number;
  lockedUntil: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
