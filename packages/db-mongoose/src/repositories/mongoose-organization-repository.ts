import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession, Connection, Model, Query } from 'mongoose';
import { ulid } from 'ulid';

import {
  OrganizationNotFoundError,
  type Id,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';

import {
  organizationModel,
  type OrganizationDoc,
} from '../schemas/organization.schema.js';
import { toDomainOrganization } from '../mappers/organization-mapper.js';

export class MongooseOrganizationRepository implements OrganizationRepository {
  private readonly model: Model<OrganizationDoc>;

  constructor(
    connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {
    this.model = connection.model<OrganizationDoc>(
      'Organization',
      organizationModel().schema,
      'organizations',
    );
  }

  private sessioned<T extends Query<unknown, unknown>>(q: T): T {
    const session = this.als.getStore();
    return session ? (q.session(session) as T) : q;
  }

  async findById(id: Id): Promise<Organization | null> {
    const doc = await this.sessioned(
      this.model.findById(id),
    ).lean<OrganizationDoc | null>();
    return doc ? toDomainOrganization(doc) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const doc = await this.sessioned(
      this.model.findOne({ slug }),
    ).lean<OrganizationDoc | null>();
    return doc ? toDomainOrganization(doc) : null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    const now = new Date();
    const session = this.als.getStore();
    const [created] = await this.model.create(
      [
        {
          _id: ulid(),
          name: data.name,
          slug: data.slug,
          isPersonal: data.isPersonal,
          createdAt: now,
          updatedAt: now,
        },
      ],
      session ? { session } : {},
    );
    if (!created) throw new Error('Organization creation returned no document');
    return toDomainOrganization(created.toObject());
  }

  async update(
    id: Id,
    patch: Partial<Omit<Organization, 'id' | 'createdAt'>>,
  ): Promise<Organization> {
    const $set: Record<string, unknown> = {};
    if (patch.name !== undefined) $set.name = patch.name;
    if (patch.slug !== undefined) $set.slug = patch.slug;
    if (patch.isPersonal !== undefined) $set.isPersonal = patch.isPersonal;

    const doc = await this.sessioned(
      this.model.findByIdAndUpdate(id, { $set }, { new: true, timestamps: true }),
    ).lean<OrganizationDoc | null>();

    if (!doc) throw new OrganizationNotFoundError();
    return toDomainOrganization(doc);
  }

  async delete(id: Id): Promise<void> {
    const session = this.als.getStore();
    if (session) {
      await this.model.deleteOne({ _id: id }, { session });
    } else {
      await this.model.deleteOne({ _id: id });
    }
  }
}
