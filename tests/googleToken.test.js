import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/google-token.js';

function call({ method = 'POST', origin = 'https://app.example', host = 'app.example', body } = {}) {
  const req = { method, headers: { origin, host }, body };
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(text) {
      this.body = JSON.parse(text);
    },
  };
  return handler(req, res).then(() => res);
}

describe('api/google-token', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.VITE_GOOGLE_CLIENT_ID;
  });

  it('reports whether the secret is set', async () => {
    expect((await call({ method: 'GET' })).body).toEqual({ ready: false });
    process.env.GOOGLE_CLIENT_SECRET = 's';
    process.env.VITE_GOOGLE_CLIENT_ID = 'id';
    expect((await call({ method: 'GET' })).body).toEqual({ ready: true });
  });

  it('refuses other origins and missing config', async () => {
    process.env.GOOGLE_CLIENT_SECRET = 's';
    process.env.VITE_GOOGLE_CLIENT_ID = 'id';
    expect((await call({ origin: 'https://evil.example', body: { code: 'c' } })).statusCode).toBe(403);
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect((await call({ body: { code: 'c' } })).statusCode).toBe(501);
  });

  it('swaps a code for tokens with the secret, retrying with the origin as redirect', async () => {
    process.env.GOOGLE_CLIENT_SECRET = 's';
    process.env.VITE_GOOGLE_CLIENT_ID = 'id';
    const sent = [];
    vi.stubGlobal('fetch', async (_url, init) => {
      const p = new URLSearchParams(init.body);
      sent.push(Object.fromEntries(p));
      if (p.get('redirect_uri') === 'postmessage') return new Response(JSON.stringify({ error: 'redirect_uri_mismatch' }), { status: 400 });
      return new Response(JSON.stringify({ access_token: 'a', expires_in: 3599, refresh_token: 'r', scope: 'x' }), { status: 200 });
    });
    const res = await call({ body: { code: 'c' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ access_token: 'a', expires_in: 3599, refresh_token: 'r', scope: 'x' });
    expect(sent[0]).toMatchObject({ client_id: 'id', client_secret: 's', grant_type: 'authorization_code', redirect_uri: 'postmessage' });
    expect(sent[1].redirect_uri).toBe('https://app.example');
  });

  it('renews with a refresh token and passes Google errors on', async () => {
    process.env.GOOGLE_CLIENT_SECRET = 's';
    process.env.VITE_GOOGLE_CLIENT_ID = 'id';
    vi.stubGlobal('fetch', async (_url, init) => {
      const p = new URLSearchParams(init.body);
      if (p.get('refresh_token') === 'bad') return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      return new Response(JSON.stringify({ access_token: 'a2', expires_in: 3599 }), { status: 200 });
    });
    expect((await call({ body: { refresh_token: 'good' } })).body).toEqual({ access_token: 'a2', expires_in: 3599, scope: undefined });
    const bad = await call({ body: { refresh_token: 'bad' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.body.error).toBe('invalid_grant');
  });
});
