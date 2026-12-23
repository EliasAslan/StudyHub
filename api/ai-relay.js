/**
 * Relay for AI providers that refuse requests from a browser (no CORS).
 * Study Hub calls this function on its own origin and it passes the request
 * on with the user's own key. Nothing is stored or logged, and only the fixed
 * addresses below can be reached.
 *
 * GET  ?provider=nvidia&path=/models
 * POST ?provider=nvidia&path=/chat/completions
 */

const UPSTREAMS = { nvidia: 'https://integrate.api.nvidia.com/v1' };
const PATHS = { '/models': 'GET', '/chat/completions': 'POST' };

function sameSite(req) {
  // Browsers leave Origin out of same-origin GET requests.
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === 'same-origin';
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  return !!host && (origin === `https://${host}` || origin === `http://${host}`);
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  if (typeof req.body === 'string') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function fail(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: { message, code: 'relay' } }));
}

export default async function handler(req, res) {
  const query = new URL(req.url, 'http://relay.local').searchParams;
  const provider = query.get('provider');
  const path = query.get('path');
  if (!Object.hasOwn(UPSTREAMS, provider) || !Object.hasOwn(PATHS, path)) return fail(res, 404, 'Unknown relay target');
  if (req.method !== PATHS[path]) return fail(res, 405, 'Method not allowed');
  if (!sameSite(req)) return fail(res, 403, 'Origin not allowed');
  const authorization = req.headers.authorization || '';
  if (!/^Bearer \S+$/.test(authorization)) return fail(res, 401, 'Missing API key');

  // Stop the provider's answer when the user aborts.
  const controller = new AbortController();
  res.on('close', () => controller.abort());

  try {
    const upstream = await fetch(`${UPSTREAMS[provider]}${path}`, {
      method: req.method,
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: req.method === 'POST' ? await readBody(req) : undefined,
      signal: controller.signal,
    });
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) res.setHeader('Retry-After', retryAfter);
    if (upstream.body) for await (const chunk of upstream.body) res.write(chunk);
    res.end();
  } catch {
    if (controller.signal.aborted) return;
    if (res.headersSent) res.end();
    else fail(res, 502, 'Provider unreachable');
  }
}
