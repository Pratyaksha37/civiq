'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { createAuthoritySchema, userSchema, type UserDTO } from '@civiq/shared';
import { accountRequest, AccountError, friendlyError } from '@/lib/account-api';

const listSchema = z.object({
  data: z.array(userSchema),
  meta: z.object({ page: z.number(), limit: z.number(), total: z.number() }),
});

export function StaffManagement({
  csrfToken,
  ownId,
}: {
  csrfToken: string;
  ownId: string;
}) {
  const [users, setUsers] = useState<UserDTO[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [selection, setSelection] = useState<UserDTO | null>(null);
  const load = useCallback(
    () =>
      accountRequest(`admin/users?page=${page}&limit=10`)
        .then((payload) => {
          const result = listSchema.parse(payload);
          setUsers(result.data);
          setTotal(result.meta.total);
        })
        .catch((failure: unknown) => {
          setError(friendlyError(failure, 'Unable to load users.'));
        })
        .finally(() => {
          setLoading(false);
        }),
    [page],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = createAuthoritySchema.safeParse(
      Object.fromEntries(new FormData(form)),
    );
    setError('');
    setMessage('');
    setFields({});
    if (!input.success) {
      setFields(
        Object.fromEntries(
          input.error.issues.map((issue) => [
            issue.path.join('.'),
            issue.message,
          ]),
        ),
      );
      setError(
        input.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join(' '),
      );
      return;
    }
    setPending(true);
    try {
      await accountRequest('admin/users', {
        method: 'POST',
        body: input.data,
        csrfToken,
      });
      form.reset();
      setMessage(
        'Authority account created. Assign its department and wards in the dashboard.',
      );
      await load();
    } catch (failure) {
      if (failure instanceof AccountError)
        setFields(
          Object.fromEntries(
            failure.details.map((detail) => [detail.path, detail.message]),
          ),
        );
      setError(friendlyError(failure, 'Unable to create the account.'));
    } finally {
      setPending(false);
    }
  }
  async function changeActive() {
    if (!selection) return;
    setPending(true);
    setError('');
    setMessage('');
    try {
      await accountRequest(`admin/users/${selection.id}`, {
        method: 'PATCH',
        body: { isActive: !selection.isActive },
        csrfToken,
      });
      setMessage('Account access updated. Existing sessions were revoked.');
      setSelection(null);
      await load();
    } catch (failure) {
      setError(friendlyError(failure, 'Unable to update access.'));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="staff-management" aria-labelledby="staff-title">
      <h2 id="staff-title">Account management</h2>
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
        <p role="status">Loading users…</p>
      ) : users.length === 0 ? (
        <p>No accounts to show.</p>
      ) : (
        <ul className="user-list">
          {users.map((user) => (
            <li key={user.id}>
              <div>
                <strong>{user.name}</strong>
                <p>{user.email}</p>
                <p>
                  {user.role.toLowerCase()} ·{' '}
                  {user.isActive ? 'Active' : 'Inactive'}
                </p>
              </div>
              {user.id !== ownId && user.role !== 'ADMIN' && (
                <button
                  className="text-button"
                  disabled={pending}
                  onClick={() => setSelection(user)}
                >
                  {user.isActive ? 'Deactivate' : 'Activate'}
                  <span className="sr-only"> {user.email}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="pagination">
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
          disabled={page * 10 >= total || loading}
          onClick={() => {
            setLoading(true);
            setPage(page + 1);
          }}
        >
          Next
        </button>
      </div>
      {selection && (
        <div
          className="notice confirmation"
          role="group"
          aria-label="Confirm account access change"
        >
          <h3>
            {selection.isActive ? 'Deactivate' : 'Activate'} {selection.name}?
          </h3>
          <p>
            This revokes existing sessions.{' '}
            {selection.isActive
              ? 'They will be unable to sign in until reactivated.'
              : 'They will be able to sign in again.'}
          </p>
          <div className="button-row">
            <button
              className="button"
              disabled={pending}
              onClick={changeActive}
            >
              Confirm change
            </button>
            <button
              className="text-button"
              disabled={pending}
              onClick={() => setSelection(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      <h3 className="create-title">Create authority account</h3>
      <p className="field-help">
        New staff accounts have no report access until a department and wards
        are assigned.
      </p>
      <form onSubmit={create} noValidate>
        <fieldset disabled={pending}>
          <legend className="sr-only">New authority account</legend>
          <div className="field">
            <label htmlFor="staff-name">Staff name</label>
            <input
              id="staff-name"
              name="name"
              required
              minLength={2}
              maxLength={100}
              autoComplete="off"
              aria-invalid={!!fields.name}
              aria-describedby={fields.name ? 'staff-name-error' : undefined}
            />
            {fields.name && (
              <p className="field-error" id="staff-name-error">
                {fields.name}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="staff-email">Staff email</label>
            <input
              id="staff-email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="off"
              aria-invalid={!!fields.email}
              aria-describedby={fields.email ? 'staff-email-error' : undefined}
            />
            {fields.email && (
              <p className="field-error" id="staff-email-error">
                {fields.email}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="staff-password">Initial password</label>
            <input
              id="staff-password"
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              aria-invalid={!!fields.password}
              aria-describedby={
                fields.password ? 'staff-password-error' : undefined
              }
            />
            {fields.password && (
              <p className="field-error" id="staff-password-error">
                {fields.password}
              </p>
            )}
          </div>
          <button className="button" disabled={pending} type="submit">
            {pending ? 'Please wait…' : 'Create authority account'}
          </button>
        </fieldset>
      </form>
    </section>
  );
}
