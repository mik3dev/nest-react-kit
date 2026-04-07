import type { Id } from '../ids.js';
import type { Membership, Role } from '../entities/membership.js';

export interface MembershipRepository {
  findById(id: Id): Promise<Membership | null>;
  findByUserAndOrg(userId: Id, orgId: Id): Promise<Membership | null>;
  listByUser(userId: Id): Promise<Membership[]>;
  listByOrganization(orgId: Id): Promise<Membership[]>;
  create(data: Omit<Membership, 'id' | 'createdAt'>): Promise<Membership>;
  updateRole(id: Id, role: Role): Promise<Membership>;
  delete(id: Id): Promise<void>;
  countOwners(orgId: Id): Promise<number>;
}
