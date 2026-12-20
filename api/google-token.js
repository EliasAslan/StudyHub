/**
 * Google sign-in that lasts: the browser gets an authorization code from
 * Google (popup, once) and this function swaps it for tokens with the
 * client secret, which never leaves the server. Later the browser sends the
 * refresh token here for a fresh access token, without any popup.
 *
 * Env (Vercel → Settings → Environment Variables):
 *  - GOOGLE_CLIENT_SECRET   secret of the Web OAuth client (required)
 *  - GOOGLE_CLIENT_ID       optional; defaults to VITE_GOOGLE_CLIENT_ID
 *  - GOOGLE_ALLOWED_ORIGINS optional, comma separated; defaults to the
 *                           site's own origin
 *
 * GET  → {ready}  (is the secret set?)
 * POST {code, redirect_uri?} → {access_token, expires_in, refresh_token?, scope}
 * POST {refresh_token} → {access_token, expires_in, scope}
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function clientId() {
  return process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '';
}

function secret() {
  return process.env.GOOGLE_CLIENT_SECRET || '';
}

function allowedOrigin(req) {
  const origin = req.headers.origin || '';
  if (!origin) return '';
  const list = (process.env.GOOGLE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const own = host ? [`https://${host}`, `http://${host}`] : [];
  return [...list, ...own].includes(origin) ? origin : '';
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function google(params) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), client_secret: secret(), ...params }),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  const origin = allowedOrigin(req);
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'GET') return send(res, 200, { ready: !!(secret() && clientId()) });
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!origin) return send(res, 403, { error: 'origin_not_allowed' });
  if (!secret() || !clientId()) return send(res, 501, { error: 'not_configured' });

  let body;
  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { error: 'bad_json' });
  }

  let result;
  if (typeof body.code === 'string' && body.code) {
    // Codes from the site's own answer page are bound to that page; older
    // GIS popup codes to "postmessage".
    const ownPage = `${origin}/oauth-callback.html`;
    if (body.redirect_uri === ownPage) {
      result = await google({ grant_type: 'authorization_code', code: body.code, redirect_uri: ownPage });
    } else {
      result = await google({ grant_type: 'authorization_code', code: body.code, redirect_uri: 'postmessage' });
      if (result.data?.error === 'redirect_uri_mismatch') {
        result = await google({ grant_type: 'authorization_code', code: body.code, redirect_uri: origin });
      }
    }
  } else if (typeof body.refresh_token === 'string' && body.refresh_token) {
    result = await google({ grant_type: 'refresh_token', refresh_token: body.refresh_token });
  } else {
    return send(res, 400, { error: 'missing_code_or_refresh_token' });
  }

  const { status, data } = result;
  if (status !== 200 || !data.access_token) {
    return send(res, status === 200 ? 502 : status, { error: data.error || 'token_failed', error_description: data.error_description || '' });
  }
  return send(res, 200, {
    access_token: data.access_token,
    expires_in: data.expires_in,
    scope: data.scope,
    ...(data.refresh_token ? { refresh_token: data.refresh_token } : {}),
  });
}
