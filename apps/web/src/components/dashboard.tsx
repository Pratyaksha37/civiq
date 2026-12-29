'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useAccount } from '@/lib/use-account';
import { IssueList } from './issue-list';
import { AnalyticsPanel } from './analytics-panel';
import {
  JurisdictionManagement,
  ScopeManagement,
  AuditPanel,
} from './admin-management';
import { StaffManagement } from './staff-management';
import { useSlidingIndicator } from './motion/use-sliding-indicator';

const adminTabs = [
  ['reports', 'Reports'],
  ['analytics', 'Analytics'],
  ['jurisdiction', 'Jurisdiction'],
  ['staff', 'Staff & access'],
  ['audit', 'Audit'],
] as const;

export function Dashboard({ initialTab }: { initialTab?: string }) {
  const { session, loading, error } = useAccount();
  // The open tab is part of the URL (read by the page on the server) so
  // links such as "Manage staff" and refreshes land on the right view.
  const [tab, setTab] = useState<string>(
    adminTabs.some(([key]) => key === initialTab) ? initialTab! : 'reports',
  );
  const openTab = (key: string) => {
    setTab(key);
    window.history.replaceState(
      null,
      '',
      key === 'reports' ? window.location.pathname : `?tab=${key}`,
    );
  };
  const tabs = useRef<HTMLElement>(null);
  const indicator = useSlidingIndicator(tabs, '[aria-pressed="true"]', tab);
  if (loading)
    return (
      <section className="loading-state" aria-busy="true">
        <h1>Loading dashboard…</h1>
      </section>
    );
  if (!session)
    return (
      <section className="panel">
        <h1>Sign in to your dashboard</h1>
        <p>
          {error ||
            'Your reports and staff tools are available after signing in.'}
        </p>
        <Link className="button button-lime" href="/sign-in?next=%2Fdashboard">
          Sign in
        </Link>
      </section>
    );
  if (session.user.role === 'CITIZEN')
    return (
      <IssueList endpoint="me/issues" title="Your reports" withMap={false} />
    );
  if (session.user.role === 'AUTHORITY') {
    // Without a department and ward the queue request is always refused, so
    // show the setup step instead of a list that can only fail.
    if (!session.user.departmentId || !session.user.wardIds.length)
      return (
        <section className="empty-state">
          <span className="section-kicker">Authority work queue</span>
          <h1>Waiting for your jurisdiction</h1>
          <p>
            An administrator needs to give your account a department and at
            least one ward. Reports in that area will then appear here.
          </p>
          <p className="field-help">
            Once it is set, sign out and sign in again to load your queue.
          </p>
          <Link className="button button-outline" href="/account">
            Go to your account
          </Link>
        </section>
      );
    return (
      <>
        <div className="notice">
          <h2>Your assigned work</h2>
          <p>
            Reports assigned to you in your department and wards. Open each one
            to record progress and repair evidence.
          </p>
        </div>
        <IssueList endpoint="authority/issues" title="Authority work queue" />
      </>
    );
  }
  return (
    <section>
      <div className="page-heading">
        <span className="section-kicker">Platform administration</span>
        <h1>Keep work moving.</h1>
        <p>
          Route reports, manage jurisdiction and review outcomes from persisted
          data.
        </p>
      </div>
      <nav
        ref={tabs}
        className="dashboard-tabs seg"
        aria-label="Admin dashboard views"
      >
        <span ref={indicator} className="seg-indicator" aria-hidden="true" />
        {adminTabs.map(([key, title]) => (
          <button
            type="button"
            key={key}
            aria-pressed={tab === key}
            onClick={() => openTab(key)}
          >
            {title}
          </button>
        ))}
      </nav>
      {tab === 'reports' && (
        <IssueList endpoint="admin/issues" title="All reports" />
      )}
      {tab === 'analytics' && <AnalyticsPanel />}
      {tab === 'jurisdiction' && (
        <div className="report-grid">
          <JurisdictionManagement
            type="departments"
            csrfToken={session.csrfToken}
          />
          <JurisdictionManagement type="wards" csrfToken={session.csrfToken} />
        </div>
      )}
      {tab === 'staff' && (
        <>
          <section className="panel">
            <StaffManagement
              csrfToken={session.csrfToken}
              ownId={session.user.id}
            />
          </section>
          <ScopeManagement csrfToken={session.csrfToken} />
        </>
      )}
      {tab === 'audit' && <AuditPanel />}
    </section>
  );
}
