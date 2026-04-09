import { AsyncLocalStorage } from 'node:async_hooks';
import { ulid } from 'ulid';
import {
  OrganizationNotFoundError,
  type Id,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';
import type { Prisma, PrismaClient } from '@prisma/client';

import { toDomainOrganization } from '../mappers/organization-mapper.js';

export class PrismaOrganizationRepository implements OrganizationRepository {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  private get db(): PrismaClient | Prisma.TransactionClient {
    return this.als.getStore() ?? this.client;
  }

  async findById(id: Id): Promise<Organization | null> {
    const row = await this.db.organization.findUnique({ where: { id } });
    return row ? toDomainOrganization(row) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const row = await this.db.organization.findUnique({ where: { slug } });
    return row ? toDomainOrganization(row) : null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    const row = await this.db.organization.create({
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
      const row = await this.db.organization.update({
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
      await this.db.organization.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }
}
