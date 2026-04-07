import type { Id } from '../ids.js';
import type { Organization } from '../entities/organization.js';

export interface OrganizationRepository {
  findById(id: Id): Promise<Organization | null>;
  findBySlug(slug: string): Promise<Organization | null>;
  create(data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>): Promise<Organization>;
  update(id: Id, patch: Partial<Omit<Organization, 'id' | 'createdAt'>>): Promise<Organization>;
  delete(id: Id): Promise<void>;
}
