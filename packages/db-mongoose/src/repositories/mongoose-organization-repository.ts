import type { Connection, Model } from 'mongoose';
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

  constructor(connection: Connection) {
    this.model = connection.model<OrganizationDoc>(
      'Organization',
      organizationModel().schema,
      'organizations',
    );
  }

  async findById(id: Id): Promise<Organization | null> {
    const doc = await this.model.findById(id).lean<OrganizationDoc | null>();
    return doc ? toDomainOrganization(doc) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const doc = await this.model.findOne({ slug }).lean<OrganizationDoc | null>();
    return doc ? toDomainOrganization(doc) : null;
  }

  async create(
    data: Omit<Organization, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Organization> {
    const now = new Date();
    const created = await this.model.create({
      _id: ulid(),
      name: data.name,
      slug: data.slug,
      isPersonal: data.isPersonal,
      createdAt: now,
      updatedAt: now,
    });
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

    const doc = await this.model
      .findByIdAndUpdate(id, { $set }, { new: true, timestamps: true })
      .lean<OrganizationDoc | null>();

    if (!doc) throw new OrganizationNotFoundError();
    return toDomainOrganization(doc);
  }

  async delete(id: Id): Promise<void> {
    await this.model.deleteOne({ _id: id });
  }
}
