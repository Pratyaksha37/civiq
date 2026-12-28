import { Schema, type Connection } from 'mongoose';

export function createAuthModels(connection: Connection) {
  const userSchema = new Schema(
    {
      name: { type: String, required: true },
      email: { type: String, required: true },
      passwordHash: { type: String, required: true },
      role: {
        type: String,
        enum: ['CITIZEN', 'AUTHORITY', 'ADMIN'],
        required: true,
      },
      isActive: { type: Boolean, default: true, required: true },
      departmentId: { type: Schema.Types.ObjectId, default: null },
      wardIds: { type: [Schema.Types.ObjectId], default: [] },
      authVersion: { type: Number, default: 0, required: true },
      routingRevision: { type: Number, default: 0 },
      resetTokenHash: { type: String, default: null },
      resetExpiresAt: { type: Date, default: null },
      lastResetRequestAt: { type: Date, default: null },
      lastLoginAt: { type: Date, default: null },
    },
    { timestamps: true },
  );
  userSchema.index({ email: 1 }, { unique: true });
  userSchema.index(
    { resetTokenHash: 1 },
    { partialFilterExpression: { resetTokenHash: { $type: 'string' } } },
  );

  const sessionSchema = new Schema(
    {
      tokenHash: { type: String, required: true },
      csrfToken: { type: String, required: true },
      userId: { type: Schema.Types.ObjectId, required: true },
      authVersion: { type: Number, required: true },
      expiresAt: { type: Date, required: true },
    },
    { timestamps: true },
  );
  sessionSchema.index({ tokenHash: 1 }, { unique: true });
  sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  sessionSchema.index({ userId: 1 });

  const auditSchema = new Schema({
    actorUserId: { type: Schema.Types.ObjectId, default: null },
    actorType: { type: String, required: true },
    action: { type: String, required: true },
    resourceType: { type: String, default: 'USER' },
    resourceId: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, default: Date.now, immutable: true },
    reason: { type: String, default: '' },
  });
  auditSchema.index({ resourceType: 1, resourceId: 1, createdAt: 1 });
  const bootstrapSchema = new Schema({ _id: String });
  return {
    User: connection.model('User', userSchema),
    Session: connection.model('Session', sessionSchema),
    AuditEvent: connection.model('AuditEvent', auditSchema),
    Bootstrap: connection.model('Bootstrap', bootstrapSchema),
  };
}

export type AuthModels = ReturnType<typeof createAuthModels>;
