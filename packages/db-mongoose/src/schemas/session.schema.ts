import { Schema, model, type Model } from 'mongoose';

export interface SessionDoc {
  _id: string;
  userId: string;
  currentOrganizationId: string;
  hashedRefreshToken: string;
  userAgent: string | null;
  ip: string | null;
  expiresAt: Date;
  createdAt: Date;
  lastUsedAt: Date;
}

const sessionSchema = new Schema<SessionDoc>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    currentOrganizationId: { type: String, required: true },
    hashedRefreshToken: { type: String, required: true },
    userAgent: { type: String, default: null },
    ip: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastUsedAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

export function sessionModel(): Model<SessionDoc> {
  return model<SessionDoc>('Session', sessionSchema, 'sessions', {
    overwriteModels: true,
  });
}
