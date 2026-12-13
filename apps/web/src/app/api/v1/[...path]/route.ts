export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ path: string[] }> };

async function forward(request: Request, context: RouteContext): Promise<Response> {
  const origin = process.env.TRIPSPHERE_API_ORIGIN?.replace(/\/$/, '');
  const bypass = process.env.TRIPSPHERE_API_BYPASS;
  if (!origin || !bypass) {
    return Response.json({ error: { code: 'API_NOT_CONFIGURED', message: 'Account services are not configured for this deployment yet.' } }, { status: 503 });
  }

  const { path } = await context.params;
  const incoming = new URL(request.url);
  const safePath = path.map(part => encodeURIComponent(part)).join('/');
  const target = `${origin}/api/v1/${safePath}${incoming.search}`;
  const headers = new Headers();
  for (const name of ['accept', 'authorization', 'content-type', 'cookie', 'origin']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('x-vercel-protection-bypass', bypass);

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: 'no-store',
      redirect: 'manual'
    });
    const responseHeaders = new Headers();
    for (const name of ['content-type', 'cache-control', 'vary', 'x-request-id']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append('set-cookie', cookie);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: { code: 'API_UNAVAILABLE', message: 'TripSphere could not reach its account service. Please try again shortly.' } }, { status: 502 });
  }
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
export const OPTIONS = forward;
