import { Schema, model, type Model } from 'mongoose';

export interface ApiKeyDoc {
  _id: string;
  organizationId: string;
  createdByUserId: string;
  name: string;
  prefix: string;
  hashedSecret: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

const apiKeySchema = new Schema<ApiKeyDoc>(
  {
    _id: { type: String, required: true },
    organizationId: { type: String, required: true, index: true },
    createdByUserId: { type: String, required: true },
    name: { type: String, required: true },
    prefix: { type: String, required: true, unique: true, index: true },
    hashedSecret: { type: String, required: true },
    scopes: { type: [String], required: true, default: [] },
    ipAllowlist: { type: [String], required: true, default: [] },
    expiresAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

export function apiKeyModel(): Model<ApiKeyDoc> {
  return model<ApiKeyDoc>('ApiKey', apiKeySchema, 'apiKeys', {
    overwriteModels: true,
  });
}
