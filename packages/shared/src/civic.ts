import { z } from 'zod';

const id = z.string().regex(/^[a-f\d]{24}$/i);
export const publicIdSchema = z.string().regex(/^CQ-[A-F0-9]{12}$/);
export const categories = [
  'ROADS',
  'WASTE',
  'STREETLIGHTS',
  'WATER',
  'PARKS',
  'OTHER',
] as const;
export const categorySchema = z.enum(categories);
export const categoryLabels: Record<(typeof categories)[number], string> = {
  ROADS: 'Roads & footpaths',
  WASTE: 'Waste & litter',
  STREETLIGHTS: 'Streetlights',
  WATER: 'Water & drainage',
  PARKS: 'Parks & public spaces',
  OTHER: 'Other public issue',
};
export const statuses = [
  'OPEN',
  'TRIAGED',
  'IN_PROGRESS',
  'INSPECTED',
  'FIXED_PENDING_CITIZEN',
  'CITIZEN_CONFIRMED',
  'REOPENED',
] as const;
export const statusSchema = z.enum(statuses);
export type IssueStatus = z.infer<typeof statusSchema>;
export const statusLabels: Record<IssueStatus, string> = {
  OPEN: 'Reported',
  TRIAGED: 'Assigned',
  IN_PROGRESS: 'In progress',
  INSPECTED: 'Inspected',
  FIXED_PENDING_CITIZEN: 'Ready to verify',
  CITIZEN_CONFIRMED: 'Citizen confirmed',
  REOPENED: 'Reopened',
};
export const pointSchema = z
  .object({
    type: z.literal('Point'),
    coordinates: z.tuple([
      z.number().min(-180).max(180),
      z.number().min(-90).max(90),
    ]),
  })
  .strict();
export const createIssueSchema = z
  .object({
    title: z.string().trim().min(5).max(140),
    description: z.string().trim().min(10).max(3000),
    category: categorySchema,
    location: pointSchema,
    addressText: z.string().trim().min(3).max(300),
    mediaIds: z
      .array(id)
      .min(1)
      .max(5)
      .refine((a) => new Set(a).size === a.length, 'Duplicate image reference'),
    consent: z.literal(true),
  })
  .strict();
export const uploadIntentSchema = z
  .object({
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(10 * 1024 * 1024),
    kind: z.enum(['BEFORE', 'AFTER']),
    issuePublicId: publicIdSchema.optional(),
  })
  .strict()
  .refine(
    (v) => v.kind !== 'AFTER' || !!v.issuePublicId,
    'An issue is required for repair evidence',
  );
export const transitionSchema = z
  .object({
    toStatus: statusSchema,
    publicNote: z.string().trim().max(2000).default(''),
    expectedVersion: z.number().int().min(0),
  })
  .strict();
export const verificationSchema = z
  .object({
    resolution: z.enum(['CONFIRMED', 'PARTIAL', 'REOPENED']),
    comment: z.string().trim().max(2000).default(''),
    rating: z.number().int().min(1).max(5).optional(),
    expectedVersion: z.number().int().min(0),
  })
  .strict()
  .refine(
    (v) => v.resolution === 'CONFIRMED' || v.comment.length >= 5,
    'Explain what still needs attention (at least 5 characters).',
  );
export const assignmentSchema = z
  .object({
    departmentId: id,
    wardId: id,
    authorityUserId: id,
    reason: z.string().trim().min(5).max(1000),
    expectedVersion: z.number().int().min(0),
  })
  .strict();
export const scopeSchema = z
  .object({
    departmentId: id,
    wardIds: z
      .array(id)
      .min(1)
      .max(100)
      .refine((a) => new Set(a).size === a.length),
  })
  .strict();
export const entitySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,30}$/),
    description: z.string().trim().max(500).default(''),
  })
  .strict();
export const entityPatchSchema = entitySchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0);
export const visibilitySchema = z
  .object({
    visibility: z.enum(['PUBLIC', 'HIDDEN']),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export const noteSchema = z
  .object({
    text: z.string().trim().min(3).max(2000),
    visibility: z.enum(['PUBLIC', 'INTERNAL']),
  })
  .strict();
export const entityDTOSchema = z.object({
  id,
  name: z.string(),
  code: z.string(),
  description: z.string(),
  isActive: z.boolean(),
});
export type EntityDTO = z.infer<typeof entityDTOSchema>;
export const issueSummarySchema = z.object({
  publicId: publicIdSchema,
  title: z.string(),
  description: z.string(),
  category: categorySchema,
  status: statusSchema,
  location: pointSchema,
  submittedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  version: z.number(),
  department: z.object({ id, name: z.string() }).nullable(),
  ward: z.object({ id, name: z.string() }).nullable(),
  ageDays: z.number(),
  visibility: z.enum(['PUBLIC', 'HIDDEN']),
});
export type IssueSummary = z.infer<typeof issueSummarySchema>;
export const issueListSchema = z.object({
  data: z.array(issueSummarySchema),
  meta: z.object({ page: z.number(), limit: z.number(), total: z.number() }),
});
export const issueDetailSchema = z.object({
  data: z.object({
    issue: issueSummarySchema,
    timeline: z.array(
      z.object({
        id,
        fromStatus: statusSchema.nullable(),
        toStatus: statusSchema,
        publicNote: z.string(),
        actorType: z.string(),
        createdAt: z.iso.datetime(),
      }),
    ),
    media: z.array(
      z.object({ id, kind: z.enum(['BEFORE', 'AFTER']), url: z.string() }),
    ),
    notes: z.array(
      z.object({
        id,
        text: z.string(),
        visibility: z.enum(['PUBLIC', 'INTERNAL']),
        createdAt: z.iso.datetime(),
      }),
    ),
    access: z.enum(['PUBLIC', 'REPORTER', 'AUTHORITY', 'ADMIN']),
    allowedTransitions: z.array(statusSchema),
    canVerify: z.boolean(),
    privateLocation: pointSchema.optional(),
    addressText: z.string().optional(),
    assignedAuthorityId: id.nullable().optional(),
  }),
});
export type IssueDetail = z.infer<typeof issueDetailSchema>['data'];
export const uploadResponseSchema = z.object({
  data: z.object({
    mediaId: id,
    uploadUrl: z.string(),
    uploadToken: z.string().optional(),
    expiresAt: z.iso.datetime(),
    storage: z.enum(['local', 's3']),
  }),
});
export const createdIssueSchema = z.object({
  data: z.object({
    publicId: publicIdSchema,
    trackingToken: z.string().optional(),
  }),
});
export const analyticsSchema = z.object({
  data: z.object({
    total: z.number(),
    active: z.number(),
    confirmed: z.number(),
    confirmedRate: z.number(),
    reopenedRate: z.number(),
    averageRating: z.number().nullable(),
    firstResponseHours: z.object({
      average: z.number().nullable(),
      median: z.number().nullable(),
      sampleSize: z.number(),
    }),
    fixHours: z.object({
      average: z.number().nullable(),
      median: z.number().nullable(),
      sampleSize: z.number(),
    }),
    byStatus: z.array(z.object({ status: statusSchema, count: z.number() })),
    trend: z.array(
      z.object({
        date: z.string(),
        submitted: z.number(),
        confirmed: z.number(),
      }),
    ),
    geography: z.array(z.object({ name: z.string(), count: z.number() })),
    hotspots: z.array(
      z.object({
        longitude: z.number(),
        latitude: z.number(),
        count: z.number(),
      }),
    ),
    window: z.object({
      from: z.iso.datetime(),
      to: z.iso.datetime(),
      timezone: z.literal('UTC'),
      sampleSize: z.number(),
    }),
    definitions: z.array(z.string()),
  }),
});
export type Analytics = z.infer<typeof analyticsSchema>['data'];
