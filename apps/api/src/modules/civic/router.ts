import express, { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  createIssueSchema,
  uploadIntentSchema,
  transitionSchema,
  verificationSchema,
  assignmentSchema,
  scopeSchema,
  entitySchema,
  entityPatchSchema,
  visibilitySchema,
  noteSchema,
  objectIdSchema,
  publicIdSchema,
  paginationSchema,
  categorySchema,
  statusSchema,
} from '@civiq/shared';
import {
  requireAuth,
  requireRole,
  requireCsrf,
  readSessionToken,
} from '../auth/access.js';
import { AppError } from '../../lib/errors.js';
import { isAllowedOrigin, type Environment } from '../../config.js';
import type { CivicService, Actor } from './service.js';
import { MediaService } from './media.js';
import {
  assignIssue,
  transitionIssue,
  verifyIssue,
  saveEntity,
  setScope,
  moderateIssue,
  addNote,
} from './workflow.js';
import { analytics } from './analytics.js';

const listQuery = paginationSchema.extend({
  category: categorySchema.optional(),
  status: statusSchema.optional(),
  departmentId: objectIdSchema.optional(),
  wardId: objectIdSchema.optional(),
  search: z.string().trim().max(100).optional(),
  minAgeDays: z.coerce.number().int().min(0).max(36500).optional(),
  sort: z.enum(['newest', 'oldest', 'updated']).default('newest'),
  unassigned: z.enum(['true', 'false']).optional(),
});
const limit = (max: number) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Too many attempts. Please try again later.',
        ),
      ),
  });

export function civicRouter(civic: CivicService, config: Environment) {
  const router = Router();
  const media = new MediaService(civic);
  const authenticated = requireAuth(
    civic.auth,
    config.NODE_ENV === 'production',
  );
  const admin = [authenticated, requireRole('ADMIN')];
  const staff = [authenticated, requireRole('AUTHORITY')];
  const actor = (req: Request): Actor => ({
    user: req.auth?.user ?? null,
    guestId: null,
  });
  const uploadingActor = async (req: Request) =>
    req.get('X-Guest-Token')
      ? civic.guestActor(req.get('X-Guest-Token')!)
      : req.auth
        ? actor(req)
        : civic.guestActor('');
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(async (req, _res, next) => {
    const token = readSessionToken(
      req.headers.cookie,
      config.NODE_ENV === 'production',
    );
    if (token) {
      try {
        req.auth = await civic.auth.authenticate(token);
      } catch (error) {
        if (!(error instanceof AppError && error.status === 401)) throw error;
      }
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (
        !isAllowedOrigin(config, req.get('Origin')) ||
        req.get('X-Civiq-Request') !== '1'
      )
        throw new AppError(
          403,
          'CSRF_REJECTED',
          'This request could not be verified.',
        );
      if (req.auth) return requireCsrf(req, _res, next);
    }
    next();
  });
  router.post('/guest-sessions', limit(20), async (_req, res) => {
    res.status(201).json({ data: await civic.guestSession() });
  });
  router.post('/media/upload-intents', limit(100), async (req, res) => {
    res.status(201).json({
      data: await media.intent(
        uploadIntentSchema.parse(req.body),
        await uploadingActor(req),
      ),
    });
  });
  router.put(
    '/media/:id/upload',
    limit(100),
    express.raw({
      type: ['image/jpeg', 'image/png', 'image/webp'],
      limit: '10mb',
    }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body))
        throw new AppError(
          415,
          'INVALID_MEDIA',
          'Send the image file as the request body.',
        );
      await media.upload(
        objectIdSchema.parse(req.params.id),
        z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(req.get('X-Upload-Token')),
        req.body,
      );
      res.status(204).end();
    },
  );
  router.post('/media/:id/complete', limit(100), async (req, res) => {
    res.json({
      data: await media.complete(
        objectIdSchema.parse(req.params.id),
        await uploadingActor(req),
      ),
    });
  });
  router.get('/media/:id/content', async (req, res) => {
    const content = await media.content(
      objectIdSchema.parse(req.params.id),
      actor(req),
      req.get('X-Issue-Token'),
    );
    res
      .set({
        'Content-Type': 'image/jpeg',
        'Content-Disposition': 'inline; filename="evidence.jpg"',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(content);
  });
  router.post('/issues', limit(30), async (req, res) => {
    const key = z
      .string()
      .regex(/^[a-zA-Z0-9_-]{16,128}$/)
      .parse(req.get('Idempotency-Key'));
    res.status(201).json({
      data: await civic.createIssue(
        createIssueSchema.parse(req.body),
        await uploadingActor(req),
        key,
      ),
    });
  });
  const filters = (req: Request) => {
    const query = listQuery.parse(req.query);
    const escaped = query.search?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return {
      query,
      filter: {
        ...(query.category ? { category: query.category } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.departmentId ? { departmentId: query.departmentId } : {}),
        ...(query.wardId ? { wardId: query.wardId } : {}),
        ...(query.minAgeDays !== undefined
          ? {
              submittedAt: {
                $lte: new Date(Date.now() - query.minAgeDays * 86400000),
              },
            }
          : {}),
        ...(escaped
          ? {
              $or: [
                { title: { $regex: escaped, $options: 'i' } },
                { description: { $regex: escaped, $options: 'i' } },
              ],
            }
          : {}),
      },
    };
  };
  router.get('/issues', async (req, res) => {
    const { query, filter } = filters(req);
    res.json(
      await civic.list(
        { ...filter, visibility: 'PUBLIC' },
        query.page,
        query.limit,
        false,
        query.sort,
      ),
    );
  });
  router.get(
    '/me/issues',
    authenticated,
    requireRole('CITIZEN'),
    async (req, res) => {
      const { query, filter } = filters(req);
      res.json(
        await civic.list(
          { ...filter, reporterUserId: req.auth!.user.id },
          query.page,
          query.limit,
          true,
          query.sort,
        ),
      );
    },
  );
  router.get('/issues/:publicId/track', limit(40), async (req, res) => {
    res.json({
      data: await civic.detail(
        publicIdSchema.parse(req.params.publicId),
        actor(req),
        'REPORTER',
        req.get('X-Issue-Token'),
      ),
    });
  });
  router.get('/issues/:publicId', async (req, res) => {
    res.json({
      data: await civic.detail(
        publicIdSchema.parse(req.params.publicId),
        actor(req),
        'PUBLIC',
      ),
    });
  });
  router.post('/issues/:publicId/verification', limit(30), async (req, res) => {
    await verifyIssue(
      civic,
      publicIdSchema.parse(req.params.publicId),
      verificationSchema.parse(req.body),
      actor(req),
      req.get('X-Issue-Token'),
    );
    res.json({ data: { message: 'Your verification has been recorded.' } });
  });
  router.get('/authority/issues', ...staff, async (req, res) => {
    const { query, filter } = filters(req);
    res.json(
      await civic.list(
        { ...filter, ...(await civic.staffFilter(req.auth!.user)) },
        query.page,
        query.limit,
        true,
        query.sort,
      ),
    );
  });
  router.get('/authority/issues/:publicId', ...staff, async (req, res) => {
    res.json({
      data: await civic.detail(
        publicIdSchema.parse(req.params.publicId),
        actor(req),
        'AUTHORITY',
      ),
    });
  });
  router.post(
    '/authority/issues/:publicId/transitions',
    ...staff,
    async (req, res) => {
      await transitionIssue(
        civic,
        publicIdSchema.parse(req.params.publicId),
        transitionSchema.parse(req.body),
        actor(req),
      );
      res.json({ data: { message: 'Status updated.' } });
    },
  );
  router.post(
    '/authority/issues/:publicId/notes',
    ...staff,
    async (req, res) => {
      await addNote(
        civic,
        publicIdSchema.parse(req.params.publicId),
        noteSchema.parse(req.body),
        actor(req),
      );
      res.status(201).json({ data: { message: 'Note added.' } });
    },
  );
  router.get('/admin/issues', ...admin, async (req, res) => {
    const { query, filter } = filters(req);
    res.json(
      await civic.list(
        {
          ...filter,
          ...(query.unassigned === 'true' ? { assignedAuthorityId: null } : {}),
        },
        query.page,
        query.limit,
        true,
        query.sort,
      ),
    );
  });
  router.get('/admin/issues/:publicId', ...admin, async (req, res) => {
    res.json({
      data: await civic.detail(
        publicIdSchema.parse(req.params.publicId),
        actor(req),
        'ADMIN',
      ),
    });
  });
  router.post(
    '/admin/issues/:publicId/assignments',
    ...admin,
    async (req, res) => {
      await assignIssue(
        civic,
        publicIdSchema.parse(req.params.publicId),
        assignmentSchema.parse(req.body),
        actor(req),
      );
      res.json({ data: { message: 'Assignment updated.' } });
    },
  );
  router.patch(
    '/admin/issues/:publicId/visibility',
    ...admin,
    async (req, res) => {
      await moderateIssue(
        civic,
        publicIdSchema.parse(req.params.publicId),
        visibilitySchema.parse(req.body),
        actor(req),
      );
      res.json({ data: { message: 'Visibility updated.' } });
    },
  );
  router.post('/admin/issues/:publicId/notes', ...admin, async (req, res) => {
    await addNote(
      civic,
      publicIdSchema.parse(req.params.publicId),
      noteSchema.parse(req.body),
      actor(req),
    );
    res.status(201).json({ data: { message: 'Note added.' } });
  });
  router.patch('/admin/users/:id/scope', ...admin, async (req, res) => {
    await setScope(
      civic,
      objectIdSchema.parse(req.params.id),
      scopeSchema.parse(req.body),
      actor(req),
    );
    res.json({
      data: { message: 'Scope updated. The staff member must sign in again.' },
    });
  });
  for (const type of ['departments', 'wards'] as const) {
    router.get(`/catalog/${type}`, async (req, res) => {
      const { page, limit } = paginationSchema.parse(req.query);
      const model =
        type === 'departments' ? civic.models.Department : civic.models.Ward;
      const [rows, total] = await Promise.all([
        model
          .find({ isActive: true })
          .sort({ name: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit),
        model.countDocuments({ isActive: true }),
      ]);
      res.json({
        data: rows.map((e) => ({
          id: e.id,
          name: e.name,
          code: e.code,
          description: e.description,
          isActive: e.isActive,
        })),
        meta: { page, limit, total },
      });
    });

    router.get(`/admin/${type}`, ...admin, async (req, res) => {
      const { page, limit } = paginationSchema.parse(req.query);
      const model =
        type === 'departments' ? civic.models.Department : civic.models.Ward;
      const [rows, total] = await Promise.all([
        model
          .find()
          .sort({ name: 1 })
          .skip((page - 1) * limit)
          .limit(limit),
        model.countDocuments(),
      ]);
      res.json({
        data: rows.map((e) => ({
          id: e.id,
          name: e.name,
          code: e.code,
          description: e.description,
          isActive: e.isActive,
        })),
        meta: { page, limit, total },
      });
    });
    router.post(`/admin/${type}`, ...admin, async (req, res) => {
      res.status(201).json({
        data: await saveEntity(
          civic,
          type,
          entitySchema.parse(req.body),
          actor(req),
        ),
      });
    });
    router.patch(`/admin/${type}/:id`, ...admin, async (req, res) => {
      res.json({
        data: await saveEntity(
          civic,
          type,
          entityPatchSchema.parse(req.body),
          actor(req),
          objectIdSchema.parse(req.params.id),
        ),
      });
    });
  }
  router.get('/admin/audit-events', ...admin, async (req, res) => {
    const { page, limit } = paginationSchema.parse(req.query);
    const action = z.string().max(100).optional().parse(req.query.action);
    const filter = action ? { action } : {};
    const [rows, total] = await Promise.all([
      civic.auth.models.AuditEvent.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      civic.auth.models.AuditEvent.countDocuments(filter),
    ]);
    res.json({
      data: rows.map((e) => ({
        id: e.id,
        action: e.action,
        actorType: e.actorType,
        resourceType: e.resourceType,
        resourceId: e.resourceId.toString(),
        reason: e.reason,
        createdAt: e.createdAt.toISOString(),
      })),
      meta: { page, limit, total },
    });
  });
  for (const name of ['overview', 'trends', 'geography'])
    router.get(`/admin/analytics/${name}`, ...admin, async (req, res) => {
      const query = z
        .object({
          from: z.iso.datetime().optional(),
          to: z.iso.datetime().optional(),
          departmentId: objectIdSchema.optional(),
          wardId: objectIdSchema.optional(),
        })
        .parse(req.query);
      const to = query.to ? new Date(query.to) : new Date();
      const from = query.from
        ? new Date(query.from)
        : new Date(to.getTime() - 30 * 86400000);
      if (to <= from || to.getTime() - from.getTime() > 366 * 86400000)
        throw new AppError(
          400,
          'INVALID_DATE_WINDOW',
          'Choose a window between one moment and 366 days.',
        );
      res.json({
        data: await analytics(
          civic,
          from,
          to,
          query.departmentId,
          query.wardId,
        ),
      });
    });
  router.get('/geo/issues', async (req, res) => {
    const bbox = z
      .string()
      .max(120)
      .transform((s) => s.split(',').map(Number))
      .pipe(
        z.tuple([
          z.number().min(-180).max(180),
          z.number().min(-90).max(90),
          z.number().min(-180).max(180),
          z.number().min(-90).max(90),
        ]),
      )
      .refine((a) => a[0] < a[2] && a[1] < a[3])
      .parse(req.query.bbox);
    const { filter } = filters(req);
    const [west, south, east, north] = bbox;
    const result = await civic.list(
      {
        ...filter,
        visibility: 'PUBLIC',
        location: {
          $geoWithin: {
            $geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [west, south],
                  [east, south],
                  [east, north],
                  [west, north],
                  [west, south],
                ],
              ],
            },
          },
        },
      },
      1,
      500,
    );
    res.json(result);
  });
  router.get('/geo/hotspots', async (_req, res) => {
    const to = new Date();
    const data = await analytics(
      civic,
      new Date(to.getTime() - 30 * 86400000),
      to,
    );
    res.json({
      data: data.hotspots,
      meta: {
        from: data.window.from,
        to: data.window.to,
        precision: 'Coordinates rounded to 0.01 degrees',
        limit: 500,
      },
    });
  });
  return router;
}
