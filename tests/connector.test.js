import { afterEach, describe, expect, it, vi } from 'vitest';
import { authorizeResponse, readAuthorizeRequest, redirectOwner, registerClient } from '../src/lib/data/connector.js';
import { readTool, toolsFor, writeTool } from '../src/server/connectorTools.js';
import mcp from '../api/mcp.js';
import oauth from '../api/oauth.js';

const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const TOKEN = `shc_${'a'.repeat(64)}`;

function authorizeParams(redirectUris, redirectUri, extra = {}) {
  const { clientId } = registerClient({ name: 'Prögramm', redirectUris });
  return new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, code_challenge: CHALLENGE, code_challenge_method: 'S256', state: 's&1', ...extra });
}

describe('connector: who may connect', () => {
  it('knows the return addresses of the apps and refuses all others', () => {
    expect(redirectOwner(CLAUDE).label).toBe('Claude');
    expect(redirectOwner('https://chatgpt.com/connector/oauth/abc').label).toBe('ChatGPT');
    expect(redirectOwner('https://chatgpt.com/connector_platform_oauth_redirect').label).toBe('ChatGPT');
    expect(redirectOwner('https://oauth-redirect.googleusercontent.com/r/x').label).toBe('Gemini');
    expect(redirectOwner('http://localhost:3118/callback').local).toBe(true);
    for (const uri of [
      'https://evil.example/api/mcp/auth_callback',
      'https://claude.ai.evil.example/api/mcp/auth_callback',
      'https://claude.ai@evil.example/api/mcp/auth_callback',
      'http://claude.ai/api/mcp/auth_callback',
      'https://claude.ai/other',
      'javascript:alert(1)',
      'http://localhost.evil.example/callback',
    ]) expect(redirectOwner(uri), uri).toBeNull();
  });

  it('keeps only accepted addresses when an app registers', () => {
    const prod = 'https://oauth-redirect.googleusercontent.com/r/x';
    expect(registerClient({ name: 'G', redirectUris: [prod, 'https://oauth-redirect-test.googleusercontent.com/r/x'] }).redirectUris).toEqual([prod]);
    expect(registerClient({ name: 'E', redirectUris: ['https://evil.example/cb'] })).toBeNull();
  });

  it('accepts a request only with a registered address and PKCE', () => {
    expect(readAuthorizeRequest(authorizeParams([CLAUDE], CLAUDE))).toMatchObject({ clientName: 'Claude', local: false, state: 's&1' });
    expect(readAuthorizeRequest(authorizeParams([CLAUDE], 'https://chatgpt.com/connector/oauth/x')).error).toBeTruthy();
    expect(readAuthorizeRequest(authorizeParams([CLAUDE], CLAUDE, { code_challenge_method: 'plain' })).error).toBeTruthy();
    expect(readAuthorizeRequest(new URLSearchParams('client_id=kaputt')).error).toBeTruthy();
    // Programs on the computer use another port each time, nothing else may differ.
    const local = ['http://localhost/callback'];
    expect(readAuthorizeRequest(authorizeParams(local, 'http://localhost:5123/callback'))).toMatchObject({ clientName: 'Prögramm', local: true });
    expect(readAuthorizeRequest(authorizeParams(local, 'http://localhost:5123/other')).error).toBeTruthy();
  });

  it('returns to the app with code, state and issuer', () => {
    const url = new URL(authorizeResponse(readAuthorizeRequest(authorizeParams([CLAUDE], CLAUDE)), 'https://study.example', { code: 'c' }));
    expect(Object.fromEntries(url.searchParams)).toEqual({ code: 'c', state: 's&1', iss: 'https://study.example' });
  });
});

const t = { created_at: 1, updated_at: 1, deleted_at: null };
const tables = () => ({
  programs: [{ id: 'p1', name: 'EMVS', code: 'EMVS', accent: '#4f46e5', sort_order: 0, ...t }],
  modules: [{ id: 'm1', program_id: 'p1', code: 'M326', title: 'OOP', accent: '#4f46e5', sort_order: 0, attachments: [], overview_note_id: null, ...t }],
  topics: [],
  notes: [
    { id: 'n1', module_id: 'm1', topic_id: null, title: 'Vererbung', body: 'Der ganze Text', type: 'note', attachments: [], ...t },
    { id: 'n2', module_id: null, topic_id: null, title: 'Zwei', body: 'siehe [[Vererbung]]', type: 'note', attachments: [], ...t },
  ],
  homework: [
    { id: 'h1', module_id: 'm1', topic_id: null, title: 'Blatt 3', due_date: '2027-01-08', done: false, done_at: null, recurrence: { freq: 'weekly', interval: 1, until: null, seriesId: 'h1' }, important: false, estimate_minutes: null, subtasks: [], ...t },
  ],
  exams: [],
  links: [],
  lessons: [],
  study_sessions: [],
  checklist_items: [],
  user_settings: [{ theme: 'dark', free_days: [], timetables: [], updated_at: 1 }],
});

describe('connector: tools', () => {
  it('offers changes only to connections that may write', () => {
    expect(toolsFor('read').every((tool) => tool.annotations.readOnlyHint)).toBe(true);
    expect(toolsFor('write').filter((tool) => !tool.annotations.readOnlyHint).map((tool) => tool.name)).toEqual(['create_item', 'update_item', 'delete_item']);
  });

  it('search finds entries and fetch opens them', () => {
    const { results } = readTool(tables(), 'search', { query: 'Vererbung' }, 'https://study.example');
    expect(results[0]).toMatchObject({ id: 'note:n1', title: 'Vererbung', url: 'https://study.example/#/notes/n1' });
    expect(readTool(tables(), 'fetch', { id: 'note:n1' }, 'https://study.example').text).toBe('Der ganze Text');
    expect(readTool(tables(), 'fetch', { id: 'note:weg' }, '').error).toBeTruthy();
  });

  it('sends only the changed columns, with the rules of the app', () => {
    const { changes } = writeTool(tables(), 'update_item', { type: 'homework', id: 'h1', fields: { done: true } });
    const [done, next] = changes.homework;
    expect(Object.keys(done).sort()).toEqual(['done', 'done_at', 'id', 'updated_at']);
    expect(next).toMatchObject({ title: 'Blatt 3', due_date: '2027-01-15', done: false });
    expect(Object.keys(changes)).toEqual(['homework']);
  });

  it('asks before deleting and before renaming a note', () => {
    const asked = writeTool(tables(), 'delete_item', { type: 'module', id: 'm1' });
    expect(asked.changes).toBeUndefined();
    expect(asked.ask).toMatchObject({ done: false, warning: 'Löscht auch 2 Einträge in diesem Modul.' });
    const { changes } = writeTool(tables(), 'delete_item', { type: 'module', id: 'm1', confirm: true });
    expect(changes.modules[0]).toMatchObject({ id: 'm1', deleted_at: expect.any(Number) });
    expect(changes.homework[0].deleted_at).toBeGreaterThan(1);

    const rename = { type: 'note', id: 'n1', fields: { title: 'Neu' } };
    expect(writeTool(tables(), 'update_item', rename).ask).toBeTruthy();
    const renamed = writeTool(tables(), 'update_item', { ...rename, confirm: true });
    expect(renamed.changes.notes.find((n) => n.id === 'n2').body).toBe('siehe [[Neu]]');
  });

  it('changes nothing but the free days in the settings', () => {
    const { changes } = writeTool(tables(), 'create_item', { type: 'free_day', fields: { from: '2027-02-01', to: '2027-02-05', label: 'Ferien' } });
    expect(Object.keys(changes)).toEqual(['free_days']);
    expect(changes.free_days).toHaveLength(1);
  });

  it('keeps nothing of one user for the next', () => {
    writeTool(tables(), 'update_item', { type: 'homework', id: 'h1', fields: { important: true } });
    const empty = Object.fromEntries(Object.keys(tables()).map((name) => [name, []]));
    const { changes } = writeTool(empty, 'create_item', { type: 'homework', fields: { title: 'Eigenes' } });
    expect(changes.homework.map((h) => h.title)).toEqual(['Eigenes']);
    expect(changes.notes).toBeUndefined();
  });
});

function call(handler, { method = 'POST', url = '/', headers = {}, body } = {}) {
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(text) {
      this.body = text ? JSON.parse(text) : undefined;
    },
  };
  return handler({ method, url, headers: { host: 'study.example', ...headers }, body }, res).then(() => res);
}

/** The Data API: answers each connector function from `answers`. */
function stubNeon(answers) {
  const calls = [];
  vi.stubGlobal('fetch', async (url, init) => {
    if (String(url).endsWith('/token/anonymous')) return Response.json({ token: 'anon', expires_at: Date.now() / 1000 + 900 });
    const name = String(url).split('/rpc/')[1];
    calls.push([name, JSON.parse(init.body)]);
    return name in answers ? Response.json(answers[name]) : Response.json({ code: 'PGRST202' }, { status: 404 });
  });
  return calls;
}

const rpc = (method, params, token = TOKEN) =>
  call(mcp, { url: '/api/mcp', headers: token ? { authorization: `Bearer ${token}` } : {}, body: { jsonrpc: '2.0', id: 1, method, params } });

describe('connector: endpoints', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('publishes matching metadata under the public addresses', async () => {
    const resource = (await call(oauth, { method: 'GET', url: '/.well-known/oauth-protected-resource' })).body;
    const server = (await call(oauth, { method: 'GET', url: '/api/oauth?do=server' })).body;
    expect(resource.resource).toBe('https://study.example/mcp');
    expect(resource.authorization_servers).toEqual([server.issuer]);
    expect(server.code_challenge_methods_supported).toEqual(['S256']);
  });

  it('registers known apps and swaps codes and refresh tokens', async () => {
    const reg = await call(oauth, { url: '/oauth/register', body: { client_name: 'Claude', redirect_uris: [CLAUDE] } });
    expect(reg.statusCode).toBe(201);
    expect((await call(oauth, { url: '/oauth/register', body: { redirect_uris: ['https://evil.example/cb'] } })).statusCode).toBe(400);

    stubNeon({ connector_exchange: { access: 'read', access_token: 'a', refresh_token: 'r', expires_in: 3600 }, connector_refresh: null });
    const form = `grant_type=authorization_code&code=c&client_id=${reg.body.client_id}&redirect_uri=${encodeURIComponent(CLAUDE)}&code_verifier=v`;
    expect((await call(oauth, { url: '/oauth/token', body: form })).body).toEqual({ access_token: 'a', token_type: 'Bearer', expires_in: 3600, refresh_token: 'r', scope: 'read' });
    const refused = await call(oauth, { url: '/oauth/token', body: { grant_type: 'refresh_token', refresh_token: 'alt', client_id: 'x' } });
    expect([refused.statusCode, refused.body.error]).toEqual([400, 'invalid_grant']);
  });

  it('asks for the sign-in without a valid token, but not when the database is down', async () => {
    stubNeon({ connector_access: null, connector_read: null });
    for (const res of [await rpc('initialize', {}, null), await rpc('initialize', {}), await rpc('tools/call', { name: 'get_overview' })]) {
      expect(res.statusCode).toBe(401);
      expect(res.headers['WWW-Authenticate']).toContain('resource_metadata="https://study.example/.well-known/oauth-protected-resource"');
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubNeon({});
    expect((await rpc('tools/list')).statusCode).toBe(503);
  });

  it('a read-only connection cannot change anything', async () => {
    const calls = stubNeon({ connector_read: { access: 'read', tables: tables() } });
    const res = await rpc('tools/call', { name: 'create_item', arguments: { type: 'homework', fields: { title: 'x' } } });
    expect(res.body.result.isError).toBe(true);
    expect(calls.map(([name]) => name)).toEqual(['connector_read']);
  });

  it('saves what a connection with write access creates', async () => {
    const calls = stubNeon({ connector_read: { access: 'write', tables: tables() }, connector_write: { written: 1 } });
    const res = await rpc('tools/call', { name: 'create_item', arguments: { type: 'exam', fields: { title: 'Mathe', date: '2027-01-14', moduleId: 'M326' } } });
    expect(JSON.parse(res.body.result.content[0].text)).toMatchObject({ done: true, item: { title: 'Mathe', moduleId: 'm1' } });
    expect(calls[1][1].p_changes.exams[0]).toMatchObject({ title: 'Mathe', date: '2027-01-14', module_id: 'm1' });
  });
});
