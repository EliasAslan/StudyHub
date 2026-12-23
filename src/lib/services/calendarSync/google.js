/**
 * Google Calendar with Google's OAuth popup (own answer page
 * /oauth-callback.html, so it works even when Google's pages cut the link to
 * the opener). Scopes:
 *  - calendar.app.created: create the "Study Hub" calendar and manage only
 *    the events in calendars this app created,
 *  - calendar.events: read the events of all the account's calendars
 *    (own, shared, holidays) with their titles, reminders and guests, and
 *    add, change or delete them from Study Hub,
 *  - calendar.freebusy: fallback when events access was not granted,
 *  - calendar.calendarlist.readonly: list the calendars (to show and
 *    toggle them), and find a "Study Hub" calendar made earlier (other
 *    device, after disconnecting) instead of adding another.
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

/**
 * Reminder setting of mirrored entries: 'default' (the calendar's own),
 * 'none', or minutes before the start (all-day: before midnight).
 */
export function reminderBody(setting) {
  if (setting == null || setting === 'default') return null;
  if (setting === 'none') return { useDefault: false, overrides: [] };
  const minutes = Number(setting);
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  return { useDefault: false, overrides: [{ method: 'popup', minutes: Math.min(40320, Math.round(minutes)) }] };
}

function body(ev) {
  const base = {
    summary: ev.summary,
    description: ev.description ? `${ev.description}\n\nAus Study Hub` : 'Aus Study Hub',
    status: 'confirmed',
    extendedProperties: { private: { studyhubUid: ev.uid } },
  };
  const reminders = reminderBody(ev.reminder);
  if (reminders) base.reminders = reminders;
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

/** Google's fixed event colours (colorId 1–11), as its web calendar shows them. */
export const EVENT_COLORS = {
  1: { name: 'Lavendel', hex: '#7986cb' },
  2: { name: 'Salbei', hex: '#33b679' },
  3: { name: 'Weintraube', hex: '#8e24aa' },
  4: { name: 'Flamingo', hex: '#e67c73' },
  5: { name: 'Banane', hex: '#f6bf26' },
  6: { name: 'Mandarine', hex: '#f4511e' },
  7: { name: 'Pfau', hex: '#039be5' },
  8: { name: 'Graphit', hex: '#616161' },
  9: { name: 'Heidelbeere', hex: '#3f51b5' },
  10: { name: 'Basilikum', hex: '#0b8043' },
  11: { name: 'Tomate', hex: '#d50000' },
};

const WRITE_ROLES = new Set(['owner', 'writer']);

function isOwnCalendar(c, ownId) {
  return c.id === ownId || (c.summary === CAL_NAME && (c.description || '') === CAL_DESCRIPTION);
}

/** Shape of one calendar of the list (pure, for tests). */
export function calendarShape(c) {
  return {
    id: c.id,
    name: c.summaryOverride || c.summary || c.id,
    color: c.backgroundColor || '#039be5',
    primary: !!c.primary,
    writable: WRITE_ROLES.has(c.accessRole),
    // Ticked in Google's own list: shown here at first, too.
    selected: c.selected !== false,
    defaultReminders: (c.defaultReminders || []).map((r) => ({ method: r.method || 'popup', minutes: Number(r.minutes) || 0 })),
  };
}

/**
 * The calendars of the account as Google lists them (own, shared,
 * subscribed such as holidays), without the "Study Hub" mirror. Falls back
 * to the main calendar when the list may not be read (older sign-ins).
 */
export async function calendars(ownId = '') {
  const out = [];
  let pageToken = '';
  try {
    do {
      const page = await api(`/users/me/calendarList${pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      for (const c of page?.items || []) {
        if (c.deleted || c.hidden || isOwnCalendar(c, ownId)) continue;
        out.push(calendarShape(c));
      }
      pageToken = page?.nextPageToken || '';
    } while (pageToken);
  } catch (e) {
    if (e.status !== 403 && e.status !== 401) throw e;
    return [{ id: 'primary', name: 'Hauptkalender', color: '#039be5', primary: true, writable: true, selected: true, defaultReminders: [] }];
  }
  // Main calendar first, then the others by name, like Google.
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || Number(b.writable) - Number(a.writable) || a.name.localeCompare(b.name, 'de'));
}

/** One Google event as Study Hub shows it (pure, for tests). */
export function eventShape(e, cal) {
  const allDay = !!e.start?.date;
  const writable = cal?.writable !== false;
  const own = !e.organizer || e.organizer.self === true;
  const me = (e.attendees || []).find((a) => a.self);
  return {
    provider: 'google',
    source: 'Google',
    eventId: e.id,
    calendarId: cal?.id || 'primary',
    calendarName: cal?.name || 'Hauptkalender',
    calendarColor: cal?.color || '',
    color: (e.colorId && EVENT_COLORS[e.colorId]?.hex) || cal?.color || '',
    colorId: e.colorId || '',
    title: e.summary || '(Ohne Titel)',
    description: e.description || '',
    location: e.location || '',
    allDay,
    start: allDay ? e.start.date : e.start?.dateTime,
    end: allDay ? e.end?.date : e.end?.dateTime,
    date: allDay ? e.start.date : undefined,
    endDate: allDay ? e.end?.date : undefined,
    free: e.transparency === 'transparent',
    visibility: e.visibility || 'default',
    recurring: !!e.recurringEventId,
    // Invited by someone else: the answer is ours, the event is theirs.
    canRespond: writable && !own && !!me,
    response: me?.responseStatus || '',
    editable: writable && (own || !!e.guestsCanModify),
    deletable: writable,
    reminders: {
      useDefault: e.reminders ? e.reminders.useDefault !== false : true,
      overrides: (e.reminders?.overrides || []).map((r) => ({ method: r.method || 'popup', minutes: Number(r.minutes) || 0 })),
    },
    defaultReminders: cal?.defaultReminders || [],
    guests: (e.attendees || [])
      .filter((a) => !a.resource)
      .map((a) => ({ email: a.email || '', name: a.displayName || '', status: a.responseStatus || 'needsAction', organizer: !!a.organizer, self: !!a.self, optional: !!a.optional })),
    guestsCanInvite: e.guestsCanInviteOthers !== false,
    organizer: e.organizer?.self ? '' : e.organizer?.displayName || e.organizer?.email || '',
    link: e.htmlLink || '',
  };
}

/**
 * Events of the account's calendars with titles, for the planner. Timed
 * events carry ISO start/end; all-day ones `date`/`endDate` (end exclusive).
 * Returns the calendar list too, so the app can show and toggle them.
 */
export async function externalEvents(timeMin, timeMax, ownId = '') {
  const cals = await calendars(ownId);
  const events = [];
  let anyRead = false;
  for (const cal of cals) {
    let items;
    try {
      items = await listEvents(cal.id, timeMin, timeMax);
      anyRead = true;
    } catch (e) {
      if (e.status === 403 || e.status === 401 || e.status === 404) continue;
      throw e;
    }
    for (const e of items) {
      if (e.status === 'cancelled' || declined(e) || e.extendedProperties?.private?.studyhubUid) continue;
      events.push(eventShape(e, cal));
    }
  }
  // Events access not granted (unticked on Google's consent page): busy times only.
  if (!anyRead) return { events: [], busy: await busy(timeMin, timeMax), calendars: cals };
  return { events, busy: null, calendars: cals };
}

/** Reminders as Google takes them. */
function remindersBody(r) {
  if (!r) return undefined;
  if (r.useDefault) return { useDefault: true };
  const seen = new Set();
  const overrides = [];
  for (const o of r.overrides || []) {
    const minutes = Math.max(0, Math.min(40320, Math.round(Number(o.minutes) || 0)));
    const method = o.method === 'email' ? 'email' : 'popup';
    if (seen.has(`${method}:${minutes}`)) continue;
    seen.add(`${method}:${minutes}`);
    overrides.push({ method, minutes });
  }
  return { useDefault: false, overrides: overrides.slice(0, 5) };
}

/** How often a new event can repeat. */
export const REPEATS = [
  { value: '', label: 'Einmalig' },
  { value: 'daily', label: 'Jeden Tag', rule: 'FREQ=DAILY' },
  { value: 'weekly', label: 'Jede Woche', rule: 'FREQ=WEEKLY' },
  { value: 'biweekly', label: 'Alle 2 Wochen', rule: 'FREQ=WEEKLY;INTERVAL=2' },
  { value: 'monthly', label: 'Jeden Monat', rule: 'FREQ=MONTHLY' },
  { value: 'yearly', label: 'Jedes Jahr', rule: 'FREQ=YEARLY' },
];

/** RRULE for {every, until}; `until` (YYYY-MM-DD) is the last possible day. */
export function recurrenceRule(repeat, allDay = false) {
  const rule = REPEATS.find((r) => r.value && r.value === repeat?.every)?.rule;
  if (!rule) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(repeat.until || '')) return `RRULE:${rule}`;
  const [y, m, d] = repeat.until.split('-').map(Number);
  // Whole days end with a date, timed events with an instant in UTC.
  const until = allDay
    ? repeat.until.replaceAll('-', '')
    : new Date(y, m - 1, d, 23, 59, 59).toISOString().replace(/[-:]|\.\d{3}/g, '');
  return `RRULE:${rule};UNTIL=${until}`;
}

/**
 * Guest list for a change: Google keeps the answers. The dialog may hold an
 * older copy, and a PATCH replaces the whole list, so every known guest goes
 * back exactly as Google has them now (pure, for tests).
 */
export function mergeAttendees(current = [], guests = []) {
  const known = new Map(current.map((a) => [String(a.email || '').toLowerCase(), a]));
  const next = guests.map((g) => known.get(String(g.email || '').toLowerCase()) || { email: g.email, ...(g.optional ? { optional: true } : {}) });
  const kept = new Set(next.map((a) => a.email));
  // Rooms are not shown as guests, so they cannot have been removed here.
  return [...next, ...current.filter((a) => a.resource && !kept.has(a.email))];
}

/** The writable fields of an event, from the dialog (pure, for tests). */
export function eventPatch({ title, date, endDate, startIso, endIso, allDay, description, location, reminders, guests, colorId, free, visibility, repeat, timeZone }) {
  const body = { summary: title };
  if (allDay) {
    body.start = { date };
    body.end = { date: endDate };
  } else {
    body.start = { dateTime: startIso };
    body.end = { dateTime: endIso };
  }
  const rule = recurrenceRule(repeat, allDay);
  if (rule) {
    body.recurrence = [rule];
    // A series needs the zone, or it would shift by an hour with summer time.
    if (!allDay) {
      const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      body.start.timeZone = zone;
      body.end.timeZone = zone;
    }
  }
  if (description !== undefined) body.description = description;
  if (location !== undefined) body.location = location;
  if (reminders) body.reminders = remindersBody(reminders);
  if (guests) body.attendees = guests.map((g) => ({ email: g.email, ...(g.optional ? { optional: true } : {}), ...(g.status && g.status !== 'needsAction' ? { responseStatus: g.status } : {}) }));
  if (colorId !== undefined) body.colorId = colorId || null;
  if (free !== undefined) body.transparency = free ? 'transparent' : 'opaque';
  if (visibility !== undefined) body.visibility = visibility || 'default';
  return body;
}

function sendUpdatesParam(notify) {
  return `?sendUpdates=${notify ? 'all' : 'none'}`;
}

/**
 * Change an event of one of the account's calendars. `next.calendarId`
 * different from the event's moves it there first.
 */
export async function updateExternal(ev, next) {
  let cal = ev.calendarId || 'primary';
  if (next.calendarId && next.calendarId !== cal) {
    await api(`/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(ev.eventId)}/move?destination=${encodeURIComponent(next.calendarId)}`, { method: 'POST' });
    cal = next.calendarId;
  }
  const path = `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(ev.eventId)}`;
  const body = eventPatch(next);
  if (next.guests) body.attendees = mergeAttendees((await api(path))?.attendees, next.guests);
  await api(`${path}${sendUpdatesParam(next.notify)}`, { method: 'PATCH', body });
}

/** Answer an invitation: 'accepted', 'tentative' or 'declined'. The organizer hears about it. */
export async function respondExternal(ev, response) {
  const path = `/calendars/${encodeURIComponent(ev.calendarId || 'primary')}/events/${encodeURIComponent(ev.eventId)}`;
  const attendees = (await api(path))?.attendees || [];
  if (!attendees.some((a) => a.self)) throw new Error('Du stehst nicht mehr auf der Gästeliste.');
  await api(`${path}${sendUpdatesParam(true)}`, {
    method: 'PATCH',
    body: { attendees: attendees.map((a) => (a.self ? { ...a, responseStatus: response } : a)) },
  });
}

/** Add a new event to one of the account's calendars. */
export async function createExternal(next) {
  const cal = next.calendarId || 'primary';
  const created = await api(`/calendars/${encodeURIComponent(cal)}/events${sendUpdatesParam(next.notify)}`, { method: 'POST', body: eventPatch(next) });
  return created?.id || '';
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
