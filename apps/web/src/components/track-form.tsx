'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { publicIdSchema } from '@civiq/shared';

export function TrackForm() {
  const router = useRouter();
  const [error, setError] = useState('');
  return (
    <section className="panel track-panel">
      <h1>Track your report.</h1>
      <p>
        Use the public reference to see progress. Guest reporters can add their
        private key for verification actions.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const id = publicIdSchema.safeParse(
            String(data.get('reference')).trim().toUpperCase(),
          );
          const key = String(data.get('key')).trim();
          if (!id.success || (key && !/^[a-f0-9]{64}$/.test(key))) {
            setError(
              'Enter a valid CQ reference and, if needed, the 64-character private key.',
            );
            return;
          }
          router.push(`/issues/${id.data}${key ? `#token=${key}` : ''}`);
        }}
      >
        <div className="field">
          <label htmlFor="reference">Report reference</label>
          <input
            id="reference"
            name="reference"
            required
            placeholder="CQ-…"
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="key">Private guest key (optional)</label>
          <input id="key" name="key" type="password" autoComplete="off" />
        </div>
        <button className="button button-lime" type="submit">
          Track report
        </button>
      </form>
    </section>
  );
}
