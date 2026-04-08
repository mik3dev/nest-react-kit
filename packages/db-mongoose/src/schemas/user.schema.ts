import { Schema, model, type Model } from 'mongoose';

export interface UserDoc {
  _id: string;
  email: string;
  hashedPassword: string | null;
  name: string;
  emailVerifiedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    _id: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    hashedPassword: { type: String, default: null },
    name: { type: String, required: true },
    emailVerifiedAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true, _id: false, versionKey: false },
);

export function userModel(connectionName?: string): Model<UserDoc> {
  return model<UserDoc>('User', userSchema, 'users', {
    overwriteModels: true,
  });
}
