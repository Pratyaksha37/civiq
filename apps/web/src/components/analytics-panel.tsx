'use client';
import { useEffect, useState, useCallback } from 'react';
import { analyticsSchema, statusLabels, type Analytics } from '@civiq/shared';
import { accountRequest, friendlyError } from '@/lib/account-api';
import { JurisdictionFilters } from './jurisdiction-filters';
import { IssueMap } from './issue-map';
import {
  ResponsiveContainer,
  LineChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Line,
  Legend,
} from 'recharts';

const hours = (value: number | null) =>
  value === null ? 'No sample' : `${value.toFixed(1)} h`;
export function AnalyticsPanel() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [departmentId, setDepartmentId] = useState('');
  const [wardId, setWardId] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    () =>
      accountRequest(`admin/analytics/overview${query}`)
        .then((value) => {
          setData(analyticsSchema.parse(value).data);
          setError('');
        })
        .catch((failure: unknown) =>
          setError(friendlyError(failure, 'Analytics unavailable.')),
        )
        .finally(() => setLoading(false)),
    [query],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section>
      <h2>Performance and geography</h2>
      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          if (!from || !to || new Date(to) < new Date(from)) {
            setError('Choose a valid start and end date.');
            return;
          }
          setLoading(true);
          const nextQuery = `?${new URLSearchParams({ ...(departmentId ? { departmentId } : {}), ...(wardId ? { wardId } : {}), from: new Date(`${from}T00:00:00.000Z`).toISOString(), to: new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86400000).toISOString() })}`;
          setQuery(nextQuery);
          if (query === nextQuery) void load();
        }}
      >
        <div className="field">
          <label htmlFor="analytics-from">From (UTC)</label>
          <input
            id="analytics-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="analytics-to">Through (UTC)</label>
          <input
            id="analytics-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <JurisdictionFilters
          departmentId={departmentId}
          wardId={wardId}
          onChange={(d, w) => {
            setDepartmentId(d);
            setWardId(w);
          }}
        />
        <button className="button button-outline" type="submit">
          Apply date window
        </button>
      </form>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Calculating metrics…</p>
      ) : (
        data && (
          <>
            <p className="field-help">
              {new Date(data.window.from).toLocaleDateString()} to{' '}
              {new Date(data.window.to).toLocaleDateString()} (end exclusive),
              UTC · {data.window.sampleSize} public reports in the cohort.
            </p>
            <dl className="metric-grid">
              <div>
                <dt>Reports submitted</dt>
                <dd>{data.total}</dd>
              </div>
              <div>
                <dt>Active / awaiting verification</dt>
                <dd>{data.active}</dd>
              </div>
              <div>
                <dt>Citizen-confirmed</dt>
                <dd>
                  {data.confirmed}{' '}
                  <small>({data.confirmedRate.toFixed(1)}%)</small>
                </dd>
              </div>
              <div>
                <dt>Ever reopened</dt>
                <dd>{data.reopenedRate.toFixed(1)}%</dd>
              </div>
              <div>
                <dt>Average rating</dt>
                <dd>
                  {data.averageRating === null
                    ? 'No ratings'
                    : `${data.averageRating.toFixed(1)} / 5`}
                </dd>
              </div>
              <div>
                <dt>First response: average / median</dt>
                <dd>
                  {hours(data.firstResponseHours.average)} /{' '}
                  {hours(data.firstResponseHours.median)}
                </dd>
                <small>
                  {data.firstResponseHours.sampleSize} reports with a response
                </small>
              </div>
              <div>
                <dt>Authority fix: average / median</dt>
                <dd>
                  {hours(data.fixHours.average)} / {hours(data.fixHours.median)}
                </dd>
                <small>
                  {data.fixHours.sampleSize} reports with repair evidence
                </small>
              </div>
            </dl>
            <div className="panel">
              <h3>Submissions and confirmations</h3>
              {data.total ? (
                <div
                  className="chart-wrap"
                  role="img"
                  aria-label="Daily submissions and citizen confirmations; the same values are listed in the table below"
                >
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={data.trend}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Legend />
                      <Line
                        isAnimationActive={false}
                        dataKey="submitted"
                        name="Submitted"
                        stroke="var(--success)"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        isAnimationActive={false}
                        dataKey="confirmed"
                        name="Citizen confirmed"
                        stroke="var(--link)"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p>No report data in this window.</p>
              )}
              <details>
                <summary>Daily data table</summary>
                <div className="table-scroll">
                  <table>
                    <caption>Daily cohort activity in UTC</caption>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Submitted</th>
                        <th>Citizen confirmed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.trend.map((day) => (
                        <tr key={day.date}>
                          <td>{day.date}</td>
                          <td>{day.submitted}</td>
                          <td>{day.confirmed}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
            <div className="report-grid">
              <section className="panel">
                <h3>Current statuses</h3>
                <ul className="metric-list">
                  {data.byStatus.map((row) => (
                    <li key={row.status}>
                      <span>{statusLabels[row.status]}</span>
                      <strong>{row.count}</strong>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="panel">
                <h3>Reports by ward</h3>
                {data.geography.length ? (
                  <ul className="metric-list">
                    {data.geography.map((row) => (
                      <li key={row.name}>
                        <span>{row.name}</span>
                        <strong>{row.count}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No reports in this window.</p>
                )}
              </section>
            </div>
            <section className="panel">
              <h3>Hotspot concentrations</h3>
              <p>
                Public reports grouped to 0.01 degrees. These are
                concentrations, not severity or risk scores.
              </p>
              <button
                className="text-button"
                onClick={() => setMapOpen(!mapOpen)}
              >
                {mapOpen ? 'Hide concentration map' : 'Show concentration map'}
              </button>
              {mapOpen && (
                <IssueMap
                  key={JSON.stringify(data.hotspots)}
                  heatpoints={data.hotspots}
                />
              )}
              {data.hotspots.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Longitude</th>
                        <th>Latitude</th>
                        <th>Reports</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.hotspots.map((p) => (
                        <tr key={`${p.longitude}:${p.latitude}`}>
                          <td>{p.longitude}</td>
                          <td>{p.latitude}</td>
                          <td>{p.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No hotspots yet.</p>
              )}
            </section>
            <details className="panel">
              <summary>Metric definitions and exclusions</summary>
              <ul>
                {data.definitions.map((definition) => (
                  <li key={definition}>{definition}</li>
                ))}
              </ul>
            </details>
          </>
        )
      )}
    </section>
  );
}
