import type { Membership, Role } from '@repo/core';
import type { MembershipDoc } from '../schemas/membership.schema.js';

export function toDomainMembership(doc: MembershipDoc): Membership {
  return {
    id: doc._id,
    userId: doc.userId,
    organizationId: doc.organizationId,
    role: doc.role as Role,
    createdAt: doc.createdAt,
  };
}
