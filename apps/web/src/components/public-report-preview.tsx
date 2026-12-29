import Link from 'next/link';
import { issueListSchema, categoryLabels, statusLabels } from '@civiq/shared';

export async function PublicReportPreview() {
  const origin =
    process.env.API_BASE_URL ??
    (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:4000');
  let data: ReturnType<typeof issueListSchema.parse> | null = null;
  try {
    if (!origin) throw new Error('No API');
    const response = await fetch(new URL('/api/v1/issues?limit=3', origin), {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error('Unavailable');
    data = issueListSchema.parse(await response.json());
  } catch {
    /* An unavailable service is shown honestly below, never replaced with sample records. */
  }
  return (
    <section className="public-preview container">
      <h2>From your community</h2>
      <p>
        Public reports and their latest progress. Personal reporter details stay
        private.
      </p>
      {data ? (
        data.data.length ? (
          <ul className="issue-list">
            {data.data.map((issue) => (
              <li key={issue.publicId}>
                <Link className="issue-card" href={`/issues/${issue.publicId}`}>
                  <div className="issue-card-top">
                    <span>{categoryLabels[issue.category]}</span>
                    <span
                      className={`status-badge status-${issue.status.toLowerCase()}`}
                    >
                      {statusLabels[issue.status]}
                    </span>
                  </div>
                  <h3>{issue.title}</h3>
                  <p>{issue.description.slice(0, 120)}</p>
                  <span className="issue-card-meta">
                    {issue.publicId} · {issue.ageDays} days old
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-preview">
            No public reports yet. Be the first to help your neighborhood.
          </p>
        )
      ) : (
        <p className="empty-preview">
          Public reports are temporarily unavailable. Try the report browser
          again in a moment.
        </p>
      )}
      <Link className="text-button" href="/issues">
        Explore all public reports
      </Link>
    </section>
  );
}
