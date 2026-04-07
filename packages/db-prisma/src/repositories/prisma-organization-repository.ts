import { ulid } from 'ulid';
import {
  OrganizationNotFoundError,
  type Id,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';
import type { PrismaClient } from '@prisma/client';

import { toDomainOrganization } from '../mappers/organization-mapper.js';

export class PrismaOrganizationRepository implements OrganizationRepository {
  constructor(private readonly client: PrismaClient) {}

  async findById(id: Id): Promise<Organization | null> {
    const row = await this.client.organization.findUnique({ where: { id } });
    return row ? toDomainOrganization(row) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const row = await this.client.organization.findUnique({ where: { slug } });
    return row ? toDomainOrganization(row) : null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    const row = await this.client.organization.create({
      data: {
        id: ulid(),
        name: data.name,
        slug: data.slug,
        isPersonal: data.isPersonal,
      },
    });
    return toDomainOrganization(row);
  }

  async update(
    id: Id,
    patch: Partial<Omit<Organization, 'id' | 'createdAt'>>,
  ): Promise<Organization> {
    try {
      const row = await this.client.organization.update({
        where: { id },
        data: {
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.slug !== undefined && { slug: patch.slug }),
          ...(patch.isPersonal !== undefined && { isPersonal: patch.isPersonal }),
        },
      });
      return toDomainOrganization(row);
    } catch {
      throw new OrganizationNotFoundError();
    }
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.client.organization.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }
}
