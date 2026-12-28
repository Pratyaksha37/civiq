import { createHmac, randomBytes } from 'node:crypto';
import type { ClientSession, Connection, QueryFilter } from 'mongoose';
import {
  createIssueSchema,
  issueDetailSchema,
  issueSummarySchema,
  statusSchema,
  type IssueDetail,
  type IssueSummary,
  type UserDTO,
} from '@civiq/shared';
import type { z } from 'zod';
import type { AuthService } from '../auth/service.js';
import { createToken, hashToken, equalToken } from '../auth/crypto.js';
import { authorityScope } from '../auth/access.js';
import { AppError } from '../../lib/errors.js';
import { createCivicModels, type IssueRecord } from './models.js';
import type { Storage } from './storage.js';

export interface Actor {
  user: UserDTO | null;
  guestId: string | null;
  guestToken?: string;
}
export const missing = () =>
  new AppError(404, 'NOT_FOUND', 'Report not found.');
export const conflict = () =>
  new AppError(
    409,
    'STALE_ISSUE',
    'This report has changed. Reload it before trying again.',
  );
export const nextStates = {
  OPEN: ['TRIAGED'],
  TRIAGED: ['IN_PROGRESS'],
  IN_PROGRESS: ['INSPECTED'],
  INSPECTED: ['FIXED_PENDING_CITIZEN'],
  REOPENED: ['IN_PROGRESS'],
  FIXED_PENDING_CITIZEN: [],
  CITIZEN_CONFIRMED: [],
} as const;

export class CivicService {
  readonly models;
  constructor(
    readonly connection: Connection,
    readonly auth: AuthService,
    readonly storage: Storage,
  ) {
    this.models = createCivicModels(connection);
  }
  async initialize() {
    for (const model of Object.values(this.models)) await model.createIndexes();
  }
  async audit(
    action: string,
    issueId: string,
    actor: Actor,
    session: ClientSession,
    reason = '',
    resourceType = 'ISSUE',
  ) {
    await this.auth.models.AuditEvent.create(
      [
        {
          action,
          resourceType,
          resourceId: issueId,
          actorUserId: actor.user?.id ?? null,
          actorType: actor.user?.role ?? 'GUEST',
          reason,
        },
      ],
      { session },
    );
  }
  async history(
    issueId: string,
    fromStatus: string | null,
    toStatus: string,
    actor: Actor,
    publicNote: string,
    session: ClientSession,
  ) {
    await this.models.History.create(
      [
        {
          issueId,
          fromStatus,
          toStatus,
          actorUserId: actor.user?.id ?? null,
          actorType: actor.user?.role ?? 'GUEST',
          publicNote,
        },
      ],
      { session },
    );
  }
  async guestSession() {
    const token = createToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
    await this.models.Guest.create({ tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt: expiresAt.toISOString() };
  }
  async guestActor(token: string): Promise<Actor> {
    if (!/^[a-f0-9]{64}$/.test(token))
      throw new AppError(
        401,
        'INVALID_GUEST_SESSION',
        'Start a new guest report.',
      );
    const guest = await this.models.Guest.findOne({
      tokenHash: hashToken(token),
      expiresAt: { $gt: new Date() },
    });
    if (!guest)
      throw new AppError(
        401,
        'INVALID_GUEST_SESSION',
        'The guest reporting session has expired. Start again.',
      );
    return { user: null, guestId: guest.id, guestToken: token };
  }
  ownerFilter(actor: Actor) {
    return actor.user
      ? { ownerUserId: actor.user.id, guestSessionId: null }
      : { guestSessionId: actor.guestId, ownerUserId: null };
  }
  async staffFilter(user: UserDTO): Promise<QueryFilter<IssueRecord>> {
    const scope = authorityScope(user);
    if (
      !(await this.models.Department.exists({
        _id: scope.departmentId,
        isActive: true,
      }))
    )
      throw missing();
    return {
      ...scope,
      assignedAuthorityId: user.id,
      wardId: {
        $in: (
          await this.models.Ward.find({
            _id: { $in: user.wardIds },
            isActive: true,
          }).select('_id')
        ).map((w) => w._id),
      },
    };
  }
  async staffIssue(publicId: string, user: UserDTO) {
    const issue = await this.models.Issue.findOne({
      publicId,
      ...(await this.staffFilter(user)),
    });
    if (!issue) throw missing();
    return issue;
  }
  isReporter(issue: IssueRecord, actor: Actor, token?: string) {
    if (
      actor.user?.role === 'CITIZEN' &&
      issue.reporterUserId?.toString() === actor.user.id
    )
      return true;
    return !!(
      token &&
      issue.guestTokenHash &&
      equalToken(hashToken(token), issue.guestTokenHash)
    );
  }
  async createIssue(
    input: z.infer<typeof createIssueSchema>,
    actor: Actor,
    key: string,
  ) {
    if (actor.user && actor.user.role !== 'CITIZEN')
      throw new AppError(
        403,
        'FORBIDDEN',
        'Use a citizen account to submit reports.',
      );
    if (!actor.user && !actor.guestId)
      throw new AppError(
        401,
        'UNAUTHENTICATED',
        'Sign in or start a guest report.',
      );
    const idempotencyOwner = actor.user?.id ?? actor.guestId!;
    const fingerprint = hashToken(JSON.stringify(input));
    const trackingToken = actor.guestToken
      ? createHmac('sha256', actor.guestToken)
          .update(`tracking:${key}`)
          .digest('hex')
      : undefined;
    const lookup = { idempotencyOwner, idempotencyKey: hashToken(key) };
    const replay = (issue: IssueRecord) => {
      if (issue.fingerprint !== fingerprint)
        throw new AppError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This retry key was already used for a different report.',
        );
      return {
        publicId: issue.publicId,
        ...(trackingToken ? { trackingToken } : {}),
      };
    };
    const existing = await this.models.Issue.findOne(lookup);
    if (existing) return replay(existing);
    try {
      return await this.connection.transaction(async (session) => {
        const mediaFilter = {
          _id: { $in: input.mediaIds },
          ...this.ownerFilter(actor),
          kind: 'BEFORE',
          status: 'READY',
          issueId: null,
        };
        if (
          (await this.models.Media.countDocuments(mediaFilter).session(
            session,
          )) !== input.mediaIds.length
        )
          throw new AppError(
            400,
            'INVALID_MEDIA',
            'Use ready images uploaded in your current reporting session.',
          );
        const [issue] = await this.models.Issue.create(
          [
            {
              ...input,
              publicId: `CQ-${randomBytes(6).toString('hex').toUpperCase()}`,
              reporterUserId: actor.user?.id ?? null,
              reporterMode: actor.user ? 'REGISTERED' : 'GUEST',
              guestTokenHash: trackingToken ? hashToken(trackingToken) : null,
              ...lookup,
              fingerprint,
            },
          ],
          { session },
        );
        if (!issue) throw new Error('Report insert failed');
        const attached = await this.models.Media.updateMany(
          mediaFilter,
          { $set: { issueId: issue._id, attachedAt: new Date() } },
          { session },
        );
        if (attached.modifiedCount !== input.mediaIds.length) throw conflict();
        await this.history(
          issue.id,
          null,
          'OPEN',
          actor,
          'Report submitted.',
          session,
        );
        await this.audit('ISSUE_CREATED', issue.id, actor, session);
        return replay(issue);
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        const saved = await this.models.Issue.findOne(lookup);
        if (saved) return replay(saved);
      }
      throw error;
    }
  }
  async summary(
    issue: IssueRecord,
    privateView = false,
  ): Promise<IssueSummary> {
    const [department, ward] = await Promise.all([
      issue.departmentId
        ? this.models.Department.findById(issue.departmentId).select('name')
        : null,
      issue.wardId
        ? this.models.Ward.findById(issue.wardId).select('name')
        : null,
    ]);
    return issueSummarySchema.parse({
      publicId: issue.publicId,
      title: issue.title,
      description: issue.description,
      category: issue.category,
      status: issue.status,
      location: {
        type: 'Point',
        coordinates: issue.location!.coordinates.map((n) =>
          privateView ? n : Math.round(n * 1000) / 1000,
        ),
      },
      submittedAt: issue.submittedAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
      version: issue.version,
      department: department
        ? { id: department.id, name: department.name }
        : null,
      ward: ward ? { id: ward.id, name: ward.name } : null,
      ageDays: Math.max(
        0,
        Math.floor((Date.now() - issue.submittedAt.getTime()) / 86400000),
      ),
      visibility: issue.visibility,
    });
  }
  async list(
    filter: QueryFilter<IssueRecord>,
    page: number,
    limit: number,
    privateView = false,
    sort: 'newest' | 'oldest' | 'updated' = 'newest',
  ) {
    const [rows, total] = await Promise.all([
      this.models.Issue.find(filter)
        .sort(
          sort === 'oldest'
            ? { submittedAt: 1, _id: 1 }
            : sort === 'updated'
              ? { updatedAt: -1, _id: -1 }
              : { submittedAt: -1, _id: -1 },
        )
        .skip((page - 1) * limit)
        .limit(limit),
      this.models.Issue.countDocuments(filter),
    ]);
    return {
      data: await Promise.all(
        rows.map((row) => this.summary(row, privateView)),
      ),
      meta: { page, limit, total },
    };
  }
  async detail(
    publicId: string,
    actor: Actor,
    requested: IssueDetail['access'],
    trackingToken?: string,
  ): Promise<IssueDetail> {
    const issue =
      requested === 'AUTHORITY' && actor.user
        ? await this.staffIssue(publicId, actor.user)
        : await this.models.Issue.findOne({ publicId });
    if (!issue) throw missing();
    if (requested === 'PUBLIC' && issue.visibility !== 'PUBLIC')
      throw missing();
    if (
      requested === 'REPORTER' &&
      !this.isReporter(issue, actor, trackingToken)
    )
      throw missing();
    if (requested === 'ADMIN' && actor.user?.role !== 'ADMIN') throw missing();
    const privateView = requested !== 'PUBLIC';
    const [history, media, notes] = await Promise.all([
      this.models.History.find({ issueId: issue._id }).sort({
        createdAt: 1,
        _id: 1,
      }),
      this.models.Media.find({ issueId: issue._id, status: 'READY' }).select(
        '_id kind',
      ),
      this.models.Note.find({
        issueId: issue._id,
        ...(!['AUTHORITY', 'ADMIN'].includes(requested)
          ? { visibility: 'PUBLIC' }
          : {}),
      }).sort({ createdAt: 1 }),
    ]);
    return issueDetailSchema.parse({
      data: {
        issue: await this.summary(issue),
        timeline: history.map((h) => ({
          id: h.id,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          publicNote: h.publicNote,
          actorType: h.actorType,
          createdAt: h.createdAt.toISOString(),
        })),
        media: media.map((m) => ({
          id: m.id,
          kind: m.kind,
          url: `/api/v1/media/${m.id}/content`,
        })),
        notes: notes.map((n) => ({
          id: n.id,
          text: n.text,
          visibility: n.visibility,
          createdAt: n.createdAt.toISOString(),
        })),
        access: requested,
        allowedTransitions:
          requested === 'AUTHORITY'
            ? [...nextStates[statusSchema.parse(issue.status)]]
            : [],
        canVerify:
          requested === 'REPORTER' && issue.status === 'FIXED_PENDING_CITIZEN',
        ...(privateView
          ? {
              privateLocation: {
                type: 'Point',
                coordinates: [...issue.location!.coordinates],
              },
              addressText: issue.addressText,
              assignedAuthorityId:
                issue.assignedAuthorityId?.toString() ?? null,
            }
          : {}),
      },
    }).data;
  }
}
