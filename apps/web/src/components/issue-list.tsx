'use client';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  issueListSchema,
  categories,
  categoryLabels,
  statuses,
  statusLabels,
  type IssueSummary,
} from '@civiq/shared';
import { accountRequest, friendlyError } from '@/lib/account-api';
import { IssueMap } from './issue-map';
import { JurisdictionFilters } from './jurisdiction-filters';

export function StatusBadge({ status }: { status: IssueSummary['status'] }) {
  return (
    <span className={`status-badge status-${status.toLowerCase()}`}>
      {statusLabels[status]}
    </span>
  );
}
export function IssueCards({ issues }: { issues: IssueSummary[] }) {
  return (
    <ul className="issue-list">
      {issues.map((issue) => (
        <li key={issue.publicId}>
          <Link className="issue-card" href={`/issues/${issue.publicId}`}>
            <div className="issue-card-top">
              <span>{categoryLabels[issue.category]}</span>
              <StatusBadge status={issue.status} />
            </div>
            <h3>{issue.title}</h3>
            <p>
              {issue.description.slice(0, 160)}
              {issue.description.length > 160 ? '…' : ''}
            </p>
            <div className="issue-card-meta">
              <span>{issue.publicId}</span>
              <span>
                {issue.ward?.name ?? 'Awaiting jurisdiction'} · {issue.ageDays}{' '}
                {issue.ageDays === 1 ? 'day' : 'days'} old
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
type Filters = {
  search: string;
  category: string;
  status: string;
  departmentId: string;
  wardId: string;
  minAgeDays: string;
  sort: string;
  page: number;
};
const emptyFilters: Filters = {
  search: '',
  category: '',
  status: '',
  departmentId: '',
  wardId: '',
  minAgeDays: '',
  sort: 'newest',
  page: 1,
};
const filterKeys = [
  'category',
  'status',
  'departmentId',
  'wardId',
  'minAgeDays',
] as const;

// Filters live in the URL so Back, refresh and shared links keep the same view.
function readFilters(): Filters {
  const params = new URLSearchParams(window.location.search);
  const page = Number(params.get('page'));
  return {
    search: params.get('search') ?? '',
    category: params.get('category') ?? '',
    status: params.get('status') ?? '',
    departmentId: params.get('departmentId') ?? '',
    wardId: params.get('wardId') ?? '',
    minAgeDays: params.get('minAgeDays') ?? '',
    sort: params.get('sort') ?? 'newest',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}
function toParams(filters: Filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (
      key === 'page' ? value !== 1 : key === 'sort' ? value !== 'newest' : value
    )
      params.set(key, String(value));
  }
  return params;
}
const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export function IssueList({
  endpoint = 'issues',
  title = 'Explore reports',
  withMap = true,
}: {
  endpoint?: string;
  title?: string;
  withMap?: boolean;
}) {
  const id = useId();
  const [data, setData] = useState<ReturnType<
    typeof issueListSchema.parse
  > | null>(null);
  const [filters, setFilters] = useState<Filters | null>(null);
  const [search, setSearch] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const restore = () => {
      const next = readFilters();
      setLoading(true);
      setFilters(next);
      setSearch(next.search);
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    if (!filters) return;
    // Cancel the previous request so a slow, older response can never
    // replace the results of the newer search.
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const params = toParams(filters);
    params.set('page', String(filters.page));
    params.set('limit', '12');
    params.set('sort', filters.sort);
    accountRequest(`${endpoint}?${params}`, { signal: controller.signal })
      .then((payload) => {
        if (controller.signal.aborted) return;
        setData(issueListSchema.parse(payload));
        setError('');
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(friendlyError(failure, 'Unable to load reports.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [endpoint, filters, attempt]);

  const update = (patch: Partial<Filters>) => {
    if (!filters) return;
    const next = { ...filters, page: 1, ...patch };
    setLoading(true);
    setFilters(next);
    const query = toParams(next).toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
    // Each new filter is a history entry so Back steps through searches;
    // paging replaces the entry to avoid flooding history.
    if ('page' in patch && Object.keys(patch).length === 1)
      window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  };

  const active = filters
    ? filterKeys.filter((key) => filters[key]).length + (filters.search ? 1 : 0)
    : 0;
  const limit = data?.meta.limit ?? 12;
  const total = data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = filters?.page ?? 1;

  return (
    <section>
      <div className="page-heading">
        <h1>{title}</h1>
        <p>Real reports, visible progress and a record of what happens next.</p>
      </div>
      <form
        className={`filter-bar list-filters${filtersOpen ? ' is-open' : ''}`}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          update({ search: search.trim() });
        }}
      >
        <div className="field filter-search">
          <label htmlFor={`${id}-search`}>Search reports</label>
          <input
            id={`${id}-search`}
            type="search"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or description"
          />
        </div>
        <button className="button button-outline filter-submit" type="submit">
          Search
        </button>
        <button
          type="button"
          className="button button-outline filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls={`${id}-more`}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          {filtersOpen ? 'Hide filters' : 'Filters'}
          {active > 0 && ` (${active})`}
        </button>
        <div className="filter-more" id={`${id}-more`}>
          <div className="field">
            <label htmlFor={`${id}-category`}>Category</label>
            <select
              id={`${id}-category`}
              value={filters?.category ?? ''}
              onChange={(e) => update({ category: e.target.value })}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabels[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-status`}>Status</label>
            <select
              id={`${id}-status`}
              value={filters?.status ?? ''}
              onChange={(e) => update({ status: e.target.value })}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {statusLabels[s]}
                </option>
              ))}
            </select>
          </div>
          <JurisdictionFilters
            departmentId={filters?.departmentId ?? ''}
            wardId={filters?.wardId ?? ''}
            onChange={(departmentId, wardId) =>
              update({ departmentId, wardId })
            }
          />
          <div className="field">
            <label htmlFor={`${id}-age`}>Minimum age</label>
            <select
              id={`${id}-age`}
              value={filters?.minAgeDays ?? ''}
              onChange={(e) => update({ minAgeDays: e.target.value })}
            >
              <option value="">Any age</option>
              <option value="1">1 day</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-sort`}>Sort reports</label>
            <select
              id={`${id}-sort`}
              value={filters?.sort ?? 'newest'}
              onChange={(e) => update({ sort: e.target.value })}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="updated">Recently updated</option>
            </select>
          </div>
        </div>
      </form>
      <div className="list-toolbar">
        <p className="result-count" role="status">
          {loading
            ? 'Loading reports…'
            : error
              ? ''
              : `${plural(total, 'report', 'reports')} ${active ? 'match your filters' : 'in total'}.`}
        </p>
        {active > 0 && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setSearch('');
              update({ ...emptyFilters, sort: filters?.sort ?? 'newest' });
            }}
          >
            Clear filters
          </button>
        )}
        {withMap && (
          <button
            type="button"
            className="text-button"
            aria-expanded={mapOpen}
            onClick={() => setMapOpen(!mapOpen)}
          >
            {mapOpen ? 'Hide report map' : 'Show report map'}
          </button>
        )}
      </div>
      {error && (
        <div className="form-error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setLoading(true);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {mapOpen && data && (
        <>
          <IssueMap
            key={data.data.map((i) => i.publicId).join(',')}
            points={data.data}
          />
          <p className="field-help">
            The map shows this page of filtered reports. Select a cluster to
            zoom in.
          </p>
        </>
      )}
      {loading && !data ? null : data?.data.length ? (
        <div aria-busy={loading} className={loading ? 'is-refreshing' : ''}>
          <IssueCards issues={data.data} />
        </div>
      ) : (
        !error &&
        !loading && (
          <div className="empty-state">
            <h2>{active ? 'No reports match.' : 'No reports here yet.'}</h2>
            <p>
              {active
                ? 'Try removing a filter or searching for something broader.'
                : 'Be the first to report an issue in your area.'}
            </p>
            <Link className="button button-lime" href="/report">
              Report an issue
            </Link>
          </div>
        )
      )}
      {pages > 1 && (
        <nav className="pagination" aria-label="Report pages">
          <button
            type="button"
            className="text-button"
            disabled={page === 1 || loading}
            onClick={() => update({ page: page - 1 })}
          >
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className="text-button"
            disabled={page >= pages || loading}
            onClick={() => update({ page: page + 1 })}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
