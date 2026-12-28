import type { z } from 'zod';
import {
  assignmentSchema,
  transitionSchema,
  verificationSchema,
  scopeSchema,
  statusSchema,
  visibilitySchema,
  noteSchema,
  entitySchema,
  entityPatchSchema,
  type UserDTO,
} from '@civiq/shared';
import { AppError } from '../../lib/errors.js';
import {
  CivicService,
  nextStates,
  conflict,
  missing,
  type Actor,
} from './service.js';

export async function assignIssue(
  civic: CivicService,
  publicId: string,
  input: z.infer<typeof assignmentSchema>,
  actor: Actor,
) {
  await civic.connection.transaction(async (session) => {
    // Write shared routing records to serialize against scope changes and
    // jurisdiction deactivation; snapshot reads alone permit write skew.
    const department = await civic.models.Department.updateOne(
      { _id: input.departmentId, isActive: true },
      { $inc: { routingRevision: 1 } },
      { session },
    );
    const ward = await civic.models.Ward.updateOne(
      { _id: input.wardId, isActive: true },
      { $inc: { routingRevision: 1 } },
      { session },
    );
    const authority = await civic.auth.models.User.updateOne(
      {
        _id: input.authorityUserId,
        role: 'AUTHORITY',
        isActive: true,
        departmentId: input.departmentId,
        wardIds: input.wardId,
      },
      { $inc: { routingRevision: 1 } },
      { session },
    );
    if (
      !department.matchedCount ||
      !ward.matchedCount ||
      !authority.matchedCount
    )
      throw new AppError(
        400,
        'INVALID_ASSIGNMENT',
        'Choose an active department, ward and staff member with matching jurisdiction.',
      );
    const issue = await civic.models.Issue.findOne({ publicId }).session(
      session,
    );
    if (!issue) throw missing();
    if (issue.status === 'CITIZEN_CONFIRMED')
      throw new AppError(
        409,
        'INVALID_ASSIGNMENT',
        'Confirmed reports cannot be reassigned.',
      );
    const toStatus = issue.status === 'OPEN' ? 'TRIAGED' : issue.status;
    const result = await civic.models.Issue.updateOne(
      { _id: issue._id, version: input.expectedVersion },
      {
        $set: {
          departmentId: input.departmentId,
          wardId: input.wardId,
          assignedAuthorityId: input.authorityUserId,
          status: toStatus,
          ...(issue.status === 'OPEN' ? { triagedAt: new Date() } : {}),
        },
        $inc: { version: 1 },
      },
      { session },
    );
    if (result.modifiedCount !== 1) throw conflict();
    await civic.models.Assignment.updateMany(
      { issueId: issue._id, active: true },
      { $set: { active: false, endedAt: new Date() } },
      { session },
    );
    await civic.models.Assignment.create(
      [
        {
          issueId: issue._id,
          departmentId: input.departmentId,
          wardId: input.wardId,
          authorityUserId: input.authorityUserId,
          assignedByUserId: actor.user!.id,
          reason: input.reason,
        },
      ],
      { session },
    );
    if (toStatus !== issue.status)
      await civic.history(
        issue.id,
        issue.status,
        toStatus,
        actor,
        'Assigned to the responsible department.',
        session,
      );
    await civic.audit('ISSUE_ASSIGNED', issue.id, actor, session, input.reason);
  });
}
export async function transitionIssue(
  civic: CivicService,
  publicId: string,
  input: z.infer<typeof transitionSchema>,
  actor: Actor,
) {
  const scoped = await civic.staffIssue(publicId, actor.user!);
  await civic.connection.transaction(async (session) => {
    const issue = await civic.models.Issue.findOne({
      _id: scoped._id,
      ...(await civic.staffFilter(actor.user!)),
    }).session(session);
    if (!issue) throw missing();
    const allowed: readonly string[] =
      nextStates[statusSchema.parse(issue.status)];
    if (!allowed.includes(input.toStatus))
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        'That status change is not permitted.',
      );
    if (input.toStatus === 'FIXED_PENDING_CITIZEN') {
      if (input.publicNote.length < 5)
        throw new AppError(
          400,
          'RESOLUTION_NOTE_REQUIRED',
          'Describe the repair before requesting verification.',
        );
      if (
        !(await civic.models.Media.exists({
          issueId: issue._id,
          kind: 'AFTER',
          status: 'READY',
          attachedAt: { $gte: issue.reopenedAt ?? issue.submittedAt },
        }).session(session))
      )
        throw new AppError(
          409,
          'EVIDENCE_REQUIRED',
          'Upload a new after-fix image before requesting citizen verification.',
        );
    }
    const result = await civic.models.Issue.updateOne(
      { _id: issue._id, version: input.expectedVersion, status: issue.status },
      {
        $set: {
          status: input.toStatus,
          ...(!issue.firstResponseAt ? { firstResponseAt: new Date() } : {}),
          ...(input.toStatus === 'FIXED_PENDING_CITIZEN'
            ? { fixedAt: new Date() }
            : {}),
        },
        $inc: { version: 1 },
      },
      { session },
    );
    if (result.modifiedCount !== 1) throw conflict();
    await civic.history(
      issue.id,
      issue.status,
      input.toStatus,
      actor,
      input.publicNote,
      session,
    );
    await civic.audit('ISSUE_TRANSITIONED', issue.id, actor, session);
  });
}
export async function verifyIssue(
  civic: CivicService,
  publicId: string,
  input: z.infer<typeof verificationSchema>,
  actor: Actor,
  token?: string,
) {
  await civic.connection.transaction(async (session) => {
    const issue = await civic.models.Issue.findOne({ publicId }).session(
      session,
    );
    if (!issue || !civic.isReporter(issue, actor, token)) throw missing();
    if (issue.status !== 'FIXED_PENDING_CITIZEN')
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only reports awaiting citizen verification can be verified.',
      );
    const status =
      input.resolution === 'CONFIRMED' ? 'CITIZEN_CONFIRMED' : 'REOPENED';
    const result = await civic.models.Issue.updateOne(
      { _id: issue._id, version: input.expectedVersion, status: issue.status },
      {
        $set: {
          status,
          ...(status === 'CITIZEN_CONFIRMED'
            ? { confirmedAt: new Date() }
            : { reopenedAt: new Date(), confirmedAt: null }),
        },
        $inc: { version: 1 },
      },
      { session },
    );
    if (result.modifiedCount !== 1) throw conflict();
    await civic.models.Feedback.updateMany(
      { issueId: issue._id, active: true },
      { $set: { active: false } },
      { session },
    );
    await civic.models.Feedback.create(
      [
        {
          issueId: issue._id,
          resolution: input.resolution,
          comment: input.comment,
          ...(input.rating ? { rating: input.rating } : {}),
        },
      ],
      { session },
    );
    await civic.history(
      issue.id,
      issue.status,
      status,
      actor,
      input.comment || 'Reporter confirmed the repair.',
      session,
    );
    await civic.audit('CITIZEN_VERIFIED', issue.id, actor, session);
  });
}
export async function setScope(
  civic: CivicService,
  userId: string,
  input: z.infer<typeof scopeSchema>,
  actor: Actor,
) {
  if (
    !(await civic.models.Department.exists({
      _id: input.departmentId,
      isActive: true,
    })) ||
    (await civic.models.Ward.countDocuments({
      _id: { $in: input.wardIds },
      isActive: true,
    })) !== input.wardIds.length
  )
    throw new AppError(
      400,
      'INVALID_SCOPE',
      'Select active department and ward records.',
    );
  await civic.connection.transaction(async (session) => {
    const user = await civic.auth.models.User.findOne({
      _id: userId,
      role: 'AUTHORITY',
      isActive: true,
    }).session(session);
    if (!user)
      throw new AppError(404, 'NOT_FOUND', 'Authority account not found.');
    if (
      await civic.models.Issue.exists({
        assignedAuthorityId: user._id,
        status: { $ne: 'CITIZEN_CONFIRMED' },
        $or: [
          { departmentId: { $ne: input.departmentId } },
          { wardId: { $nin: input.wardIds } },
        ],
      }).session(session)
    )
      throw new AppError(
        409,
        'ACTIVE_ASSIGNMENTS',
        'Reassign active reports outside the new jurisdiction before changing scope.',
      );
    await civic.auth.models.User.updateOne(
      { _id: user._id },
      { $set: input, $inc: { authVersion: 1 } },
      { session },
    );
    await civic.auth.models.Session.deleteMany(
      { userId: user._id },
      { session },
    );
    await civic.audit(
      'AUTHORITY_SCOPE_CHANGED',
      user.id,
      actor,
      session,
      '',
      'USER',
    );
  });
}
export async function moderateIssue(
  civic: CivicService,
  publicId: string,
  input: z.infer<typeof visibilitySchema>,
  actor: Actor,
) {
  await civic.connection.transaction(async (session) => {
    const issue = await civic.models.Issue.findOneAndUpdate(
      { publicId },
      { $set: { visibility: input.visibility }, $inc: { version: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!issue) throw missing();
    await civic.audit(
      'ISSUE_VISIBILITY_CHANGED',
      issue.id,
      actor,
      session,
      input.reason,
    );
  });
}
export async function addNote(
  civic: CivicService,
  publicId: string,
  input: z.infer<typeof noteSchema>,
  actor: Actor,
) {
  const issue =
    actor.user?.role === 'ADMIN'
      ? await civic.models.Issue.findOne({ publicId })
      : await civic.staffIssue(publicId, actor.user!);
  if (!issue) throw missing();
  await civic.connection.transaction(async (session) => {
    await civic.models.Note.create(
      [{ issueId: issue._id, actorUserId: actor.user!.id, ...input }],
      { session },
    );
    await civic.audit('ISSUE_NOTE_ADDED', issue.id, actor, session);
  });
}
export async function saveEntity(
  civic: CivicService,
  type: 'departments' | 'wards',
  input: z.infer<typeof entitySchema> | z.infer<typeof entityPatchSchema>,
  actor: Actor,
  id?: string,
) {
  const model =
    type === 'departments' ? civic.models.Department : civic.models.Ward;
  try {
    return await civic.connection.transaction(async (session) => {
      if (
        id &&
        'isActive' in input &&
        input.isActive === false &&
        (await civic.models.Issue.exists({
          [type === 'departments' ? 'departmentId' : 'wardId']: id,
          status: { $ne: 'CITIZEN_CONFIRMED' },
        }).session(session))
      )
        throw new AppError(
          409,
          'ACTIVE_ASSIGNMENTS',
          'Reassign active reports before deactivating this jurisdiction.',
        );
      const entity = id
        ? await model.findOneAndUpdate(
            { _id: id },
            { $set: input },
            { session, returnDocument: 'after' },
          )
        : (await model.create([entitySchema.parse(input)], { session }))[0];
      if (!entity)
        throw new AppError(404, 'NOT_FOUND', 'Jurisdiction record not found.');
      await civic.audit(
        id ? 'JURISDICTION_UPDATED' : 'JURISDICTION_CREATED',
        entity.id,
        actor,
        session,
        '',
        type.toUpperCase(),
      );
      return {
        id: entity.id,
        name: entity.name,
        code: entity.code,
        description: entity.description,
        isActive: entity.isActive,
      };
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    )
      throw new AppError(
        409,
        'DUPLICATE_CODE',
        'That jurisdiction code is already in use.',
      );
    throw error;
  }
}

export function actorFor(user: UserDTO): Actor {
  return { user, guestId: null };
}
