import { sessionResponseSchema, type SessionResponse } from '@civiq/shared';
import { z } from 'zod';

const errorSchema = z.object({
  error: z.object({
    message: z.string(),
    details: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional(),
  }),
});
export class AccountError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

export async function accountRequest(
  path: string,
  options: {
    body?: unknown;
    method?: 'POST' | 'PATCH';
    csrfToken?: string;
    guestToken?: string;
    issueToken?: string;
    idempotencyKey?: string;
    signal?: AbortSignal;
  } = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Civiq-Request': '1',
        ...(options.csrfToken ? { 'X-CSRF-Token': options.csrfToken } : {}),
        ...(options.guestToken ? { 'X-Guest-Token': options.guestToken } : {}),
        ...(options.issueToken ? { 'X-Issue-Token': options.issueToken } : {}),
        ...(options.idempotencyKey
          ? { 'Idempotency-Key': options.idempotencyKey }
          : {}),
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(61_000)])
        : AbortSignal.timeout(61_000),
    });
  } catch (failure) {
    // A superseded request is cancelled on purpose; let callers ignore it.
    if (options.signal?.aborted) throw failure;
    throw new AccountError(
      'We could not connect. Check your connection and try again.',
      0,
    );
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    throw new AccountError(
      parsed.success
        ? parsed.data.error.message
        : 'This request could not be completed.',
      response.status,
      parsed.success ? (parsed.data.error.details ?? []) : [],
    );
  }
  return payload;
}

/**
 * Message safe to show people. API errors carry plain-language text; anything
 * else (a schema mismatch, a programming error) gets the caller's fallback
 * instead of raw technical output.
 */
export function friendlyError(failure: unknown, fallback: string) {
  return failure instanceof AccountError ? failure.message : fallback;
}

export async function currentSession(): Promise<SessionResponse['data']> {
  return sessionResponseSchema.parse(await accountRequest('auth/me')).data;
}

// Fetch every bounded page for management selects rather than silently hiding
// records after the first page. Very large installations need server-side search.
export async function accountOptions<T>(
  path: string,
  parse: (value: unknown) => { data: T[] },
) {
  const data: T[] = [];
  const pageMeta = z.object({
    meta: z.object({ total: z.number().nonnegative() }),
  });
  for (let page = 1; page <= 20; page++) {
    const value = await accountRequest(`${path}?page=${page}&limit=100`);
    const total = pageMeta.parse(value).meta.total;
    const rows = parse(value).data;
    data.push(...rows);
    if (data.length >= total) return { data };
    if (!rows.length) break;
  }
  throw new AccountError(
    'Too many management options to display. Narrow the dataset before assigning reports.',
    0,
  );
}
