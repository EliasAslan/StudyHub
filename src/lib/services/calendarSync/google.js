/**
 * Google Calendar with Google's OAuth popup (own answer page
 * /oauth-callback.html, so it works even when Google's pages cut the link to
 * the opener). Scopes:
 *  - calendar.app.created: create the "Study Hub" calendar and manage only
 *    the events in calendars this app created,
 *  - calendar.events: read the events of the main calendar with their
 *    titles, and change or delete them from Study Hub,
 *  - calendar.freebusy: fallback when events access was not granted,
 *  - calendar.calendarlist.readonly: find a "Study Hub" calendar made
 *    earlier (other device, after disconnecting) instead of adding another.
 * With the server helper (api/google-token.js) the sign-in lasts: a refresh
 * token renews access in the background. The access token itself lives for
 * an hour and is kept in sessionStorage.
 * Needs VITE_GOOGLE_CLIENT_ID (a Web OAuth client with this site's origin
 * and the redirect URI <origin>/oauth-callback.html).
 */

import { googleEventId } from './diff.js';
import { toInstant } from '../calendarExport.js';
import { addDays } from '../../data/dates.js';
import { readSecret, saveSecret, removeSecret } from '../ai/secrets.js';
import { openAuthPopup, randomState, redirectUri } from './oauthPopup.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const API = 'https://www.googleapis.com/calendar/v3';
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
].join(' ');

export const id = 'google';
export const label = 'Google Kalender';

export function clientId() {
  return import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';
}

export function configured() {
  return !!clientId();
}

const TOKEN_KEY = 'studyhub_google_token_v1';
let token = readStoredToken(); // {value, expiresAt}

function readStoredToken() {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return t?.value && t.expiresAt > Date.now() ? t : null;
  } catch {
    return null;
  }
}

function storeToken(t) {
  token = t;
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(t));
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function hasToken() {
  return !!token && token.expiresAt > Date.now() + 60_000;
}

/*
 * Two ways to sign in:
 *  - Lasting (when the site's /api/google-token has the client secret): a
 *    one-time popup gives a code, the server swaps it for a refresh token,
 *    and later access tokens come quietly in the background.
 *  - Fallback (local dev, no secret set): the token popup, good for an hour.
 */
const TOKEN_ENDPOINT = '/api/google-token';
const REFRESH_SECRET_ID = 'oauth:google:refresh';
let serverReady = null; // Promise<boolean>
let serverKnown = null; // its value, once known
let refreshKnown = null; // is a refresh token stored? (null: not read yet)

function serverAvailable() {
  if (serverReady) return serverReady;
  serverReady = fetch(TOKEN_ENDPOINT, { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.ready === true)
    .catch(() => false)
    .then((ready) => (serverKnown = ready));
  return serverReady;
}

/**
 * Find out before the click whether the server helper is there and a
 * sign-in is stored. Browsers allow a popup only right after a click; with
 * this done, "Verbinden" opens it without waiting first.
 */
export async function prepare() {
  if (!configured() || typeof window === 'undefined') return;
  await Promise.all([serverAvailable(), readRefresh()]);
}

// Ask early, so a click on "Verbinden" opens the popup without extra waiting.
if (typeof window !== 'undefined' && typeof fetch === 'function' && configured() && !import.meta.env?.VITEST) void serverAvailable();

async function readRefresh() {
  try {
    const value = (await readSecret(REFRESH_SECRET_ID)) || '';
    refreshKnown = !!value;
    return value;
  } catch {
    refreshKnown = false;
    return '';
  }
}

async function writeRefresh(value) {
  refreshKnown = !!value;
  try {
    if (value) await saveSecret(REFRESH_SECRET_ID, value);
    else await removeSecret(REFRESH_SECRET_ID);
  } catch {}
}

async function tokenFromServer(payload) {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XmlHttpRequest' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw Object.assign(new Error(data?.error_description || 'Google hat den Zugriff nicht erneuert.'), { code: data?.error || 'AUTH', status: res.status });
  }
  storeToken({ value: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 });
  if (data.refresh_token) await writeRefresh(data.refresh_token);
  return true;
}

/** True when a lasting sign-in is stored (no click needed after a reload). */
export async function hasLastingSignIn() {
  return !!(await readRefresh());
}

/**
 * Get an access token. With a stored refresh token this happens in the
 * background. Otherwise `interactive` opens Google's popup (call it from a
 * click); without it this fails and the app waits for one click.
 */
export async function authorize({ interactive = true } = {}) {
  // From a click with everything prepared: open the popup right away,
  // before any await, so the browser does not block it.
  if (interactive && refreshKnown === false && serverKnown !== null) return signInWithPopup(serverKnown);
  const refresh = await readRefresh();
  if (refresh) {
    try {
      return await tokenFromServer({ refresh_token: refresh });
    } catch (e) {
      // Revoked or expired (Google's test mode: after 7 days): ask again.
      if (e.status === 400 || e.status === 401) await writeRefresh('');
      if (!interactive) throw e;
    }
  }
  if (!interactive) throw Object.assign(new Error('Google-Verbindung abgelaufen.'), { code: 'TOKEN' });
  return signInWithPopup(await serverAvailable());
}

/**
 * Google's sign-in in a popup. With the server helper: a code (lasting
 * sign-in through a refresh token); without: an access token for an hour.
 */
async function signInWithPopup(withServer) {
  const state = randomState();
  const params = {
    client_id: clientId(),
    redirect_uri: redirectUri(),
    response_type: withServer ? 'code' : 'token',
    scope: SCOPES,
    include_granted_scopes: 'true',
    state,
  };
  // A refresh token only comes with offline access and a fresh consent.
  if (withServer) Object.assign(params, { access_type: 'offline', prompt: 'consent' });
  const answer = await openAuthPopup(`${AUTH_URL}?${new URLSearchParams(params)}`, {
    state,
    name: 'studyhub-google-login',
    cancelText: 'Die Google-Anmeldung wurde nicht abgeschlossen. Bitte nochmal verbinden und im Google-Fenster bis zum Ende bestätigen.',
  });
  if (withServer) {
    if (!answer.code) throw Object.assign(new Error('Google hat den Zugriff nicht erlaubt.'), { code: 'AUTH' });
    return tokenFromServer({ code: answer.code, redirect_uri: redirectUri() });
  }
  if (!answer.access_token) throw Object.assign(new Error('Google hat den Zugriff nicht erlaubt.'), { code: 'AUTH' });
  storeToken({ value: answer.access_token, expiresAt: Date.now() + (Number(answer.expires_in) || 3600) * 1000 });
  return true;
}

export function signOut() {
  void readRefresh().then((refresh) => {
    const value = refresh || token?.value;
    if (value) {
      fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(value)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }).catch(() => {});
    }
    return writeRefresh('');
  });
  storeToken(null);
}

async function api(path, { method = 'GET', body } = {}) {
  if (!hasToken()) throw Object.assign(new Error('Google-Verbindung abgelaufen.'), { code: 'TOKEN' });
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token.value}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (res.status === 401) storeToken(null);
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || `Google: Fehler ${res.status}`), { status: res.status });
  return data;
}

const CAL_NAME = 'Study Hub';
const CAL_DESCRIPTION = 'Lernzeiten, Prüfungen und Fristen aus Study Hub';

/** The "Study Hub" calendars this app made, as Google lists them. */
async function ownCalendars() {
  const found = [];
  let pageToken = '';
  do {
    const q = `?minAccessRole=owner&showHidden=true${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const page = await api(`/users/me/calendarList${q}`);
    for (const c of page?.items || []) {
      if (c.summary === CAL_NAME && (c.description || '') === CAL_DESCRIPTION) found.push(c.id);
    }
    pageToken = page?.nextPageToken || '';
  } while (pageToken);
  return found;
}

/**
 * Pick the calendar to keep among the found ones: the known one if present,
 * else the first. The others are copies an earlier Study Hub connection
 * made; they are removed so only one "Study Hub" calendar is left.
 */
export function pickCalendar(found, knownId) {
  const keep = knownId && found.includes(knownId) ? knownId : found[0] || '';
  return { keep, extra: found.filter((id) => id !== keep) };
}

/**
 * Find or create the calendar "Study Hub"; returns its id. An existing one
 * is reused, so connecting again (other device, after disconnecting) does
 * not add a second calendar, and duplicates from before are removed.
 */
export async function ensureCalendar(knownId) {
  const kept = await findCalendar(knownId, { removeExtra: true }).catch((e) => {
    // Older sign-ins lack the list scope: fall back to the known id.
    if (e.status !== 403) throw e;
    return null;
  });
  if (kept) return kept;
  if (kept === null && knownId) {
    try {
      await api(`/calendars/${encodeURIComponent(knownId)}`);
      return knownId;
    } catch (e) {
      if (e.status !== 404 && e.status !== 403) throw e;
    }
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Zurich';
  const cal = await api('/calendars', { method: 'POST', body: { summary: CAL_NAME, description: CAL_DESCRIPTION, timeZone: zone } });
  return cal.id;
}

/**
 * The existing "Study Hub" calendar to use ('' when there is none). Never
 * creates one. With `removeExtra`, other copies are deleted.
 */
export async function findCalendar(knownId, { removeExtra = false } = {}) {
  const { keep, extra } = pickCalendar(await ownCalendars(), knownId);
  if (removeExtra) {
    for (const id of extra) await api(`/calendars/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }
  return keep;
}

function body(ev) {
  const base = {
    summary: ev.summary,
    description: ev.description ? `${ev.description}\n\nAus Study Hub` : 'Aus Study Hub',
    status: 'confirmed',
    extendedProperties: { private: { studyhubUid: ev.uid } },
  };
  if (ev.allDay) return { ...base, start: { date: ev.date }, end: { date: addDays(ev.date, 1) } };
  return {
    ...base,
    start: { dateTime: toInstant(ev.date, ev.startMin).toISOString() },
    end: { dateTime: toInstant(ev.date, ev.endMin).toISOString() },
  };
}

/** Create or update by the stable id; returns the remote id. */
export async function upsertEvent(calendarId, ev) {
  const eventId = googleEventId(ev.uid);
  const cal = encodeURIComponent(calendarId);
  try {
    await api(`/calendars/${cal}/events/${eventId}`, { method: 'PUT', body: body(ev) });
  } catch (e) {
    if (e.status !== 404) throw e;
    try {
      await api(`/calendars/${cal}/events`, { method: 'POST', body: { ...body(ev), id: eventId } });
    } catch (e2) {
      // 409: an earlier, deleted event with this id; PUT revives it.
      if (e2.status !== 409) throw e2;
      await api(`/calendars/${cal}/events/${eventId}`, { method: 'PUT', body: body(ev) });
    }
  }
  return eventId;
}

export async function deleteEvent(calendarId, remoteId) {
  try {
    await api(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(remoteId)}`, { method: 'DELETE' });
  } catch (e) {
    if (e.status !== 404 && e.status !== 410) throw e;
  }
}

/** Busy ranges of the primary calendar between two instants. */
export async function busy(timeMin, timeMax) {
  const data = await api('/freeBusy', {
    method: 'POST',
    body: { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString(), items: [{ id: 'primary' }] },
  });
  return (data?.calendars?.primary?.busy || []).map((b) => ({ start: b.start, end: b.end, source: 'Google' }));
}

/** All events of one calendar between two instants (recurring ones expanded). */
async function listEvents(calendarId, timeMin, timeMax, { showDeleted = false } = {}) {
  const out = [];
  let pageToken = '';
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: 'true',
      maxResults: '250',
      showDeleted: showDeleted ? 'true' : 'false',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await api(`/calendars/${encodeURIComponent(calendarId)}/events?${params}`);
    out.push(...(data?.items || []));
    pageToken = data?.nextPageToken || '';
    if (!pageToken) break;
  }
  return out;
}

function declined(e) {
  return (e.attendees || []).some((a) => a.self && a.responseStatus === 'declined');
}

/**
 * Events of the main calendar with titles, for the planner. Timed events
 * carry ISO start/end; all-day ones `date`/`endDate` (end exclusive).
 */
export async function externalEvents(timeMin, timeMax) {
  let items;
  try {
    items = await listEvents('primary', timeMin, timeMax);
  } catch (e) {
    // Events access not granted (unticked on Google's consent page): busy times only.
    if (e.status === 403 || e.status === 401) return { events: [], busy: await busy(timeMin, timeMax) };
    throw e;
  }
  const events = items
    .filter((e) => e.status !== 'cancelled' && !declined(e) && !e.extendedProperties?.private?.studyhubUid)
    .map((e) => {
      const allDay = !!e.start?.date;
      return {
        provider: 'google',
        source: 'Google',
        eventId: e.id,
        calendarId: 'primary',
        title: e.summary || '(Ohne Titel)',
        allDay,
        start: allDay ? e.start.date : e.start?.dateTime,
        end: allDay ? e.end?.date : e.end?.dateTime,
        date: allDay ? e.start.date : undefined,
        endDate: allDay ? e.end?.date : undefined,
        free: e.transparency === 'transparent',
        recurring: !!e.recurringEventId,
        editable: !e.organizer || e.organizer.self === true || !!e.guestsCanModify,
        link: e.htmlLink || '',
      };
    });
  return { events, busy: null };
}

/** Change title and time of an event in the main calendar. */
export async function updateExternal(ev, { title, date, endDate, startIso, endIso, allDay }) {
  const body = { summary: title };
  if (allDay) {
    body.start = { date };
    body.end = { date: endDate };
  } else {
    body.start = { dateTime: startIso };
    body.end = { dateTime: endIso };
  }
  await api(`/calendars/${encodeURIComponent(ev.calendarId || 'primary')}/events/${encodeURIComponent(ev.eventId)}`, { method: 'PATCH', body });
}

export async function deleteExternal(ev) {
  await deleteEvent(ev.calendarId || 'primary', ev.eventId);
}

/**
 * The mirrored events as they are now in the "Study Hub" calendar, with
 * deleted ones marked `cancelled`. Keys are remote ids.
 */
export async function mirrorState(calendarId, timeMin, timeMax) {
  const items = await listEvents(calendarId, timeMin, timeMax, { showDeleted: true });
  const out = {};
  for (const e of items) out[e.id] = mirrorShape(e);
  return out;
}

function mirrorShape(e) {
  const allDay = !!e.start?.date;
  return {
    cancelled: e.status === 'cancelled',
    summary: e.summary || '',
    allDay,
    start: allDay ? e.start.date : e.start?.dateTime,
    end: allDay ? e.end?.date : e.end?.dateTime,
  };
}

/** One mirrored event (also when moved out of range or deleted). */
export async function mirrorEvent(calendarId, remoteId) {
  try {
    return mirrorShape(await api(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(remoteId)}`));
  } catch (e) {
    if (e.status === 404 || e.status === 410) return { cancelled: true };
    throw e;
  }
}
