/**
 * Google Calendar through Google Identity Services (token flow in the
 * browser, no backend). Scopes:
 *  - calendar.app.created: create the "Study Hub" calendar and manage only
 *    the events in calendars this app created,
 *  - calendar.events: read the events of the main calendar with their
 *    titles, and change or delete them from Study Hub,
 *  - calendar.freebusy: fallback when events access was not granted.
 * The access token lives for an hour; it is kept in sessionStorage so a
 * reload within that hour needs no new sign-in.
 * Needs VITE_GOOGLE_CLIENT_ID (a Web OAuth client with this site's origin).
 */

import { googleEventId } from './diff.js';
import { toInstant } from '../calendarExport.js';
import { addDays } from '../../data/dates.js';

const GIS_URL = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/calendar/v3';
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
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
let gisPromise = null;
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

function loadGis() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Kein Browser.'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Google-Anmeldung konnte nicht geladen werden.'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

export function hasToken() {
  return !!token && token.expiresAt > Date.now() + 60_000;
}

/**
 * Ask Google for an access token. `interactive` shows the consent popup;
 * call it from a click. Without it Google may still answer silently when
 * the user granted access before and is signed in.
 */
export async function authorize({ interactive = true } = {}) {
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: SCOPES,
      prompt: interactive ? '' : 'none',
      callback: (resp) => {
        if (resp?.error || !resp?.access_token) {
          reject(Object.assign(new Error(resp?.error_description || 'Google hat den Zugriff nicht erlaubt.'), { code: resp?.error || 'AUTH' }));
          return;
        }
        storeToken({ value: resp.access_token, expiresAt: Date.now() + (Number(resp.expires_in) || 3600) * 1000 });
        resolve(true);
      },
      error_callback: (err) => reject(Object.assign(new Error('Google-Anmeldung abgebrochen.'), { code: err?.type || 'POPUP' })),
    });
    client.requestAccessToken();
  });
}

export function signOut() {
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token.value, () => {});
    } catch {}
  }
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

/** Find or create the calendar "Study Hub"; returns its id. */
export async function ensureCalendar(knownId) {
  if (knownId) {
    try {
      await api(`/calendars/${encodeURIComponent(knownId)}`);
      return knownId;
    } catch (e) {
      if (e.status !== 404 && e.status !== 403) throw e;
    }
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Zurich';
  const cal = await api('/calendars', { method: 'POST', body: { summary: 'Study Hub', description: 'Lernzeiten, Prüfungen und Fristen aus Study Hub', timeZone: zone } });
  return cal.id;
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
