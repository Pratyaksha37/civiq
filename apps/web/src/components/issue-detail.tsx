'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  issueDetailSchema,
  categoryLabels,
  statusLabels,
  type IssueDetail as Detail,
} from '@civiq/shared';
import { accountRequest, AccountError, friendlyError } from '@/lib/account-api';
import { useAccount } from '@/lib/use-account';
import { StatusBadge } from './issue-list';
import { EvidenceGallery } from './evidence-gallery';
import { IssueActions } from './issue-actions';
import { IssueMap } from './issue-map';

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};
const snapshot = () =>
  new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';

function stageDuration(hours: number) {
  if (hours < 1) return 'Less than an hour';
  if (hours < 48) {
    const rounded = Math.round(hours);
    return `${rounded} ${rounded === 1 ? 'hour' : 'hours'}`;
  }
  const days = Math.round(hours / 24);
  return `${days} days`;
}
export function IssueDetail({ publicId }: { publicId: string }) {
  const { session, loading: accountLoading } = useAccount();
  const hash = useSyncExternalStore(subscribe, snapshot, () => '');
  const [manual, setManual] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const token = manual || hash;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const load = useCallback(() => {
    if (accountLoading) return Promise.resolve();
    const get = async () => {
      let result: unknown;
      if (session?.user.role === 'ADMIN')
        result = await accountRequest(`admin/issues/${publicId}`);
      else if (session?.user.role === 'AUTHORITY') {
        try {
          result = await accountRequest(`authority/issues/${publicId}`);
        } catch (failure) {
          if (!(failure instanceof AccountError && failure.status === 404))
            throw failure;
          result = await accountRequest(`issues/${publicId}`);
        }
      } else if (token || session?.user.role === 'CITIZEN') {
        try {
          result = await accountRequest(
            `issues/${publicId}/track`,
            token ? { issueToken: token } : {},
          );
        } catch (failure) {
          if (
            token ||
            !(
              failure instanceof AccountError &&
              [401, 404].includes(failure.status)
            )
          )
            throw failure;
          result = await accountRequest(`issues/${publicId}`);
        }
      } else result = await accountRequest(`issues/${publicId}`);
      return issueDetailSchema.parse(result).data;
    };
    return get()
      .then((value) => {
        setLoadedAt(Date.now());
        setDetail(value);
        setError('');
      })
      .catch((failure: unknown) => {
        setDetail(null);
        setError(friendlyError(failure, 'Unable to load the report.'));
      })
      .finally(() => setLoading(false));
  }, [accountLoading, session?.user.role, publicId, token]);
  useEffect(() => {
    void load();
  }, [load]);
  const unlock = (
    <form
      className="private-key-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^[a-f0-9]{64}$/.test(tokenInput.trim())) {
          setError('Enter your 64-character private tracking key.');
          return;
        }
        setLoading(true);
        setManual(tokenInput.trim());
        if (tokenInput.trim() === token) void load();
      }}
    >
      <div className="field">
        <label htmlFor="tracking-key">Private guest tracking key</label>
        <input
          type="password"
          id="tracking-key"
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          autoComplete="off"
        />
      </div>
      <button className="button button-outline" type="submit">
        Unlock private tracking
      </button>
    </form>
  );
  if (loading)
    return (
      <section className="loading-state" aria-busy="true">
        <h1>Loading report…</h1>
      </section>
    );
  if (!detail)
    return (
      <section className="panel">
        <h1>Report unavailable</h1>
        <p role="alert">{error}</p>
        <button
          className="text-button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
        >
          Try again
        </button>
        {/* A private or hidden report is not public, but its reporter can
            still open it with their tracking key. */}
        {/^CQ-[A-F0-9]{12}$/.test(publicId) && unlock}
        <Link href="/issues">Browse public reports</Link>
      </section>
    );
  const issue = detail.issue;
  return (
    <article>
      <div className="page-heading">
        <div className="issue-heading-meta">
          <span>{issue.publicId}</span>
          <StatusBadge status={issue.status} />
        </div>
        <h1>{issue.title}</h1>
        <p>
          {categoryLabels[issue.category]} · {issue.ageDays}{' '}
          {issue.ageDays === 1 ? 'day' : 'days'} old ·{' '}
          {issue.ward?.name ?? 'Awaiting ward assignment'}
        </p>
      </div>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <div className="detail-grid">
        <div className="detail-content">
          <section className="panel">
            <h2>About this report</h2>
            <p className="preserve-lines">{issue.description}</p>
            <dl className="report-facts">
              <div>
                <dt>Department</dt>
                <dd>{issue.department?.name ?? 'Waiting for triage'}</dd>
              </div>
              <div>
                <dt>Reported</dt>
                <dd>
                  <time dateTime={issue.submittedAt}>
                    {new Date(issue.submittedAt).toLocaleString()}
                  </time>
                </dd>
              </div>
              <div>
                <dt>Visibility</dt>
                <dd>
                  {issue.visibility === 'PUBLIC'
                    ? 'Public'
                    : 'Hidden from public view'}
                </dd>
              </div>
            </dl>
            {detail.addressText && (
              <p>
                <strong>Operational location:</strong> {detail.addressText}
              </p>
            )}
            <p className="field-help">
              {detail.privateLocation
                ? 'Exact location (authorized view)'
                : 'Approximate public location'}
              : longitude{' '}
              {(detail.privateLocation ?? issue.location).coordinates[0]},
              latitude{' '}
              {(detail.privateLocation ?? issue.location).coordinates[1]}
            </p>
            <button
              className="text-button"
              onClick={() => setMapOpen(!mapOpen)}
            >
              {mapOpen ? 'Hide location map' : 'Show location map'}
            </button>
            {mapOpen && (
              <IssueMap
                points={[
                  {
                    ...issue,
                    location: detail.privateLocation ?? issue.location,
                  },
                ]}
              />
            )}
          </section>
          <section className="panel">
            <h2>Before and after evidence</h2>
            <p className="field-help">
              Select a photo to view it full size. Uploaded images are validated
              and stripped of metadata.
            </p>
            <EvidenceGallery
              media={detail.media}
              {...(token ? { token } : {})}
            />
          </section>
          <section className="panel">
            <h2>Progress history</h2>
            <p className="field-help">
              Every status change is recorded. Times are shown in your browser’s
              local timezone.
            </p>
            <ol className="timeline">
              {detail.timeline.map((event, index) => {
                const next = detail.timeline[index + 1];
                const hours = Math.max(
                  0,
                  ((next ? new Date(next.createdAt).getTime() : loadedAt) -
                    new Date(event.createdAt).getTime()) /
                    3600000,
                );
                return (
                  <li key={event.id}>
                    <div className="timeline-node" aria-hidden="true" />
                    <div>
                      <h3>{statusLabels[event.toStatus]}</h3>
                      <p>{event.publicNote || 'Status updated.'}</p>
                      <small>
                        <time dateTime={event.createdAt}>
                          {new Date(event.createdAt).toLocaleString()}
                        </time>{' '}
                        · {event.actorType.toLowerCase()} ·{' '}
                        {stageDuration(hours)} in stage{next ? '' : ' so far'}
                      </small>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
          {!!detail.notes.length && (
            <section className="panel">
              <h2>Updates and notes</h2>
              <ul className="notes-list">
                {detail.notes.map((note) => (
                  <li key={note.id}>
                    <strong>
                      {note.visibility === 'INTERNAL'
                        ? 'Internal staff note'
                        : 'Public update'}
                    </strong>
                    <p className="preserve-lines">{note.text}</p>
                    <small>{new Date(note.createdAt).toLocaleString()}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="detail-sidebar">
          <section className="panel">
            <h2>{statusLabels[issue.status]}</h2>
            <p>
              {issue.status === 'FIXED_PENDING_CITIZEN'
                ? 'The authority has supplied repair evidence. The reporter can confirm the fix or ask for more work. Silence never closes a report.'
                : issue.status === 'CITIZEN_CONFIRMED'
                  ? 'The reporter has confirmed the repair.'
                  : issue.status === 'REOPENED'
                    ? 'The reporter has requested more work. The assigned authority will see it in their queue.'
                    : 'Follow the history for updates from the responsible department.'}
            </p>
            <button
              className="text-button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
            >
              Refresh report
            </button>
          </section>
          {detail.access === 'PUBLIC' && (
            <section className="panel">
              <h2>Is this your report?</h2>
              {unlock}
              <p className="field-help">
                Registered reporters can{' '}
                <Link
                  href={`/sign-in?next=${encodeURIComponent(`/issues/${issue.publicId}`)}`}
                >
                  sign in
                </Link>{' '}
                to verify their own reports.
              </p>
            </section>
          )}
          {/* Keyed on status, not version: an evidence upload or refresh that
              only bumps the version must not reset an upload in progress. */}
          <IssueActions
            key={`${issue.publicId}:${issue.status}`}
            detail={detail}
            {...(session ? { csrfToken: session.csrfToken } : {})}
            {...(token ? { token } : {})}
            onChange={async () => {
              setMessage('Your change has been saved.');
              await load();
            }}
          />
        </aside>
      </div>
    </article>
  );
}
