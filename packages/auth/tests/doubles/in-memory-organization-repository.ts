import type {
  Id,
  Organization,
  OrganizationRepository,
} from '@repo/core';
import { OrganizationNotFoundError } from '@repo/core';

export class InMemoryOrganizationRepository implements OrganizationRepository {
  readonly organizations = new Map<Id, Organization>();
  private seq = 0;

  async findById(id: Id): Promise<Organization | null> {
    return this.organizations.get(id) ?? null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    for (const org of this.organizations.values()) {
      if (org.slug === slug) return org;
    }
    return null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    this.seq += 1;
    const id = `org_${this.seq}`;
    const now = new Date();
    const org: Organization = { ...data, id, createdAt: now, updatedAt: now };
    this.organizations.set(id, org);
    return org;
  }

  async update(
    id: Id,
    patch: Partial<Omit<Organization, 'id' | 'createdAt'>>,
  ): Promise<Organization> {
    const existing = this.organizations.get(id);
    if (!existing) throw new OrganizationNotFoundError();
    const updated: Organization = {
      ...existing,
      ...patch,
      updatedAt: new Date(),
    };
    this.organizations.set(id, updated);
    return updated;
  }

  async delete(id: Id): Promise<void> {
    this.organizations.delete(id);
  }
}
