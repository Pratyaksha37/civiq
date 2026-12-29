'use client';
import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import {
  entitySchema,
  entityPatchSchema,
  entityDTOSchema,
  scopeSchema,
  userSchema,
  type EntityDTO,
} from '@civiq/shared';
import {
  accountRequest,
  accountOptions,
  friendlyError,
} from '@/lib/account-api';
import { ActionForm } from './action-form';

const entityList = z.object({
  data: z.array(entityDTOSchema),
  meta: z.object({ total: z.number() }),
});
export function JurisdictionManagement({
  type,
  csrfToken,
}: {
  type: 'departments' | 'wards';
  csrfToken: string;
}) {
  const [rows, setRows] = useState<EntityDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<EntityDTO | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    () =>
      accountRequest(`admin/${type}?page=${page}&limit=20`)
        .then((value) => {
          const parsed = entityList.parse(value);
          setRows(parsed.data);
          setTotal(parsed.meta.total);
          setError('');
        })
        .catch((failure: unknown) =>
          setError(friendlyError(failure, 'Unable to load jurisdiction.')),
        )
        .finally(() => setLoading(false)),
    [type, page],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="panel">
      <h2>{type === 'departments' ? 'Departments' : 'Wards'}</h2>
      <p>
        {type === 'wards'
          ? 'Set up real pilot wards manually. No geographic boundaries are fabricated; reports are assigned by administrators.'
          : 'Create the departments responsible for public issues.'}
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {loading ? (
        <p role="status">Loading…</p>
      ) : (
        <ul className="management-list">
          {!rows.length && !error && (
            <li className="management-empty">
              {type === 'departments'
                ? 'No departments yet. Add the first one below, for example Roads or Waste.'
                : 'No wards yet. Add the first one below.'}
            </li>
          )}
          {rows.map((row) => (
            <li key={row.id}>
              <div>
                <strong>{row.name}</strong>
                <p>
                  {row.code} · {row.isActive ? 'Active' : 'Inactive'}
                </p>
                <p>{row.description}</p>
              </div>
              <button
                className="text-button"
                onClick={() => {
                  setEditing(row);
                  setMessage('');
                }}
              >
                Edit {row.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {total > 20 && (
        <nav className="pagination" aria-label={`${type} pages`}>
          <button
            className="text-button"
            disabled={page === 1 || loading}
            onClick={() => {
              setLoading(true);
              setPage(page - 1);
            }}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            className="text-button"
            disabled={page * 20 >= total || loading}
            onClick={() => {
              setLoading(true);
              setPage(page + 1);
            }}
          >
            Next
          </button>
        </nav>
      )}
      <h3>
        {editing
          ? `Edit ${editing.name}`
          : `Create ${type === 'departments' ? 'department' : 'ward'}`}
      </h3>
      <ActionForm
        key={editing?.id ?? 'new'}
        path={`admin/${type}${editing ? `/${editing.id}` : ''}`}
        method={editing ? 'PATCH' : 'POST'}
        csrfToken={csrfToken}
        label={
          editing
            ? 'Save jurisdiction changes'
            : type === 'departments'
              ? 'Create department'
              : 'Create ward'
        }
        onSuccess={async () => {
          setMessage('Jurisdiction saved.');
          setEditing(null);
          await load();
        }}
        build={(data) =>
          editing
            ? entityPatchSchema.parse({
                name: data.get('name'),
                code: data.get('code'),
                description: data.get('description'),
                isActive: data.get('isActive') === 'on',
              })
            : entitySchema.parse({
                name: data.get('name'),
                code: data.get('code'),
                description: data.get('description'),
              })
        }
      >
        <div className="field">
          <label htmlFor={`${type}-name`}>Name</label>
          <input
            id={`${type}-name`}
            name="name"
            required
            minLength={2}
            maxLength={100}
            defaultValue={editing?.name ?? ''}
          />
        </div>
        <div className="field">
          <label htmlFor={`${type}-code`}>Code</label>
          <input
            id={`${type}-code`}
            name="code"
            required
            minLength={2}
            maxLength={30}
            defaultValue={editing?.code ?? ''}
          />
        </div>
        <div className="field">
          <label htmlFor={`${type}-description`}>Description</label>
          <textarea
            id={`${type}-description`}
            name="description"
            rows={2}
            maxLength={500}
            defaultValue={editing?.description ?? ''}
          />
        </div>
        {editing && (
          <label className="checkbox-label">
            <input
              name="isActive"
              type="checkbox"
              defaultChecked={editing.isActive}
            />{' '}
            Active
          </label>
        )}
      </ActionForm>
      {editing && (
        <button className="text-button" onClick={() => setEditing(null)}>
          Cancel editing
        </button>
      )}
    </section>
  );
}
export function ScopeManagement({ csrfToken }: { csrfToken: string }) {
  const [departments, setDepartments] = useState<EntityDTO[]>([]);
  const [wards, setWards] = useState<EntityDTO[]>([]);
  const [users, setUsers] = useState<z.infer<typeof userSchema>[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    () =>
      Promise.all([
        accountOptions('admin/departments', entityList.parse),
        accountOptions('admin/wards', entityList.parse),
        accountOptions(
          'admin/users',
          z.object({ data: z.array(userSchema) }).parse,
        ),
      ])
        .then(([d, w, u]) => {
          setError('');
          // accountOptions already validated each page and merged the rows.
          setDepartments(d.data.filter((e) => e.isActive));
          setWards(w.data.filter((e) => e.isActive));
          setUsers(u.data.filter((e) => e.role === 'AUTHORITY' && e.isActive));
        })
        .catch((failure: unknown) =>
          setError(friendlyError(failure, 'Scope setup unavailable.')),
        )
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="panel">
      <h2>Authority jurisdiction</h2>
      <p>
        Changing jurisdiction revokes the staff member’s sessions. Reassign
        active reports that fall outside the new jurisdiction first.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {loading ? (
        <p role="status">Loading staff and jurisdiction…</p>
      ) : !error && (!users.length || !departments.length || !wards.length) ? (
        <div className="notice">
          <h3>Before you can assign jurisdiction</h3>
          <ul>
            {!departments.length && (
              <li>Create at least one department in the Jurisdiction tab.</li>
            )}
            {!wards.length && (
              <li>Create at least one ward in the Jurisdiction tab.</li>
            )}
            {!users.length && (
              <li>Create an active authority account in Staff above.</li>
            )}
          </ul>
        </div>
      ) : null}
      <ScopeForm
        users={users}
        departments={departments}
        wards={wards}
        csrfToken={csrfToken}
        onSuccess={async () => {
          setMessage(
            'Jurisdiction saved. The staff member must sign in again.',
          );
          await load();
        }}
      />
    </section>
  );
}
function ScopeForm({
  users,
  departments,
  wards,
  csrfToken,
  onSuccess,
}: {
  users: z.infer<typeof userSchema>[];
  departments: EntityDTO[];
  wards: EntityDTO[];
  csrfToken: string;
  onSuccess: () => Promise<void>;
}) {
  const [selectedUser, setSelectedUser] = useState('');
  const user = users.find((u) => u.id === selectedUser);
  return (
    <>
      <div className="field">
        <label htmlFor="scope-user">Authority account</label>
        <select
          id="scope-user"
          value={selectedUser}
          onChange={(e) => setSelectedUser(e.target.value)}
        >
          <option value="">Choose staff member</option>
          {users.map((u) => (
            <option value={u.id} key={u.id}>
              {u.name} ({u.email})
            </option>
          ))}
        </select>
      </div>
      {user && (
        <ActionForm
          key={`${user.id}:${user.departmentId}:${user.wardIds.join(',')}`}
          path={`admin/users/${user.id}/scope`}
          method="PATCH"
          csrfToken={csrfToken}
          label="Save authority jurisdiction"
          onSuccess={onSuccess}
          disabled={!departments.length || !wards.length}
          build={(data) =>
            scopeSchema.parse({
              departmentId: data.get('departmentId'),
              wardIds: data.getAll('wardIds'),
            })
          }
        >
          <div className="field">
            <label htmlFor="scope-department">Department</label>
            <select
              id="scope-department"
              name="departmentId"
              defaultValue={user.departmentId ?? ''}
              required
            >
              <option value="" disabled>
                Choose department
              </option>
              {departments.map((d) => (
                <option value={d.id} key={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="ward-options">
            <legend>Assigned wards</legend>
            {wards.map((w) => (
              <label className="checkbox-label" key={w.id}>
                <input
                  type="checkbox"
                  name="wardIds"
                  value={w.id}
                  defaultChecked={user.wardIds.includes(w.id)}
                />
                {w.name}
              </label>
            ))}
          </fieldset>
        </ActionForm>
      )}
      {(!departments.length || !wards.length || !users.length) && (
        <p className="field-help">
          Create a department, ward and active authority account before
          assigning jurisdiction.
        </p>
      )}
    </>
  );
}
const auditSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      actorType: z.string(),
      resourceType: z.string(),
      resourceId: z.string(),
      reason: z.string().optional(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number() }),
});
export function AuditPanel() {
  const [data, setData] = useState<z.infer<typeof auditSchema> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  useEffect(() => {
    accountRequest(`admin/audit-events?page=${page}&limit=20`)
      .then((value) => {
        setData(auditSchema.parse(value));
        setError('');
      })
      .catch((failure: unknown) =>
        setError(friendlyError(failure, 'Audit unavailable.')),
      );
  }, [page]);
  return (
    <section className="panel">
      <h2>Audit trail</h2>
      <p>
        Administrative actions and report changes are retained. Ordinary UI
        actions cannot edit or delete these records.
      </p>
      {error && <p role="alert">{error}</p>}
      {!data ? (
        !error && <p role="status">Loading audit…</p>
      ) : !data.data.length ? (
        <p className="field-help">No events recorded yet.</p>
      ) : (
        <>
          <div className="table-scroll">
            <table>
              <caption>Audit events, newest first</caption>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Resource</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.createdAt).toLocaleString()}</td>
                    <td>{row.action}</td>
                    <td>{row.actorType}</td>
                    <td>
                      {row.resourceType} {row.resourceId}
                    </td>
                    <td>{row.reason || 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.meta.total > 20 && (
            <nav className="pagination" aria-label="Audit pages">
              <button
                className="text-button"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>Page {page}</span>
              <button
                className="text-button"
                disabled={page * 20 >= data.meta.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
