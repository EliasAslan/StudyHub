/**
 * External calendars: one-way mirror of Study Hub into a "Study Hub"
 * calendar (Google first, then Outlook) and busy times read back for the
 * week planner. State per device in localStorage; the mirror is rebuilt
 * from Study Hub at any time, so nothing here is precious.
 */

import { writable, get } from 'svelte/store';
import * as google from './google.js';
import * as outlook from './outlook.js';
import { planPush, busyByDate } from './diff.js';
import { buildEvents } from '../calendarExport.js';
import { addDays, todayKey, dateKey } from '../../data/dates.js';

export const PROVIDERS = { google, outlook };
const KEY = 'studyhub_calendar_links_v1';
const BUSY_KEY = 'studyhub_calendar_busy_v1';
const RANGE_DAYS = 60;
const syncingProviders = new Set();

function blank() {
  return { connected: false, calendarId: '', mapping: {}, lastPushAt: null, lastError: '', pending: false, needsConfirm: false, include: { sessions: true, exams: true, homework: true } };
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      google: { ...blank(), ...(raw.google || {}) },
      outlook: { ...blank(), ...(raw.outlook || {}) },
    };
  } catch {
    return { google: blank(), outlook: blank() };
  }
}

function loadBusy() {
  try {
    const raw = JSON.parse(localStorage.getItem(BUSY_KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : { fetchedAt: null, byDate: {} };
  } catch {
    return { fetchedAt: null, byDate: {} };
  }
}

export const calendarLinks = writable(typeof localStorage === 'undefined' ? { google: blank(), outlook: blank() } : load());
export const calendarBusy = writable(typeof localStorage === 'undefined' ? { fetchedAt: null, byDate: {} } : loadBusy());
export const calendarSyncing = writable({ google: false, outlook: false });

calendarLinks.subscribe((v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
});
calendarBusy.subscribe((v) => {
  try {
    localStorage.setItem(BUSY_KEY, JSON.stringify(v));
  } catch {}
});

function patch(providerId, next) {
  calendarLinks.update((all) => ({ ...all, [providerId]: { ...all[providerId], ...next } }));
}

/** Persist each successful remote operation so a later retry resumes safely. */
function persistMappingEntry(providerId, uid, entry) {
  const current = get(calendarLinks)[providerId]?.mapping || {};
  patch(providerId, { mapping: { ...current, [uid]: entry } });
}

function removeMappingEntry(providerId, uid) {
  const current = { ...(get(calendarLinks)[providerId]?.mapping || {}) };
  delete current[uid];
  patch(providerId, { mapping: current });
}

export function anyConnected() {
  const links = get(calendarLinks);
  return Object.keys(PROVIDERS).some((p) => links[p]?.connected);
}

/** Connect from a click: sign in, create/find the calendar, push. */
export async function connect(providerId, getState) {
  const provider = PROVIDERS[providerId];
  if (!provider?.configured()) throw new Error(`${provider?.label || 'Kalender'} ist für diese Installation nicht eingerichtet.`);
  await provider.authorize({ interactive: true });
  const calendarId = await provider.ensureCalendar(get(calendarLinks)[providerId].calendarId);
  patch(providerId, { connected: true, calendarId, lastError: '' });
  await syncProvider(providerId, getState, { interactive: false });
}

export async function disconnect(providerId, { removeEvents = false } = {}) {
  const provider = PROVIDERS[providerId];
  const link = get(calendarLinks)[providerId];
  if (removeEvents && link.calendarId && provider.hasToken()) {
    for (const m of Object.values(link.mapping || {})) {
      try {
        await provider.deleteEvent(link.calendarId, m.remoteId);
      } catch {}
    }
  }
  provider.signOut();
  calendarLinks.update((all) => ({ ...all, [providerId]: blank() }));
  if (!anyConnected()) calendarBusy.set({ fetchedAt: null, byDate: {} });
}

export function setInclude(providerId, include) {
  patch(providerId, { include: { ...get(calendarLinks)[providerId].include, ...include }, pending: true });
}

/**
 * Push the next RANGE_DAYS days and refresh busy times. Without a valid
 * token and `interactive` false, it only marks the push as pending.
 */
export async function syncProvider(providerId, getState, { interactive = false } = {}) {
  const provider = PROVIDERS[providerId];
  const link = get(calendarLinks)[providerId];
  if (!link?.connected) return { skipped: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    patch(providerId, { pending: true });
    return { offline: true };
  }
  if (!provider.hasToken()) {
    try {
      await provider.authorize({ interactive });
    } catch (e) {
      // Google gives the browser no lasting sign-in: after a reload one click
      // ("Jetzt abgleichen") confirms again. Outlook keeps a refresh token.
      patch(providerId, {
        pending: true,
        lastError: interactive ? 'Anmeldung abgebrochen oder abgelaufen. Bitte erneut verbinden.' : '',
        needsConfirm: !interactive,
      });
      return { needsAuth: true };
    }
  }
  // Prevent manual sync, reconnect and debounced edits from racing each other.
  if (syncingProviders.has(providerId)) return { busy: true };
  syncingProviders.add(providerId);
  calendarSyncing.update((s) => ({ ...s, [providerId]: true }));
  try {
    const from = todayKey();
    const to = addDays(from, RANGE_DAYS);
    const events = buildEvents(getState(), { from, to, include: link.include });
    // Only mirror what is ahead; keep mappings of past events out of "remove".
    const mapping = Object.fromEntries(Object.entries(link.mapping || {}).filter(([, m]) => !m.date || m.date >= from));
    const plan = planPush(events, mapping);
    const next = { ...mapping };
    for (const { ev, hash } of [...plan.create, ...plan.update]) {
      const remoteId = await provider.upsertEvent(link.calendarId, ev, mapping[ev.uid]?.remoteId || null);
      next[ev.uid] = { remoteId, hash, date: ev.date };
      // Commit each mapping as soon as its remote event is confirmed. If a
      // later event fails, retries can update completed events rather than
      // creating them again (especially important for Outlook).
      persistMappingEntry(providerId, ev.uid, next[ev.uid]);
    }
    for (const { uid, remoteId } of plan.remove) {
      await provider.deleteEvent(link.calendarId, remoteId);
      delete next[uid];
      removeMappingEntry(providerId, uid);
    }
    patch(providerId, { mapping: next, lastPushAt: Date.now(), pending: false, lastError: '', needsConfirm: false });
    await refreshBusy(getState);
    return { created: plan.create.length, updated: plan.update.length, removed: plan.remove.length };
  } catch (e) {
    patch(providerId, { pending: true, lastError: e?.message || 'Abgleich fehlgeschlagen.' });
    throw e;
  } finally {
    syncingProviders.delete(providerId);
    calendarSyncing.update((s) => ({ ...s, [providerId]: false }));
  }
}

/** Busy times for the next weeks from every connected provider with a token. */
export async function refreshBusy() {
  const links = get(calendarLinks);
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - 7);
  const to = new Date(from);
  to.setDate(to.getDate() + 7 + 35);
  const ranges = [];
  for (const [pid, provider] of Object.entries(PROVIDERS)) {
    if (!links[pid]?.connected || !provider.hasToken()) continue;
    try {
      ranges.push(...(await provider.busy(from, to, links[pid].calendarId)));
    } catch {}
  }
  calendarBusy.set({ fetchedAt: Date.now(), byDate: busyByDate(ranges, (d) => dateKey(d)) });
}

/** Connected providers, in display order. */
export function connectedProviders(links = get(calendarLinks)) {
  return Object.keys(PROVIDERS).filter((p) => links[p]?.connected);
}

/** How many Study Hub entries are mirrored into a provider's calendar. */
export function mirroredCount(link) {
  return Object.keys(link?.mapping || {}).length;
}

/** Sync every connected provider (from a click: may ask to sign in again). */
export async function syncAll(getState, { interactive = true } = {}) {
  const results = {};
  for (const pid of connectedProviders()) {
    try {
      results[pid] = await syncProvider(pid, getState, { interactive });
    } catch (e) {
      results[pid] = { error: e?.message || 'Abgleich fehlgeschlagen.' };
    }
  }
  return results;
}

let autoTimer = null;
/** After local edits: push quietly when a token is still valid. */
export function scheduleCalendarPush(getState, delay = 8000) {
  if (!anyConnected()) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    for (const pid of Object.keys(PROVIDERS)) {
      if (get(calendarLinks)[pid]?.connected) syncProvider(pid, getState, { interactive: false }).catch(() => {});
    }
  }, delay);
}
