import { describe, expect, it } from 'vitest';
import {
  coordinatesSchema,
  objectIdSchema,
  paginationSchema,
} from '@civiq/shared';

describe('shared request validation', () => {
  it('keeps GeoJSON longitude before latitude', () => {
    expect(coordinatesSchema.parse([150, 30])).toEqual([150, 30]);
    expect(coordinatesSchema.safeParse([30, 150]).success).toBe(false);
  });
  it.each([
    [181, 0],
    [-181, 0],
    [0, 91],
    [0, -91],
    [NaN, 20],
    [Infinity, 0],
    [0],
    ['0', 0],
  ])('rejects invalid coordinates %j', (...value) => {
    expect(coordinatesSchema.safeParse(value).success).toBe(false);
  });
  it('defaults pagination and coerces URL query strings', () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(paginationSchema.parse({ page: '2', limit: '50' })).toEqual({
      page: 2,
      limit: 50,
    });
  });
  it.each([
    { page: 0 },
    { limit: 101 },
    { limit: -1 },
    { page: 'wrong' },
    { limit: 1.5 },
    { page: 10001 },
  ])('bounds pagination %j', (value) => {
    expect(paginationSchema.safeParse(value).success).toBe(false);
  });
  it('rejects objects and operators as IDs', () => {
    expect(objectIdSchema.safeParse({ $ne: null }).success).toBe(false);
    expect(objectIdSchema.safeParse('anything').success).toBe(false);
    expect(objectIdSchema.safeParse('507f1f77bcf86cd799439011').success).toBe(
      true,
    );
  });
});
