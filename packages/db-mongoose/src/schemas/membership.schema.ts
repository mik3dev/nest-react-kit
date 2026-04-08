import { Schema, model, type Model } from 'mongoose';

export interface MembershipDoc {
  _id: string;
  userId: string;
  organizationId: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: Date;
}

const membershipSchema = new Schema<MembershipDoc>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    organizationId: { type: String, required: true, index: true },
    role: { type: String, required: true, enum: ['owner', 'admin', 'member'] },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

membershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });

export function membershipModel(): Model<MembershipDoc> {
  return model<MembershipDoc>('Membership', membershipSchema, 'memberships', {
    overwriteModels: true,
  });
}
