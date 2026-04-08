import type { Organization } from '@repo/core';
import type { OrganizationDoc } from '../schemas/organization.schema.js';

export function toDomainOrganization(doc: OrganizationDoc): Organization {
  return {
    id: doc._id,
    name: doc.name,
    slug: doc.slug,
    isPersonal: doc.isPersonal,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
