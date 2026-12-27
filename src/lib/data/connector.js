/**
 * The connector: Study Hub inside Claude, ChatGPT and other apps that speak
 * MCP. Shared by the consent page (/connect), the settings and the api/
 * functions. Pure and DOM-free.
 *
 * Client ids are not stored anywhere: an id is the registered name and
 * redirect addresses themselves, encoded. Anyone may register, as OAuth's
 * dynamic registration intends, so only the addresses of known apps are
 * accepted. A code can therefore never be sent to a stranger's website.
 */

/** Hosted apps: where their sign-in returns to. */
const APPS = [
  { label: 'Claude', test: (u) => ['claude.ai', 'claude.com'].includes(u.hostname) && u.pathname === '/api/mcp/auth_callback' },
  {
    label: 'ChatGPT',
    test: (u) => u.hostname === 'chatgpt.com' && (u.pathname === '/connector_platform_oauth_redirect' || u.pathname.startsWith('/connector/oauth/')),
  },
  { label: 'Gemini', test: (u) => u.hostname === 'oauth-redirect.googleusercontent.com' && u.pathname.startsWith('/r/') },
];
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_NAME = 60;

export const ACCESS_LEVELS = [
  { id: 'read', label: 'Nur lesen', hint: 'Fragen beantworten, zusammenfassen, abfragen. Ändern geht nicht.' },
  { id: 'write', label: 'Lesen und schreiben', hint: 'Zusätzlich Einträge anlegen, ändern und löschen.' },
];

function parse(uri) {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

/**
 * Who a redirect address belongs to: {label, local}, or null when it is not
 * accepted. `local` is a program on the user's own computer (Claude Code, …).
 */
export function redirectOwner(uri) {
  const url = parse(uri);
  if (!url || url.username || url.password || url.hash) return null;
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return { label: '', local: true };
  if (url.protocol !== 'https:' || url.port) return null;
  const app = APPS.find((a) => a.test(url));
  return app ? { label: app.label, local: false } : null;
}

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** Returns {clientId, name, redirectUris}, or null when no address is accepted. */
export function registerClient({ name, redirectUris }) {
  const uris = (Array.isArray(redirectUris) ? redirectUris : []).filter((u) => typeof u === 'string' && redirectOwner(u)).slice(0, 5);
  if (!uris.length) return null;
  const cleanName = (typeof name === 'string' ? name : '').trim().slice(0, MAX_NAME);
  return { clientId: toBase64Url(JSON.stringify([cleanName, uris])), name: cleanName, redirectUris: uris };
}

export function readClient(clientId) {
  try {
    const [name, uris] = JSON.parse(fromBase64Url(clientId));
    if (typeof name !== 'string' || !Array.isArray(uris)) return null;
    return { name: name.slice(0, MAX_NAME), redirectUris: uris.filter((u) => typeof u === 'string') };
  } catch {
    return null;
  }
}

/** Programs on the computer pick a free port each time, so theirs is ignored (RFC 8252). */
function sameRedirect(registered, requested) {
  if (registered === requested) return true;
  const a = parse(registered);
  const b = parse(requested);
  if (!a || !b || !redirectOwner(registered)?.local || !redirectOwner(requested)?.local) return false;
  return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

/**
 * Check the query of an authorization request. Returns {error} with a text
 * for the user, or {clientId, clientName, local, redirectUri, challenge, state}.
 */
export function readAuthorizeRequest(params) {
  const broken = { error: 'Diese Anfrage ist unvollständig. Starte das Verbinden in der anderen App noch einmal.' };
  const clientId = params.get('client_id') || '';
  const redirectUri = params.get('redirect_uri') || '';
  const client = readClient(clientId);
  const owner = redirectOwner(redirectUri);
  if (!client || !owner || !client.redirectUris.some((u) => sameRedirect(u, redirectUri))) return broken;
  const challenge = params.get('code_challenge') || '';
  if (params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return broken;
  return {
    clientId,
    // A hosted app is named after its address, not after what it calls itself.
    clientName: owner.label || client.name || 'Programm auf diesem Computer',
    local: owner.local,
    redirectUri,
    challenge,
    state: params.get('state'),
  };
}

/** The address that returns to the app, with a code or an error. */
export function authorizeResponse(request, issuer, result) {
  const url = new URL(request.redirectUri);
  for (const [key, value] of Object.entries(result)) url.searchParams.set(key, value);
  if (request.state !== null) url.searchParams.set('state', request.state);
  url.searchParams.set('iss', issuer);
  return url.toString();
}
