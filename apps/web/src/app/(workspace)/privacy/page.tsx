import type { Metadata } from 'next';
import Link from 'next/link';
export const metadata: Metadata = {
  title: 'Privacy and reporting guidance',
  description:
    'What Civiq shows publicly, what stays private, and how to report responsibly.',
  alternates: { canonical: '/privacy' },
};

export default function Privacy() {
  return (
    <>
      <article className="panel prose-panel">
        <h1>Report responsibly.</h1>
        <p>
          Civiq helps route public infrastructure issues to responsible
          authorities. It is not an emergency service. For emergencies, contact
          the appropriate local emergency service.
        </p>
        <h2>What is public?</h2>
        <p>
          Report titles, descriptions, category, status history, public updates
          and validated before/after photos can appear publicly. Public
          coordinates are rounded to approximately 0.001 degrees. Do not include
          faces, phone numbers, home access details or other private information
          in report text or photos.
        </p>
        <h2>What stays private?</h2>
        <p>
          Your account email, exact operational location, private guest key,
          internal staff notes and security records are excluded from public
          report responses. Authorized staff can access operational details for
          assigned work. Photos are re-encoded and metadata is removed before
          being accepted as evidence.
        </p>
        <h2>Guest reporting</h2>
        <p>
          Your private key provides access to tracking and verification. Save it
          securely and do not share it. Civiq cannot recover a lost raw key.
          Public reference numbers do not authorize private actions.
        </p>
        <h2>Corrections and moderation</h2>
        <p>
          Administrators can hide sensitive or abusive reports with an audit
          reason. Hidden reports and audit history are retained. Repair claims
          require after-fix evidence; a reporter may confirm or reopen. Silence
          never counts as confirmation.
        </p>
        <h2>Pilot deployment notice</h2>
        <p>
          This implementation needs an operating municipality, a published
          retention/deletion policy, an incident contact and institutional
          privacy review before a public rollout. Local development storage is
          not a public service. The deployment owner must replace this pilot
          notice with its reviewed policy before accepting real civic data.
        </p>
        <Link className="button button-lime" href="/report">
          Report an issue
        </Link>
      </article>
    </>
  );
}
