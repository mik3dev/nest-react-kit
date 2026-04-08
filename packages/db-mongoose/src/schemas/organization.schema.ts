import { Schema, model, type Model } from 'mongoose';

export interface OrganizationDoc {
  _id: string;
  name: string;
  slug: string;
  isPersonal: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<OrganizationDoc>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true, index: true },
    isPersonal: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, _id: false, versionKey: false },
);

export function organizationModel(): Model<OrganizationDoc> {
  return model<OrganizationDoc>('Organization', organizationSchema, 'organizations', {
    overwriteModels: true,
  });
}
