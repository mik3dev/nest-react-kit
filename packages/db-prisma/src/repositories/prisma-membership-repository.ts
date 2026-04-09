import { AsyncLocalStorage } from 'node:async_hooks';
import { ulid } from 'ulid';
import {
  type Id,
  type Membership,
  type MembershipRepository,
  type Role,
} from '@repo/core';
import type { Prisma, PrismaClient } from '@prisma/client';

import { toDomainMembership } from '../mappers/membership-mapper.js';

export class PrismaMembershipRepository implements MembershipRepository {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  private get db(): PrismaClient | Prisma.TransactionClient {
    return this.als.getStore() ?? this.client;
  }

  async findById(id: Id): Promise<Membership | null> {
    const row = await this.db.membership.findUnique({ where: { id } });
    return row ? toDomainMembership(row) : null;
  }

  async findByUserAndOrg(
    userId: Id,
    organizationId: Id,
  ): Promise<Membership | null> {
    const row = await this.db.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
    return row ? toDomainMembership(row) : null;
  }

  async listByUser(userId: Id): Promise<Membership[]> {
    const rows = await this.db.membership.findMany({ where: { userId } });
    return rows.map(toDomainMembership);
  }

  async listByOrganization(organizationId: Id): Promise<Membership[]> {
    const rows = await this.db.membership.findMany({
      where: { organizationId },
    });
    return rows.map(toDomainMembership);
  }

  async create(
    data: Omit<Membership, 'id' | 'createdAt'>,
  ): Promise<Membership> {
    const row = await this.db.membership.create({
      data: {
        id: ulid(),
        userId: data.userId,
        organizationId: data.organizationId,
        role: data.role,
      },
    });
    return toDomainMembership(row);
  }

  async updateRole(id: Id, role: Role): Promise<Membership> {
    const row = await this.db.membership.update({
      where: { id },
      data: { role },
    });
    return toDomainMembership(row);
  }

  async delete(id: Id): Promise<void> {
    try {
      await this.db.membership.delete({ where: { id } });
    } catch {
      // idempotent on missing
    }
  }

  async countOwners(organizationId: Id): Promise<number> {
    return this.db.membership.count({
      where: { organizationId, role: 'owner' },
    });
  }
}
