'use client';
import { useEffect, useState } from 'react';
import type { SessionResponse } from '@civiq/shared';
import { currentSession, AccountError } from './account-api';

export function useAccount() {
  const [session, setSession] = useState<SessionResponse['data'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    currentSession()
      .then((value) => {
        if (active) setSession(value);
      })
      .catch((failure: unknown) => {
        if (
          active &&
          !(failure instanceof AccountError && failure.status === 401)
        )
          setError(
            failure instanceof Error
              ? failure.message
              : 'Account service unavailable.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return { session, loading, error };
}
