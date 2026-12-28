import { describe, expect, it } from 'vitest';
import {
  authorityScope,
  requireOwner,
  sessionCookieName,
} from '../../apps/api/src/modules/auth/access.js';
import type { UserDTO } from '@civiq/shared';

const user: UserDTO = {
  id: '507f1f77bcf86cd799439011',
  name: 'Test Staff',
  email: 'staff@example.test',
  role: 'AUTHORITY',
  isActive: true,
  departmentId: '507f1f77bcf86cd799439012',
  wardIds: ['507f1f77bcf86cd799439013'],
};

describe('resource access boundaries', () => {
  it('requires department AND ward scope in the database filter', () => {
    const scope = authorityScope(user);
    expect(scope).toEqual({
      departmentId: user.departmentId,
      wardId: { $in: user.wardIds },
    });
    const records = [
      { departmentId: user.departmentId, wardId: user.wardIds[0] },
      { departmentId: 'other', wardId: user.wardIds[0] },
      { departmentId: user.departmentId, wardId: 'other' },
    ];
    expect(
      records.filter(
        (record) =>
          record.departmentId === scope.departmentId &&
          scope.wardId.$in.includes(record.wardId!),
      ),
    ).toHaveLength(1);
  });
  it.each([
    { departmentId: null },
    { wardIds: [] },
    { role: 'CITIZEN' as const },
    { role: 'ADMIN' as const },
    { isActive: false },
  ])('fails closed for missing or inappropriate scope %j', (change) => {
    expect(() => authorityScope({ ...user, ...change })).toThrow();
  });
  it('requires an active citizen to own the exact report', () => {
    const citizen = { ...user, role: 'CITIZEN' as const };
    expect(() => requireOwner(citizen, citizen.id)).not.toThrow();
    expect(() => requireOwner(citizen, 'other')).toThrow();
    expect(() => requireOwner(citizen, null)).toThrow();
    expect(() => requireOwner(user, user.id)).toThrow();
    expect(() =>
      requireOwner({ ...citizen, isActive: false }, citizen.id),
    ).toThrow();
  });
  it('uses a host-prefixed production session cookie', () => {
    expect(sessionCookieName(true)).toBe('__Host-civiq_session');
    expect(sessionCookieName(false)).toBe('civiq_session');
  });
});
