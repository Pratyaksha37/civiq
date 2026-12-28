import { z } from 'zod';
import { analyticsSchema, statuses } from '@civiq/shared';
import type { CivicService } from './service.js';

const metrics = z.array(
  z.object({
    average: z.number().nullable(),
    median: z.number().nullable(),
    sampleSize: z.number(),
  }),
);
const resultSchema = z.object({
  totals: z.array(
    z.object({
      total: z.number(),
      active: z.number(),
      confirmed: z.number(),
      reopened: z.number(),
    }),
  ),
  byStatus: z.array(z.object({ _id: z.string(), count: z.number() })),
  submitted: z.array(z.object({ _id: z.string(), count: z.number() })),
  confirmed: z.array(z.object({ _id: z.string(), count: z.number() })),
  response: metrics,
  fix: metrics,
  rating: z.array(z.object({ value: z.number().nullable() })),
  geography: z.array(z.object({ _id: z.string(), count: z.number() })),
  hotspots: z.array(
    z.object({
      _id: z.object({ longitude: z.number(), latitude: z.number() }),
      count: z.number(),
    }),
  ),
});

export async function analytics(
  civic: CivicService,
  from: Date,
  to: Date,
  departmentId?: string,
  wardId?: string,
) {
  const filter = {
    visibility: 'PUBLIC',
    submittedAt: { $gte: from, $lt: to },
    ...(departmentId
      ? {
          departmentId: civic.models.Department.schema
            .path('_id')
            .cast(departmentId),
        }
      : {}),
    ...(wardId
      ? { wardId: civic.models.Ward.schema.path('_id').cast(wardId) }
      : {}),
  };
  const duration = (field: string) => [
    { $match: { [field]: { $type: 'date' } } },
    {
      $project: {
        hours: {
          $divide: [{ $subtract: [`$${field}`, '$submittedAt'] }, 3600000],
        },
      },
    },
    {
      $group: {
        _id: null,
        average: { $avg: '$hours' },
        median: { $median: { input: '$hours', method: 'approximate' } },
        sampleSize: { $sum: 1 },
      },
    },
  ];
  const rows = await civic.models.Issue.aggregate([
    { $match: filter },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              active: {
                $sum: {
                  $cond: [{ $ne: ['$status', 'CITIZEN_CONFIRMED'] }, 1, 0],
                },
              },
              confirmed: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'CITIZEN_CONFIRMED'] }, 1, 0],
                },
              },
              reopened: {
                $sum: {
                  $cond: [
                    { $ne: [{ $ifNull: ['$reopenedAt', null] }, null] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        submitted: [
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$submittedAt',
                  timezone: 'UTC',
                },
              },
              count: { $sum: 1 },
            },
          },
        ],
        confirmed: [
          {
            $match: {
              status: 'CITIZEN_CONFIRMED',
              confirmedAt: { $gte: from, $lt: to },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$confirmedAt',
                  timezone: 'UTC',
                },
              },
              count: { $sum: 1 },
            },
          },
        ],
        response: duration('firstResponseAt'),
        fix: duration('fixedAt'),
        rating: [
          {
            $lookup: {
              from: civic.models.Feedback.collection.name,
              localField: '_id',
              foreignField: 'issueId',
              as: 'feedback',
            },
          },
          { $unwind: '$feedback' },
          {
            $match: {
              'feedback.active': true,
              'feedback.rating': { $type: 'number' },
            },
          },
          { $group: { _id: null, value: { $avg: '$feedback.rating' } } },
        ],
        geography: [
          {
            $lookup: {
              from: civic.models.Ward.collection.name,
              localField: 'wardId',
              foreignField: '_id',
              as: 'ward',
            },
          },
          {
            $group: {
              _id: {
                $ifNull: [{ $arrayElemAt: ['$ward.name', 0] }, 'Unassigned'],
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1 } },
          { $limit: 50 },
        ],
        hotspots: [
          {
            $group: {
              _id: {
                longitude: {
                  $round: [{ $arrayElemAt: ['$location.coordinates', 0] }, 2],
                },
                latitude: {
                  $round: [{ $arrayElemAt: ['$location.coordinates', 1] }, 2],
                },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1 } },
          { $limit: 500 },
        ],
      },
    },
  ]);
  const result = resultSchema.parse(rows[0]);
  const total = result.totals[0] ?? {
    total: 0,
    active: 0,
    confirmed: 0,
    reopened: 0,
  };
  const trend = [];
  const start = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
  );
  for (
    let date = start;
    date < to;
    date = new Date(date.getTime() + 86400000)
  ) {
    const day = date.toISOString().slice(0, 10);
    trend.push({
      date: day,
      submitted: result.submitted.find((x) => x._id === day)?.count ?? 0,
      confirmed: result.confirmed.find((x) => x._id === day)?.count ?? 0,
    });
  }
  return analyticsSchema.parse({
    data: {
      ...total,
      confirmedRate: total.total ? (total.confirmed / total.total) * 100 : 0,
      reopenedRate: total.total ? (total.reopened / total.total) * 100 : 0,
      averageRating: result.rating[0]?.value ?? null,
      firstResponseHours: result.response[0] ?? {
        average: null,
        median: null,
        sampleSize: 0,
      },
      fixHours: result.fix[0] ?? { average: null, median: null, sampleSize: 0 },
      byStatus: statuses.map((status) => ({
        status,
        count: result.byStatus.find((s) => s._id === status)?.count ?? 0,
      })),
      trend,
      geography: result.geography.map((g) => ({ name: g._id, count: g.count })),
      hotspots: result.hotspots.map((h) => ({ ...h._id, count: h.count })),
      window: {
        from: from.toISOString(),
        to: to.toISOString(),
        timezone: 'UTC',
        sampleSize: total.total,
      },
      definitions: [
        'Cohort: public reports submitted from the selected UTC start (inclusive) to end (exclusive). Hidden reports are excluded. Status values are current, not historical snapshots.',
        'Active reports include all states except citizen-confirmed, including repairs awaiting verification. Confirmed rate = current citizen-confirmed reports / cohort reports.',
        'Reopen rate = cohort reports ever reopened / cohort reports. Average rating uses the latest active feedback per issue with a rating; unrated reports are excluded.',
        'First response = first authority transition minus submission. Fix time = most recent authority fix minus submission. Each duration excludes reports without that event; median is the MongoDB approximate median.',
        'Trends show submissions and current-confirmation events within this cohort and date window. Hotspots group approximate coordinates to two decimals; they are report concentrations, not risk scores.',
      ],
    },
  }).data;
}
