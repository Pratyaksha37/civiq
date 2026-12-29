'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { entityDTOSchema, type EntityDTO } from '@civiq/shared';
import { accountRequest } from '@/lib/account-api';
const catalogSchema = z.object({
  data: z.array(entityDTOSchema),
  meta: z.object({ total: z.number() }),
});
async function catalog(type: string) {
  const values: EntityDTO[] = [];
  for (let page = 1; page <= 20; page++) {
    const result = catalogSchema.parse(
      await accountRequest(`catalog/${type}?page=${page}&limit=100`),
    );
    values.push(...result.data);
    if (values.length >= result.meta.total) return values;
  }
  throw new Error(
    'Too many jurisdictions to display. Contact the administrator.',
  );
}
export function JurisdictionFilters({
  departmentId,
  wardId,
  onChange,
}: {
  departmentId: string;
  wardId: string;
  onChange: (departmentId: string, wardId: string) => void;
}) {
  const [departments, setDepartments] = useState<EntityDTO[]>([]);
  const [wards, setWards] = useState<EntityDTO[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all([catalog('departments'), catalog('wards')])
      .then(([d, w]) => {
        if (active) {
          setDepartments(d);
          setWards(w);
        }
      })
      .catch(() => {
        if (active)
          setError(
            'Jurisdiction filters are unavailable. Other filters still work.',
          );
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <label className="field">
        Department filter
        <select
          value={departmentId}
          onChange={(e) => onChange(e.target.value, wardId)}
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Ward filter
        <select
          value={wardId}
          onChange={(e) => onChange(departmentId, e.target.value)}
        >
          <option value="">All wards</option>
          {wards.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="status">{error}</p>}
    </>
  );
}
