import { Schema, model, type Model } from 'mongoose';

export interface AuditEventDoc {
  _id: string;
  action: string;
  actorType: string;
  actorId: string;
  organizationId: string | null;
  targetType: string | null;
  targetId: string | null;
  metadata: string;
  ip: string | null;
  createdAt: Date;
}

const auditEventSchema = new Schema<AuditEventDoc>(
  {
    _id: { type: String, required: true },
    action: { type: String, required: true },
    actorType: { type: String, required: true },
    actorId: { type: String, required: true },
    organizationId: { type: String, default: null },
    targetType: { type: String, default: null },
    targetId: { type: String, default: null },
    metadata: { type: String, required: true, default: '{}' },
    ip: { type: String, default: null },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { _id: false, versionKey: false, timestamps: false },
);

auditEventSchema.index({ organizationId: 1, createdAt: -1 });
auditEventSchema.index({ actorId: 1, createdAt: -1 });

export function auditEventModel(): Model<AuditEventDoc> {
  return model<AuditEventDoc>(
    'AuditEvent',
    auditEventSchema,
    'audit_events',
    { overwriteModels: true },
  );
}
