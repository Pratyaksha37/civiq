import {
  Schema,
  type Connection,
  type InferSchemaType,
  type Types,
} from 'mongoose';

export function createCivicModels(connection: Connection) {
  const entity = () =>
    new Schema(
      {
        name: { type: String, required: true },
        code: { type: String, required: true, unique: true },
        routingRevision: { type: Number, default: 0 },
        description: { type: String, default: '' },
        isActive: { type: Boolean, default: true, required: true },
      },
      { timestamps: true },
    );
  const issueSchema = new Schema(
    {
      publicId: { type: String, required: true, unique: true },
      title: { type: String, required: true },
      description: { type: String, required: true },
      category: { type: String, required: true },
      location: {
        type: {
          type: String,
          enum: ['Point'],
          default: 'Point',
          required: true,
        },
        coordinates: { type: [Number], required: true },
      },
      addressText: { type: String, required: true },
      reporterUserId: { type: Schema.Types.ObjectId, default: null },
      guestTokenHash: { type: String, default: null },
      reporterMode: { type: String, required: true },
      departmentId: { type: Schema.Types.ObjectId, default: null },
      wardId: { type: Schema.Types.ObjectId, default: null },
      assignedAuthorityId: { type: Schema.Types.ObjectId, default: null },
      status: { type: String, default: 'OPEN', required: true },
      visibility: { type: String, default: 'PUBLIC', required: true },
      version: { type: Number, default: 0, required: true },
      idempotencyOwner: { type: String, required: true },
      idempotencyKey: { type: String, required: true },
      fingerprint: { type: String, required: true },
      submittedAt: { type: Date, default: Date.now, required: true },
      triagedAt: Date,
      firstResponseAt: Date,
      fixedAt: Date,
      confirmedAt: Date,
      reopenedAt: Date,
    },
    { timestamps: true },
  );
  issueSchema.index({ location: '2dsphere' });
  issueSchema.index(
    { idempotencyOwner: 1, idempotencyKey: 1 },
    { unique: true },
  );
  issueSchema.index({
    departmentId: 1,
    wardId: 1,
    assignedAuthorityId: 1,
    status: 1,
    submittedAt: -1,
  });
  issueSchema.index({ visibility: 1, submittedAt: -1 });
  issueSchema.index({ reporterUserId: 1, submittedAt: -1 });
  const mediaSchema = new Schema(
    {
      ownerUserId: { type: Schema.Types.ObjectId, default: null },
      guestSessionId: { type: Schema.Types.ObjectId, default: null },
      issueId: { type: Schema.Types.ObjectId, default: null },
      rawKey: { type: String, required: true },
      readyKey: { type: String, default: null },
      mimeType: { type: String, required: true },
      sizeBytes: { type: Number, required: true },
      kind: { type: String, required: true },
      status: { type: String, default: 'PENDING', required: true },
      uploadTokenHash: { type: String, required: true },
      expiresAt: { type: Date, required: true },
      attachedAt: Date,
    },
    { timestamps: true },
  );
  mediaSchema.index({ issueId: 1, kind: 1, status: 1 });
  const historySchema = new Schema({
    issueId: { type: Schema.Types.ObjectId, required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    actorUserId: { type: Schema.Types.ObjectId, default: null },
    actorType: { type: String, required: true },
    publicNote: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now, required: true },
  });
  historySchema.index({ issueId: 1, createdAt: 1 });
  const assignment = new Schema({
    issueId: { type: Schema.Types.ObjectId, required: true },
    departmentId: { type: Schema.Types.ObjectId, required: true },
    wardId: { type: Schema.Types.ObjectId, required: true },
    authorityUserId: { type: Schema.Types.ObjectId, required: true },
    assignedByUserId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, required: true },
    active: { type: Boolean, default: true },
    assignedAt: { type: Date, default: Date.now },
    endedAt: Date,
  });
  assignment.index(
    { issueId: 1, active: 1 },
    { unique: true, partialFilterExpression: { active: true } },
  );
  const feedback = new Schema({
    issueId: { type: Schema.Types.ObjectId, required: true },
    resolution: { type: String, required: true },
    comment: { type: String, default: '' },
    rating: Number,
    active: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
  });
  feedback.index(
    { issueId: 1 },
    { unique: true, partialFilterExpression: { active: true } },
  );
  const note = new Schema({
    issueId: { type: Schema.Types.ObjectId, required: true },
    actorUserId: { type: Schema.Types.ObjectId, required: true },
    text: { type: String, required: true },
    visibility: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, required: true },
  });
  note.index({ issueId: 1, createdAt: 1 });
  const guest = new Schema({
    tokenHash: { type: String, unique: true, required: true },
    expiresAt: { type: Date, required: true },
  });
  guest.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  return {
    Department: connection.model('Department', entity()),
    Ward: connection.model('Ward', entity()),
    Issue: connection.model('Issue', issueSchema),
    Media: connection.model('Media', mediaSchema),
    History: connection.model('StatusHistory', historySchema),
    Assignment: connection.model('Assignment', assignment),
    Feedback: connection.model('Feedback', feedback),
    Note: connection.model('Note', note),
    Guest: connection.model('GuestSession', guest),
  };
}
export type CivicModels = ReturnType<typeof createCivicModels>;
export type IssueRecord = InferSchemaType<CivicModels['Issue']['schema']> & {
  _id: Types.ObjectId;
};
export type MediaRecord = InferSchemaType<CivicModels['Media']['schema']> & {
  _id: Types.ObjectId;
};
