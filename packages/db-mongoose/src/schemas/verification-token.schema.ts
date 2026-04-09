import { Schema, model, type Model } from 'mongoose';

export type VerificationPurposeValue =
  | 'email_verification'
  | 'password_reset'
  | 'magic_link'
  | 'organization_invitation'
  | 'email_change';

export interface VerificationTokenDoc {
  _id: string;
  purpose: VerificationPurposeValue;
  hashedToken: string;
  userId: string | null;
  email: string | null;
  organizationId: string | null;
  metadata: Record<string, unknown>;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

const verificationTokenSchema = new Schema<VerificationTokenDoc>(
  {
    _id: { type: String, required: true },
    purpose: {
      type: String,
      required: true,
      enum: [
        'email_verification',
        'password_reset',
        'magic_link',
        'organization_invitation',
        'email_change',
      ],
    },
    hashedToken: { type: String, required: true, unique: true, index: true },
    userId: { type: String, default: null, index: true },
    email: { type: String, default: null },
    organizationId: { type: String, default: null },
    metadata: { type: Schema.Types.Mixed, required: true, default: {} },
    expiresAt: { type: Date, required: true, index: true },
    consumedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false, minimize: false },
);

export function verificationTokenModel(): Model<VerificationTokenDoc> {
  return model<VerificationTokenDoc>(
    'VerificationToken',
    verificationTokenSchema,
    'verificationTokens',
    { overwriteModels: true },
  );
}
