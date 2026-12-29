'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function RefreshStatus() {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <button
      className="button"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? 'Checking services…' : 'Check services again'}
    </button>
  );
}
