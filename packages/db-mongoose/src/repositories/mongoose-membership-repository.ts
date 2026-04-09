import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection, Model, Query } from 'mongoose';
import { ulid } from 'ulid';

import {
  type Id,
  type Membership,
  type MembershipRepository,
  type Role,
} from '@repo/core';

import {
  membershipModel,
  type MembershipDoc,
} from '../schemas/membership.schema.js';
import { toDomainMembership } from '../mappers/membership-mapper.js';

export class MongooseMembershipRepository implements MembershipRepository {
  private readonly model: Model<MembershipDoc>;

  constructor(
    connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {
    this.model = connection.model<MembershipDoc>(
      'Membership',
      membershipModel().schema,
      'memberships',
    );
  }

  private sessioned<T extends Query<unknown, unknown>>(q: T): T {
    const session = this.als.getStore();
    return session ? (q.session(session) as T) : q;
  }

  async findById(id: Id): Promise<Membership | null> {
    const doc = await this.sessioned(
      this.model.findById(id),
    ).lean<MembershipDoc | null>();
    return doc ? toDomainMembership(doc) : null;
  }

  async findByUserAndOrg(
    userId: Id,
    organizationId: Id,
  ): Promise<Membership | null> {
    const doc = await this.sessioned(
      this.model.findOne({ userId, organizationId }),
    ).lean<MembershipDoc | null>();
    return doc ? toDomainMembership(doc) : null;
  }

  async listByUser(userId: Id): Promise<Membership[]> {
    const docs = await this.sessioned(
      this.model.find({ userId }),
    ).lean<MembershipDoc[]>();
    return docs.map(toDomainMembership);
  }

  async listByOrganization(organizationId: Id): Promise<Membership[]> {
    const docs = await this.sessioned(
      this.model.find({ organizationId }),
    ).lean<MembershipDoc[]>();
    return docs.map(toDomainMembership);
  }

  async create(
    data: Omit<Membership, 'id' | 'createdAt'>,
  ): Promise<Membership> {
    const session = this.als.getStore();
    const [created] = await this.model.create(
      [
        {
          _id: ulid(),
          userId: data.userId,
          organizationId: data.organizationId,
          role: data.role,
          createdAt: new Date(),
        },
      ],
      session ? { session } : {},
    );
    if (!created) throw new Error('Membership creation returned no document');
    return toDomainMembership(created.toObject());
  }

  async updateRole(id: Id, role: Role): Promise<Membership> {
    const doc = await this.sessioned(
      this.model.findByIdAndUpdate(id, { $set: { role } }, { new: true }),
    ).lean<MembershipDoc | null>();
    if (!doc) throw new Error(`Membership ${id} not found`);
    return toDomainMembership(doc);
  }

  async delete(id: Id): Promise<void> {
    const session = this.als.getStore();
    if (session) {
      await this.model.deleteOne({ _id: id }, { session });
    } else {
      await this.model.deleteOne({ _id: id });
    }
  }

  async countOwners(organizationId: Id): Promise<number> {
    const session = this.als.getStore();
    return this.model.countDocuments(
      { organizationId, role: 'owner' },
      session ? { session } : {},
    );
  }
}
