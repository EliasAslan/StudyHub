/**
 * External calendars, both ways:
 *  - Study Hub entries are mirrored into a "Study Hub" calendar (Google,
 *    Outlook). Edits and deletions made there come back into Study Hub on
 *    the next sync; a Study Hub edit that is not pushed yet wins.
 *  - Events of the main calendar are read with their titles and shown in
 *    the planner; they can be changed or deleted from Study Hub.
 * State per device in localStorage.
 */

import { writable, get } from 'svelte/store';
import * as google from './google.js';
import * as outlook from './outlook.js';
import { planPush, planPull, busyByDate, allDayByDate, remoteTimes, pushedShape, eventHash } from './diff.js';
import { buildEvents, toInstant } from '../calendarExport.js';
import { addDays, todayKey, dateKey } from '../../data/dates.js';

export const PROVIDERS = { google, outlook };
const KEY = 'studyhub_calendar_links_v1';
const BUSY_KEY = 'studyhub_calendar_busy_v1';
const SHOWN_KEY = 'studyhub_calendar_shown_v1';
const RANGE_DAYS = 60;
const PULL_GET_LIMIT = 25;
const syncingProviders = new Set();

/**
 * How a sync changes Study Hub items (set by the app shell; keeps this
 * module free of the app store): {session|exam|homework: {update, remove}}.
 */
let localActions = null;
export function setCalendarActions(actions) {
  localActions = actions;
}

function blank() {
  return { connected: false, calendarId: '', mapping: {}, lastPushAt: null, lastError: '', pending: false, needsConfirm: false, include: { sessions: true, exams: true, homework: true }, reminders: { sessions: 'default', exams: 'default', homework: 'default' } };
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const one = (saved) => {
      const b = blank();
      return { ...b, ...(saved || {}), reminders: { ...b.reminders, ...(saved?.reminders || {}) } };
    };
    return { google: one(raw.google), outlook: one(raw.outlook) };
  } catch {
    return { google: blank(), outlook: blank() };
  }
}

function emptyBusy() {
  return { fetchedAt: null, byDate: {}, allDay: {}, calendars: {} };
}

function loadBusy() {
  try {
    const raw = JSON.parse(localStorage.getItem(BUSY_KEY) || 'null');
    return raw && typeof raw === 'object' ? { allDay: {}, calendars: {}, ...raw } : emptyBusy();
  } catch {
    return emptyBusy();
  }
}

export const calendarLinks = writable(typeof localStorage === 'undefined' ? { google: blank(), outlook: blank() } : load());
export const calendarBusy = writable(typeof localStorage === 'undefined' ? emptyBusy() : loadBusy());
export const calendarSyncing = writable({ google: false, outlook: false });

function loadShown() {
  try {
    const raw = JSON.parse(localStorage.getItem(SHOWN_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

/**
 * Which calendars of the other account are shown in Study Hub, by
 * 'provider:calendarId'. Missing: as ticked in that calendar's own list.
 */
export const calendarShown = writable(typeof localStorage === 'undefined' ? {} : loadShown());
calendarShown.subscribe((v) => {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify(v));
  } catch {}
});

/** Is this calendar shown? `cal` is {id, selected}. */
export function calendarIsShown(shown, providerId, cal) {
  const v = shown?.[`${providerId}:${cal?.id}`];
  return typeof v === 'boolean' ? v : cal?.selected !== false;
}

export function setCalendarShown(providerId, calendarId, on) {
  calendarShown.update((all) => ({ ...all, [`${providerId}:${calendarId}`]: !!on }));
}

/**
 * Drop events of hidden calendars from what the planner reads (pure).
 * `busy` is calendarBusy's value.
 */
export function visibleBusy(busy, shown) {
  const cals = busy?.calendars || {};
  const hidden = new Set();
  for (const [pid, list] of Object.entries(cals)) {
    for (const cal of list || []) if (!calendarIsShown(shown, pid, cal)) hidden.add(`${pid}:${cal.id}`);
  }
  if (!hidden.size) return { byDate: busy?.byDate || {}, allDay: busy?.allDay || {} };
  const keep = (ev) => !ev?.provider || !ev.calendarId || !hidden.has(`${ev.provider}:${ev.calendarId}`);
  const filter = (map) => Object.fromEntries(Object.entries(map || {}).map(([k, list]) => [k, (list || []).filter(keep)]));
  return { byDate: filter(busy?.byDate), allDay: filter(busy?.allDay) };
}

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

export function anyConnected() {
  const links = get(calendarLinks);
  return Object.keys(PROVIDERS).some((p) => links[p]?.connected);
}

/** Load the sign-in pieces ahead of a click, so the popup is not blocked. */
export function prepareSignIn() {
  for (const provider of Object.values(PROVIDERS)) {
    if (provider.configured?.() && provider.prepare) provider.prepare().catch(() => {});
  }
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
  // Keep the calendar id: connecting again reuses that calendar.
  calendarLinks.update((all) => ({ ...all, [providerId]: { ...blank(), calendarId: all[providerId].calendarId || '' } }));
  if (!anyConnected()) calendarBusy.set(emptyBusy());
}

export function setInclude(providerId, include) {
  patch(providerId, { include: { ...get(calendarLinks)[providerId].include, ...include }, pending: true });
}

const KIND_KEY = { session: 'sessions', exam: 'exams', homework: 'homework' };

/**
 * Reminder for mirrored entries of one kind ('sessions' | 'exams' |
 * 'homework'): 'default', 'none' or minutes before. Marks those entries
 * for a fresh push so the other calendar gets the new reminder.
 */
export function setReminder(providerId, kindKey, value) {
  const link = get(calendarLinks)[providerId];
  const mapping = {};
  for (const [uid, m] of Object.entries(link.mapping || {})) {
    const kind = /^(session|exam|homework)-/.exec(uid)?.[1];
    mapping[uid] = KIND_KEY[kind] === kindKey ? { ...m, hash: '' } : m;
  }
  patch(providerId, { reminders: { ...link.reminders, [kindKey]: value }, mapping, pending: true });
}

/** The reminder setting that applies to one mirrored event. */
export function reminderFor(link, uid) {
  const kind = /^(session|exam|homework)-/.exec(uid || '')?.[1];
  return link?.reminders?.[KIND_KEY[kind]] ?? 'default';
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
      // No lasting sign-in stored (or it was revoked): one click on
      // "Jetzt abgleichen" signs in again. Normally Google and Outlook renew
      // quietly with their refresh token.
      patch(providerId, {
        pending: true,
        lastError: interactive ? 'Anmeldung abgebrochen oder abgelaufen. Bitte erneut verbinden.' : '',
        needsConfirm: !interactive,
      });
      return { needsAuth: true };
    }
  }
  // Manual sync, reconnect and debounced edits must not race each other.
  if (syncingProviders.has(providerId)) return { busy: true };
  syncingProviders.add(providerId);
  calendarSyncing.update((s) => ({ ...s, [providerId]: true }));
  try {
    const from = todayKey();
    const pullFrom = addDays(from, -14);
    const to = addDays(from, RANGE_DAYS);
    // Keep mappings from the last 14 days so edits/deletions made in Google for
    // earlier this week still sync back cleanly into Study Hub.
    let mapping = Object.fromEntries(Object.entries(link.mapping || {}).filter(([, m]) => !m.date || m.date >= pullFrom));
    // 1. Changes made in the other calendar come back first.
    const pulled = await pullMirror(providerId, provider, link, getState, mapping, { from: pullFrom, to });
    mapping = pulled.mapping;
    // 2. Then Study Hub is pushed (with whatever the pull changed).
    const events = buildEvents(getState(), { from, to, include: link.include });
    const plan = planPush(events, mapping);
    const next = { ...mapping };
    for (const { ev, hash } of [...plan.create, ...plan.update]) {
      const remoteId = await provider.upsertEvent(link.calendarId, { ...ev, reminder: reminderFor(link, ev.uid) }, mapping[ev.uid]?.remoteId || null);
      next[ev.uid] = { remoteId, hash, date: ev.date, pushed: pushedShape(ev) };
      // Saved per event, so a retry after a failure updates instead of duplicating.
      patch(providerId, { mapping: { ...next } });
    }
    for (const { uid, remoteId } of plan.remove) {
      await provider.deleteEvent(link.calendarId, remoteId);
      delete next[uid];
      patch(providerId, { mapping: { ...next } });
    }
    patch(providerId, { mapping: next, lastPushAt: Date.now(), pending: false, lastError: pulled.warning || '', needsConfirm: false });
    await refreshBusy(getState);
    return { created: plan.create.length, updated: plan.update.length, removed: plan.remove.length, pulledUpdates: pulled.updated, pulledDeletes: pulled.deleted };
  } catch (e) {
    // The calendar is gone (e.g. removed as a duplicate from another
    // device): look up the remaining "Study Hub" calendar for the next sync.
    if (e?.status === 404 && provider.findCalendar) {
      const found = await provider.findCalendar(link.calendarId).catch(() => '');
      if (found && found !== link.calendarId) {
        patch(providerId, { calendarId: found, pending: true, lastError: '' });
        return { moved: true };
      }
    }
    patch(providerId, { pending: true, lastError: e?.message || 'Abgleich fehlgeschlagen.' });
    throw e;
  } finally {
    syncingProviders.delete(providerId);
    calendarSyncing.update((s) => ({ ...s, [providerId]: false }));
  }
}

/**
 * Read the mirrored events back and apply edits/deletions made in the
 * other calendar to Study Hub. Returns the mapping without deleted entries.
 */
async function pullMirror(providerId, provider, link, getState, mapping, { from, to }) {
  const result = { mapping, updated: 0, deleted: 0, warning: '' };
  if (!provider.mirrorState || !localActions || !link.calendarId || !Object.keys(mapping).length) return result;
  const remoteRaw = await provider.mirrorState(link.calendarId, startOf(from), startOf(addDays(to, 1)));
  // Events not in the range listing (moved far away, or deleted and dropped): ask one by one.
  const missing = Object.values(mapping).filter((m) => m?.remoteId && !remoteRaw[m.remoteId]).slice(0, PULL_GET_LIMIT);
  for (const m of missing) remoteRaw[m.remoteId] = await provider.mirrorEvent(link.calendarId, m.remoteId);
  const remote = {};
  for (const [id, r] of Object.entries(remoteRaw)) {
    if (r.cancelled) remote[id] = { cancelled: true };
    else {
      const t = remoteTimes(r, (d) => dateKey(d));
      if (t) remote[id] = { cancelled: false, summary: r.summary, ...t };
    }
  }
  // Compare against everything mirrored, not only the next weeks.
  const wide = () => buildEvents(getState(), { from: addDays(from, -400), to: addDays(to, 400), include: link.include });
  const plan = planPull(wide(), mapping, remote);
  // Safety: a vanished calendar must not empty Study Hub.
  if (plan.deletes.length > 5 && plan.deletes.length > Object.keys(mapping).length / 2) {
    result.warning = `${plan.deletes.length} Einträge fehlen im Kalender und wurden in Study Hub nicht gelöscht.`;
    plan.deletes = [];
  }
  const next = { ...mapping };
  for (const d of plan.deletes) {
    localActions[d.kind]?.remove(d.id);
    delete next[d.uid];
    result.deleted++;
  }
  for (const u of plan.updates) {
    localActions[u.kind]?.update(u.id, u.patch);
    result.updated++;
  }
  if (plan.updates.length) {
    const fresh = new Map(wide().map((ev) => [ev.uid, ev]));
    for (const u of plan.updates) {
      const ev = fresh.get(u.uid);
      // The remote already shows this; remember it so the push skips it.
      if (ev && next[u.uid]) next[u.uid] = { ...next[u.uid], hash: eventHash(ev), date: ev.date, pushed: pushedShape(ev) };
    }
  }
  if (result.deleted || result.updated) patch(providerId, { mapping: next });
  result.mapping = next;
  return result;
}

function startOf(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Renew sign-ins that can be renewed without a click. True when every connected calendar can be read. */
export async function renewQuietly() {
  let all = true;
  for (const pid of connectedProviders()) {
    if (PROVIDERS[pid].hasToken()) continue;
    try {
      await PROVIDERS[pid].authorize({ interactive: false });
    } catch {
      all = false;
    }
  }
  return all;
}

/**
 * Events between two dates (inclusive) read straight from the connected
 * calendars, for ranges the planner does not keep. Same shape as
 * `calendarBusy`; nothing is stored. Throws when a calendar cannot be read.
 */
export async function readEvents(fromKey, toKey) {
  const from = startOf(fromKey);
  const to = startOf(addDays(toKey, 1));
  const links = get(calendarLinks);
  const timed = [];
  const allDay = [];
  const calendars = {};
  for (const pid of connectedProviders(links)) {
    const { events, busy, calendars: cals } = await PROVIDERS[pid].externalEvents(from, to, links[pid].calendarId);
    for (const ev of events) (ev.allDay ? allDay : timed).push(ev);
    if (busy) timed.push(...busy);
    if (cals) calendars[pid] = cals;
  }
  return { byDate: busyByDate(timed, (d) => dateKey(d)), allDay: allDayByDate(allDay, addDays), calendars };
}

/** Events of the next weeks from every connected provider with a token. */
export async function refreshBusy() {
  const links = get(calendarLinks);
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - 7);
  const to = new Date(from);
  to.setDate(to.getDate() + 7 + 42);
  const timed = [];
  const allDay = [];
  const calendars = {};
  let any = false;
  for (const [pid, provider] of Object.entries(PROVIDERS)) {
    if (!links[pid]?.connected || !provider.hasToken()) continue;
    try {
      if (provider.externalEvents) {
        const { events, busy, calendars: cals } = await provider.externalEvents(from, to, links[pid].calendarId);
        for (const ev of events) (ev.allDay ? allDay : timed).push(ev);
        if (busy) timed.push(...busy);
        if (cals) calendars[pid] = cals;
      } else timed.push(...(await provider.busy(from, to, links[pid].calendarId)));
      any = true;
    } catch {}
  }
  if (!any && get(calendarBusy).fetchedAt) return; // keep the last known events
  calendarBusy.set({ fetchedAt: Date.now(), byDate: busyByDate(timed, (d) => dateKey(d)), allDay: allDayByDate(allDay, addDays), calendars });
}

async function ensureToken(provider) {
  if (!provider.hasToken()) await provider.authorize({ interactive: true });
}

/**
 * Optimistically patch or remove an external event inside `calendarBusy` so
 * dragging, resizing, or deleting a Google/Outlook event feels instant while
 * the remote API request runs in the background. Returns a rollback function.
 */
function optimisticMutateBusy(ev, nextPayload = null) {
  const snapshot = get(calendarBusy);
  const match = (item) => item && item.eventId === ev.eventId && item.provider === ev.provider && item.calendarId === ev.calendarId;
  const nextByDate = {};
  for (const [k, list] of Object.entries(snapshot.byDate || {})) {
    const filtered = (list || []).filter((item) => !match(item));
    if (filtered.length) nextByDate[k] = filtered;
  }
  const nextAllDay = {};
  for (const [k, list] of Object.entries(snapshot.allDay || {})) {
    const filtered = (list || []).filter((item) => !match(item));
    if (filtered.length) nextAllDay[k] = filtered;
  }
  if (nextPayload) {
    if (nextPayload.allDay) {
      const updated = { ...ev, title: nextPayload.title, allDay: true, date: nextPayload.date, endDate: nextPayload.endDate };
      (nextAllDay[nextPayload.date] ||= []).push(updated);
    } else {
      const updated = {
        ...ev,
        title: nextPayload.title,
        allDay: false,
        start: nextPayload.startMin,
        end: nextPayload.endMin,
        startIso: nextPayload.startIso,
        endIso: nextPayload.endIso,
      };
      (nextByDate[nextPayload.date] ||= []).push(updated);
    }
  }
  calendarBusy.set({ ...snapshot, byDate: nextByDate, allDay: nextAllDay });
  return () => calendarBusy.set(snapshot);
}

/**
 * Change an event of the other calendar from Study Hub. `next` is
 * {title, date, startMin, endMin, allDay}; call from a click (may sign in).
 * Applies an optimistic local update immediately and rolls back on failure.
 */
export async function updateExternalEvent(ev, next) {
  const provider = PROVIDERS[ev?.provider];
  if (!provider?.updateExternal) throw new Error('Dieser Termin kann hier nicht geändert werden.');
  await ensureToken(provider);
  const payload = externalPayload(next);
  const rollback = optimisticMutateBusy(ev, { ...payload, date: next.date, startMin: next.startMin, endMin: next.endMin });
  try {
    await provider.updateExternal(ev, payload);
    void refreshBusy();
  } catch (e) {
    rollback();
    throw e;
  }
}

/**
 * What the dialog hands over, as the providers take it: whole days with an
 * exclusive end, timed events as instants. Extra fields (reminders, guests,
 * calendar, colour …) pass through.
 */
export function externalPayload(next) {
  const { date, endDate, startMin, endMin, ...rest } = next;
  const payload = { ...rest, allDay: !!next.allDay };
  if (next.allDay) {
    payload.date = date;
    payload.endDate = addDays(endDate && endDate > date ? addDays(endDate, -1) : date, 1);
  } else {
    payload.startIso = toInstant(date, startMin).toISOString();
    payload.endIso = toInstant(date, endMin).toISOString();
  }
  return payload;
}

/** Add an event to a calendar of the other account (from a click). */
export async function createExternalEvent(providerId, next) {
  const provider = PROVIDERS[providerId];
  if (!provider?.createExternal) throw new Error('Hier können keine Termine angelegt werden.');
  await ensureToken(provider);
  const id = await provider.createExternal(externalPayload(next));
  await refreshBusy();
  return id;
}

/** Answer an invitation in the calendar it came from, then read it back. */
export async function respondToEvent(ev, response) {
  const provider = PROVIDERS[ev?.provider];
  if (!provider?.respondExternal) throw new Error('Hier kannst du nicht antworten.');
  await ensureToken(provider);
  await provider.respondExternal(ev, response);
  await refreshBusy();
}

/** Calendars of a connected account that accept new events. */
export function writableCalendars(busy, providerId) {
  const list = (busy?.calendars?.[providerId] || []).filter((c) => c.writable);
  return list.length ? list : [{ id: 'primary', name: 'Hauptkalender', color: '#039be5', primary: true, writable: true, selected: true, defaultReminders: [] }];
}

/** Delete an event of the other calendar from Study Hub (optimistic with rollback). */
export async function deleteExternalEvent(ev) {
  const provider = PROVIDERS[ev?.provider];
  if (!provider?.deleteExternal) throw new Error('Dieser Termin kann hier nicht gelöscht werden.');
  await ensureToken(provider);
  const rollback = optimisticMutateBusy(ev, null);
  try {
    await provider.deleteExternal(ev);
    void refreshBusy();
  } catch (e) {
    rollback();
    throw e;
  }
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
/** After local edits: push quietly within ~1.5s when a token is still valid. */
export function scheduleCalendarPush(getState, delay = 1500) {
  if (!anyConnected()) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    for (const pid of Object.keys(PROVIDERS)) {
      if (get(calendarLinks)[pid]?.connected) syncProvider(pid, getState, { interactive: false }).catch(() => {});
    }
  }, delay);
}

/**
 * Keep pulling changes made in the other calendar: every 90s while visible,
 * on tab focus, and on visibility change. Quiet: without a valid sign-in
 * nothing pops up. Returns a stop function.
 */
export function startCalendarAutoSync(getState, everyMs = 90 * 1000) {
  if (typeof window === 'undefined') return () => {};
  if (anyConnected()) prepareSignIn();
  const tick = () => {
    if (document.visibilityState === 'visible') scheduleCalendarPush(getState, 0);
  };
  const timer = setInterval(tick, everyMs);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('focus', tick);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('focus', tick);
  };
}
