import { randomUUID } from 'node:crypto';

const allowedPaths =
  /^(auth\/(register|login|logout|me|forgot-password|reset-password)|catalog\/(departments|wards)|guest-sessions|me\/issues|issues(?:\/CQ-[A-F0-9]{12}(?:\/(track|verification))?)?|media\/(?:upload-intents|[a-f\d]{24}\/(upload|complete|content))|geo\/(issues|hotspots)|authority\/(access|issues(?:\/CQ-[A-F0-9]{12}(?:\/(transitions|notes))?)?)|admin\/(users(?:\/[a-f\d]{24}(?:\/scope)?)?|departments(?:\/[a-f\d]{24})?|wards(?:\/[a-f\d]{24})?|issues(?:\/CQ-[A-F0-9]{12}(?:\/(assignments|visibility|notes))?)?|audit-events|analytics\/(overview|trends|geography)))$/i;

async function proxy(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const route = path.join('/');
  const requestId = randomUUID();
  const fail = (status: number, code: string, message: string) =>
    Response.json(
      { error: { code, message }, requestId },
      {
        status,
        headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
      },
    );
  if (!allowedPaths.test(route))
    return fail(404, 'NOT_FOUND', 'This endpoint does not exist.');
  const origin =
    process.env.API_BASE_URL ??
    (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:4000');
  if (!origin)
    return fail(
      503,
      'SERVICE_UNAVAILABLE',
      'Accounts are temporarily unavailable.',
    );
  try {
    const target = new URL(`/api/v1/${route}`, origin);
    target.search = new URL(request.url).search;
    const headers = new Headers();
    for (const name of [
      'cookie',
      'origin',
      'content-type',
      'x-civiq-request',
      'x-csrf-token',
      'x-guest-token',
      'x-issue-token',
      'idempotency-key',
      'x-upload-token',
    ]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    // Stream bodies without buffering unbounded input. The API limits JSON to 64 KiB and image uploads to 10 MiB.
    const response = await fetch(target, {
      method: request.method,
      headers,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
      ...(!['GET', 'HEAD'].includes(request.method)
        ? { body: request.body, duplex: 'half' as const }
        : {}),
    });
    const outgoing = new Headers({
      'Content-Type':
        response.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store',
      'X-Request-Id': response.headers.get('x-request-id') ?? requestId,
    });
    for (const name of ['retry-after', 'ratelimit', 'ratelimit-policy']) {
      const value = response.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    if (response.headers.get('content-disposition'))
      outgoing.set(
        'Content-Disposition',
        response.headers.get('content-disposition')!,
      );
    for (const value of response.headers.getSetCookie())
      outgoing.append('Set-Cookie', value);
    return new Response(response.body, {
      status: response.status,
      headers: outgoing,
    });
  } catch {
    return fail(
      503,
      'SERVICE_UNAVAILABLE',
      'Accounts are temporarily unavailable. Please try again.',
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
