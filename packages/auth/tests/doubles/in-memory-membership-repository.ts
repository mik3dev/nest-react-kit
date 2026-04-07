import type {
  Id,
  Membership,
  MembershipRepository,
  Role,
} from '@repo/core';

export class InMemoryMembershipRepository implements MembershipRepository {
  readonly memberships = new Map<Id, Membership>();
  private seq = 0;

  async findById(id: Id): Promise<Membership | null> {
    return this.memberships.get(id) ?? null;
  }

  async findByUserAndOrg(
    userId: Id,
    organizationId: Id,
  ): Promise<Membership | null> {
    for (const m of this.memberships.values()) {
      if (m.userId === userId && m.organizationId === organizationId) {
        return m;
      }
    }
    return null;
  }

  async listByUser(userId: Id): Promise<Membership[]> {
    return Array.from(this.memberships.values()).filter(
      (m) => m.userId === userId,
    );
  }

  async listByOrganization(organizationId: Id): Promise<Membership[]> {
    return Array.from(this.memberships.values()).filter(
      (m) => m.organizationId === organizationId,
    );
  }

  async create(
    data: Omit<Membership, 'id' | 'createdAt'>,
  ): Promise<Membership> {
    this.seq += 1;
    const id = `mem_${this.seq}`;
    const membership: Membership = { ...data, id, createdAt: new Date() };
    this.memberships.set(id, membership);
    return membership;
  }

  async updateRole(id: Id, role: Role): Promise<Membership> {
    const existing = this.memberships.get(id);
    if (!existing) throw new Error(`Membership ${id} not found`);
    const updated: Membership = { ...existing, role };
    this.memberships.set(id, updated);
    return updated;
  }

  async delete(id: Id): Promise<void> {
    this.memberships.delete(id);
  }

  async countOwners(organizationId: Id): Promise<number> {
    let count = 0;
    for (const m of this.memberships.values()) {
      if (m.organizationId === organizationId && m.role === 'owner') count += 1;
    }
    return count;
  }
}
