'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { SessionResponse } from '@civiq/shared';
import {
  currentSession,
  accountRequest,
  AccountError,
  friendlyError,
} from '@/lib/account-api';
import { SignOutIcon } from '@phosphor-icons/react';

export function AccountPanel() {
  const [session, setSession] = useState<SessionResponse['data'] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const router = useRouter();
  const load = useCallback(
    () =>
      currentSession()
        .then((result) => {
          setSession(result);
          setSignedOut(false);
        })
        .catch((failure: unknown) => {
          setSession(null);
          if (failure instanceof AccountError && failure.status === 401)
            setSignedOut(true);
          else setError(friendlyError(failure, 'Unable to load your account.'));
        })
        .finally(() => {
          setLoading(false);
        }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function logout() {
    if (!session) return;
    setPending(true);
    setError('');
    try {
      await accountRequest('auth/logout', {
        method: 'POST',
        body: {},
        csrfToken: session.csrfToken,
      });
      setSession(null);
      router.replace('/sign-in');
      router.refresh();
    } catch (failure) {
      setError(friendlyError(failure, 'Sign out failed. Please try again.'));
    } finally {
      setPending(false);
    }
  }
  if (loading)
    return (
      <section aria-busy="true">
        <h1>Your account</h1>
        <p role="status">Loading your account…</p>
      </section>
    );
  if (signedOut && !session)
    return (
      <section>
        <h1>Sign in to continue</h1>
        <p>Your session is missing or has expired.</p>
        <Link className="button" href="/sign-in">
          Sign in
        </Link>
      </section>
    );
  if (!session)
    return (
      <section>
        <h1>Account unavailable</h1>
        <p role="alert">{error}</p>
        <button
          className="button"
          onClick={() => {
            setLoading(true);
            setError('');
            void load();
          }}
        >
          Try again
        </button>
      </section>
    );
  const { user } = session;
  return (
    <section className="account-panel">
      <div className="account-heading">
        <div>
          <h1>Your account</h1>
          <p className="form-intro">Welcome, {user.name}.</p>
        </div>
        <span className="role-label">
          {
            {
              CITIZEN: 'Citizen',
              AUTHORITY: 'Authority staff',
              ADMIN: 'Administrator',
            }[user.role]
          }
        </span>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <dl className="account-details">
        <div>
          <dt>Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt>Access</dt>
          <dd>
            {
              {
                CITIZEN: 'Citizen',
                AUTHORITY: 'Authority staff',
                ADMIN: 'Administrator',
              }[user.role]
            }
          </dd>
        </div>
      </dl>
      <button
        className="button button-outline"
        onClick={logout}
        disabled={pending}
      >
        <SignOutIcon size={18} aria-hidden="true" />
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
      {user.role === 'CITIZEN' && (
        <aside className="notice account-notice">
          <h2>Your reports</h2>
          <p>
            Report an issue, follow updates and verify repairs from your
            dashboard.
          </p>
          <div className="button-row">
            <Link className="button button-lime" href="/report">
              Report an issue
            </Link>
            <Link className="text-button" href="/dashboard">
              View your reports
            </Link>
          </div>
        </aside>
      )}
      {user.role === 'AUTHORITY' && (
        <aside className="notice account-notice">
          <h2>Your authority access</h2>
          <p>
            {user.departmentId && user.wardIds.length
              ? 'Your department and ward scope is assigned.'
              : 'No department or ward is assigned yet. An administrator must assign your jurisdiction before you can access reports.'}{' '}
            Use your dashboard to view assigned reports and record progress.
          </p>
          <Link className="button button-lime" href="/dashboard">
            Open work queue
          </Link>
        </aside>
      )}
      {user.role === 'ADMIN' && (
        <>
          {/* Staff tools live in one place, the dashboard, so they cannot
              drift apart. */}
          <div className="account-notice">
            <p>
              Manage reports, jurisdiction and staff from the admin dashboard.
            </p>
            <div className="button-row">
              <Link className="button button-lime" href="/dashboard">
                Open admin dashboard
              </Link>
              <Link
                className="button button-outline"
                href="/dashboard?tab=staff"
              >
                Manage staff
              </Link>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
