import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/ai-relay.js';

const realFetch = globalThis.fetch;
let server;

async function start() {
  server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

describe('api/ai-relay', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    server?.close();
  });

  it('passes a chat on to NVIDIA with the key and hands the stream back', async () => {
    const base = await start();
    const upstream = vi.fn(async () => new Response('data: {"a":1}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', upstream);
    const res = await realFetch(`${base}/api/ai-relay?provider=nvidia&path=%2Fchat%2Fcompletions`, {
      method: 'POST',
      headers: { origin: base, authorization: 'Bearer nvapi-1', 'content-type': 'application/json', cookie: 'a=b' },
      body: '{"model":"m"}',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    expect(await res.text()).toBe('data: {"a":1}\n\n');
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
    expect(init.body).toBe('{"model":"m"}');
    expect(init.headers).toEqual({ Authorization: 'Bearer nvapi-1', 'Content-Type': 'application/json' });
  });

  it('refuses other sites, unknown targets and requests without a key', async () => {
    const base = await start();
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const get = (query, headers) => realFetch(`${base}/api/ai-relay?${query}`, { headers }).then((r) => r.status);
    const key = { authorization: 'Bearer k' };
    expect(await get('provider=nvidia&path=/models', { ...key, origin: 'https://evil.example' })).toBe(403);
    expect(await get('provider=nvidia&path=/models', key)).toBe(403);
    expect(await get('provider=evil&path=/models', { ...key, origin: base })).toBe(404);
    expect(await get('provider=nvidia&path=/../x', { ...key, origin: base })).toBe(404);
    expect(await get('provider=nvidia&path=/models', { origin: base })).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});
