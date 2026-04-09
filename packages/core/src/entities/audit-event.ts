import type { Timestamp } from '../clock.js';
import type { Id } from '../ids.js';

export type AuditAction =
  | 'member.role_changed'
  | 'member.removed'
  | 'member.invited'
  | 'invitation.revoked'
  | 'organization.ownership_transferred'
  | 'organization.updated'
  | 'api_key.created'
  | 'api_key.revoked'
  | 'account.email_changed'
  | 'account.password_changed'
  | 'account.deleted';

export interface AuditEvent {
  id: Id;
  action: AuditAction;
  actorType: 'user' | 'api_key' | 'system';
  actorId: Id;
  organizationId: Id | null;
  targetType: string | null;
  targetId: Id | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: Timestamp;
}
