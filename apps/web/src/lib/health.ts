import { healthSchema } from '@civiq/shared';
import { z } from 'zod';

export type ServiceState = 'available' | 'not-ready' | 'unavailable';

export async function readHealth(
  endpoint: 'live' | 'ready',
): Promise<ServiceState> {
  const configured = process.env.API_BASE_URL;
  if (!configured && process.env.NODE_ENV === 'production')
    return 'unavailable';
  const parsed = z.url().safeParse(configured ?? 'http://127.0.0.1:4000');
  if (
    !parsed.success ||
    !['http:', 'https:'].includes(new URL(parsed.data).protocol)
  )
    return 'unavailable';
  try {
    const response = await fetch(
      new URL(`/api/v1/health/${endpoint}`, parsed.data),
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(2500),
      },
    );
    if (endpoint === 'ready' && response.status === 503) return 'not-ready';
    if (!response.ok) return 'unavailable';
    const payload = healthSchema.safeParse(await response.json());
    return payload.success &&
      payload.data.data.status === (endpoint === 'live' ? 'alive' : 'ready')
      ? 'available'
      : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
