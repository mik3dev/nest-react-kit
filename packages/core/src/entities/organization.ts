import type { Id } from '../ids.js';
import type { Timestamp } from '../clock.js';

export interface Organization {
  id: Id;
  name: string;
  slug: string;
  isPersonal: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
