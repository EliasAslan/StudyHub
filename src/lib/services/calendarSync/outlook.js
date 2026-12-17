/**
 * Outlook / Microsoft 365 calendar through Microsoft Graph. Sign-in is the
 * OAuth 2.0 authorization-code flow with PKCE in a popup (a "Single-page
 * application" registration, no secret). The popup lands on
 * /oauth-callback.html, which hands the code back with postMessage.
 * Needs VITE_MS_CLIENT_ID; the redirect URI <origin>/oauth-callback.html
 * must be registered as SPA redirect.
 */

import { toInstant } from '../calendarExport.js';
import { readSecret, saveSecret, removeSecret } from '../ai/secrets.js';

const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPES = 'offline_access Calendars.ReadWrite';
const LEGACY_REFRESH_KEY = 'studyhub_ms_refresh_v1';
const REFRESH_SECRET_ID = 'oauth:outlook:refresh';

export const id = 'outlook';
export const label = 'Outlook';

export function clientId() {
  return import.meta.env?.VITE_MS_CLIENT_ID || '';
}

export function configured() {
  return !!clientId();
}

let token = null; // {value, expiresAt}

function redirectUri() {
  return `${window.location.origin}/oauth-callback.html`;
}

function base64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function pkcePair() {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = base64url(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(digest) };
}

async function readRefresh() {
  try {
    const stored = await readSecret(REFRESH_SECRET_ID);
    if (stored) return stored;
    const legacy = typeof localStorage !== 'undefined' ? localStorage.getItem(LEGACY_REFRESH_KEY) || '' : '';
    if (legacy) {
      await saveSecret(REFRESH_SECRET_ID, legacy);
      try {
        localStorage.removeItem(LEGACY_REFRESH_KEY);
      } catch {}
      return legacy;
    }
    return '';
  } catch {
    return '';
  }
}

async function writeRefresh(value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(LEGACY_REFRESH_KEY);
  } catch {}
  try {
    if (value) await saveSecret(REFRESH_SECRET_ID, value);
    else await removeSecret(REFRESH_SECRET_ID);
  } catch {}
}

export function hasToken() {
  return !!token && token.expiresAt > Date.now() + 60_000;
}

async function tokenRequest(params) {
  const res = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), scope: SCOPES, ...params }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw Object.assign(new Error(data?.error_description?.split('\r\n')[0] || 'Microsoft hat den Zugriff nicht erlaubt.'), { code: data?.error || 'AUTH' });
  }
  token = { value: data.access_token, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  if (data.refresh_token) await writeRefresh(data.refresh_token);
  return true;
}

/** Popup sign-in. Must start from a click (popup blockers). */
export async function authorize({ interactive = true } = {}) {
  const refresh = await readRefresh();
  if (refresh) {
    try {
      return await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, redirect_uri: redirectUri() });
    } catch {
      await writeRefresh('');
    }
  }
  if (!interactive) throw Object.assign(new Error('Outlook-Verbindung abgelaufen.'), { code: 'TOKEN' });
  const { verifier, challenge } = await pkcePair();
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const url = `${AUTHORITY}/authorize?${new URLSearchParams({
    client_id: clientId(),
    response_type: 'code',
    redirect_uri: redirectUri(),
    response_mode: 'query',
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })}`;
  const popup = window.open(url, 'studyhub-ms-login', 'width=520,height=680');
  if (!popup) throw Object.assign(new Error('Das Anmeldefenster wurde blockiert.'), { code: 'POPUP' });
  const code = await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(Object.assign(new Error('Anmeldung abgebrochen.'), { code: 'POPUP' }));
      }
    }, 500);
    function onMessage(event) {
      if (event.origin !== window.location.origin || event.data?.type !== 'studyhub-oauth') return;
      cleanup();
      if (event.data.state !== state) reject(new Error('Antwort passt nicht zur Anmeldung.'));
      else if (event.data.error) reject(Object.assign(new Error(event.data.error_description || event.data.error), { code: event.data.error }));
      else resolve(event.data.code);
    }
    function cleanup() {
      clearInterval(timer);
      window.removeEventListener('message', onMessage);
      try {
        popup.close();
      } catch {}
    }
    window.addEventListener('message', onMessage);
  });
  return tokenRequest({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri() });
}

export function signOut() {
  token = null;
  void writeRefresh('');
}

async function api(path, { method = 'GET', body } = {}) {
  if (!hasToken()) await authorize({ interactive: false });
  const res = await fetch(path.startsWith('http') ? path : `${GRAPH}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token.value}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || `Outlook: Fehler ${res.status}`), { status: res.status });
  return data;
}

export async function ensureCalendar(knownId) {
  if (knownId) {
    try {
      await api(`/me/calendars/${encodeURIComponent(knownId)}`);
      return knownId;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
  }
  const list = await api(`/me/calendars?$filter=${encodeURIComponent("name eq 'Study Hub'")}`);
  if (list?.value?.[0]?.id) return list.value[0].id;
  const cal = await api('/me/calendars', { method: 'POST', body: { name: 'Study Hub' } });
  return cal.id;
}

function body(ev) {
  const base = {
    subject: ev.summary,
    body: { contentType: 'text', content: ev.description ? `${ev.description}\n\nAus Study Hub` : 'Aus Study Hub' },
    categories: ev.categories ? [ev.categories] : [],
    isReminderOn: false,
  };
  if (ev.allDay) {
    // All-day events need midnight-to-midnight in the event's time zone.
    const zone = 'UTC';
    return { ...base, isAllDay: true, start: { dateTime: `${ev.date}T00:00:00`, timeZone: zone }, end: { dateTime: `${nextDay(ev.date)}T00:00:00`, timeZone: zone } };
  }
  return {
    ...base,
    isAllDay: false,
    start: { dateTime: toInstant(ev.date, ev.startMin).toISOString().replace('Z', ''), timeZone: 'UTC' },
    end: { dateTime: toInstant(ev.date, ev.endMin).toISOString().replace('Z', ''), timeZone: 'UTC' },
  };
}

function nextDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

/** Graph has no client-chosen event ids: update when known, otherwise create. */
export async function upsertEvent(calendarId, ev, remoteId = null) {
  if (remoteId) {
    try {
      await api(`/me/events/${encodeURIComponent(remoteId)}`, { method: 'PATCH', body: body(ev) });
      return remoteId;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
  }
  if (!ev?.uid) throw new Error('Outlook-Ereignis hat keine stabile Study-Hub-ID.');
  // Microsoft Graph uses transactionId to deduplicate retried POST requests.
  // This matters when the server creates an event but the response is lost:
  // the next sync can safely retry without creating a second calendar entry.
  const created = await api(`/me/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: 'POST',
    body: { ...body(ev), transactionId: String(ev.uid) },
  });
  return created.id;
}

export async function deleteEvent(_calendarId, remoteId) {
  try {
    await api(`/me/events/${encodeURIComponent(remoteId)}`, { method: 'DELETE' });
  } catch (e) {
    if (e.status !== 404) throw e;
  }
}

/** Busy ranges from all calendars except Study Hub's own, via calendarView. */
export async function busy(timeMin, timeMax, ownCalendarId = '') {
  const params = new URLSearchParams({
    startDateTime: timeMin.toISOString(),
    endDateTime: timeMax.toISOString(),
    $select: 'start,end,showAs,isAllDay,isCancelled',
    $top: '200',
  });
  const data = await api(`/me/calendarView?${params}`);
  const own = ownCalendarId ? await api(`/me/calendars/${encodeURIComponent(ownCalendarId)}/calendarView?${params}`).catch(() => ({ value: [] })) : { value: [] };
  const ownIds = new Set((own?.value || []).map((e) => e.id));
  return (data?.value || [])
    .filter((e) => !e.isCancelled && !e.isAllDay && e.showAs !== 'free' && !ownIds.has(e.id))
    .map((e) => ({ start: `${e.start.dateTime}Z`, end: `${e.end.dateTime}Z`, source: 'Outlook' }));
}

function graphShape(e) {
  const allDay = !!e.isAllDay;
  const iso = (t) => (t?.dateTime ? `${t.dateTime.replace(/\.\d+$/, '')}Z` : '');
  return {
    allDay,
    start: allDay ? String(e.start?.dateTime || '').slice(0, 10) : iso(e.start),
    end: allDay ? String(e.end?.dateTime || '').slice(0, 10) : iso(e.end),
  };
}

/**
 * Events from all calendars except Study Hub's own, with titles. Graph
 * answers in UTC; all-day events keep their calendar dates.
 */
export async function externalEvents(timeMin, timeMax, ownCalendarId = '') {
  const params = new URLSearchParams({
    startDateTime: timeMin.toISOString(),
    endDateTime: timeMax.toISOString(),
    $select: 'subject,start,end,showAs,isAllDay,isCancelled,isOrganizer,webLink,responseStatus,seriesMasterId',
    $top: '500',
  });
  const data = await api(`/me/calendarView?${params}`);
  const own = ownCalendarId ? await api(`/me/calendars/${encodeURIComponent(ownCalendarId)}/calendarView?${params}`).catch(() => ({ value: [] })) : { value: [] };
  const ownIds = new Set((own?.value || []).map((e) => e.id));
  const events = (data?.value || [])
    .filter((e) => !e.isCancelled && !ownIds.has(e.id) && e.responseStatus?.response !== 'declined')
    .map((e) => {
      const t = graphShape(e);
      return {
        provider: 'outlook',
        source: 'Outlook',
        eventId: e.id,
        calendarId: '',
        title: e.subject || '(Ohne Titel)',
        allDay: t.allDay,
        start: t.start,
        end: t.end,
        date: t.allDay ? t.start : undefined,
        endDate: t.allDay ? t.end : undefined,
        free: e.showAs === 'free',
        recurring: !!e.seriesMasterId,
        editable: e.isOrganizer !== false,
        link: e.webLink || '',
      };
    });
  return { events, busy: null };
}

export async function updateExternal(ev, { title, date, endDate, startIso, endIso, allDay }) {
  const body = allDay
    ? { subject: title, isAllDay: true, start: { dateTime: `${date}T00:00:00`, timeZone: 'UTC' }, end: { dateTime: `${endDate}T00:00:00`, timeZone: 'UTC' } }
    : { subject: title, isAllDay: false, start: { dateTime: startIso.replace('Z', ''), timeZone: 'UTC' }, end: { dateTime: endIso.replace('Z', ''), timeZone: 'UTC' } };
  await api(`/me/events/${encodeURIComponent(ev.eventId)}`, { method: 'PATCH', body });
}

export async function deleteExternal(ev) {
  await deleteEvent('', ev.eventId);
}

/** Mirrored events as they are now; Graph drops deleted ones, see mirrorEvent. */
export async function mirrorState(calendarId, timeMin, timeMax) {
  const params = new URLSearchParams({
    startDateTime: timeMin.toISOString(),
    endDateTime: timeMax.toISOString(),
    $select: 'subject,start,end,isAllDay,isCancelled',
    $top: '500',
  });
  const data = await api(`/me/calendars/${encodeURIComponent(calendarId)}/calendarView?${params}`);
  const out = {};
  for (const e of data?.value || []) out[e.id] = { cancelled: !!e.isCancelled, summary: e.subject || '', ...graphShape(e) };
  return out;
}

export async function mirrorEvent(_calendarId, remoteId) {
  try {
    const e = await api(`/me/events/${encodeURIComponent(remoteId)}?$select=subject,start,end,isAllDay,isCancelled`);
    return { cancelled: !!e.isCancelled, summary: e.subject || '', ...graphShape(e) };
  } catch (err) {
    if (err.status === 404) return { cancelled: true };
    throw err;
  }
}
