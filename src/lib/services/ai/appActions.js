/**
 * Actions that need the running app: events in a connected calendar, the
 * focus timer and opening pages. Records go through actions.js, which stays
 * free of all this so it also runs without a browser.
 */

import { get } from 'svelte/store';
import { appState, getState, updateSettings } from '../../stores/app.js';
import { noteFavorites, toggleNoteFavorite } from '../../stores/notes.js';
import { runSync, cloud } from '../../stores/cloud.js';
import { calendarExperiencePref, layoutPref, mobilePref, textSizePref } from '../../stores/viewPrefs.js';
import { navigate, notePath, modulePath } from '../../router.js';
import { ENTITY_TYPES, PAGES, itemsOf } from '../../data/aiTools.js';
import { addDays, daysBetween } from '../../data/dates.js';
import { toMinutes } from '../../data/planning.js';
import {
  calendarBusy,
  connectedProviders,
  createExternalEvent,
  deleteExternalEvent,
  respondToEvent,
  setCalendarShown,
  syncAll,
  updateExternalEvent,
} from '../calendarSync/index.js';
import { startFocusOn } from '../focusStart.js';
import {
  chooseBreak,
  dismissPomodoro,
  getPomodoro,
  pausePomodoro,
  recommendedBreakType,
  resumePomodoro,
  skipBreak,
  startNextRound,
  startPomodoro,
  updatePomodoroPrefs,
} from '../pomodoroEngine.js';
import { listAttachments } from '../attachments.js';
import { downloadBackup } from '../backup.js';
import { downloadIcs } from '../calendarExport.js';
import { executeAction } from './actions.js';
import { textOfFile } from './documentText.js';

/* ------------------------------------------------------------------ */
/* Calendar events                                                     */
/* ------------------------------------------------------------------ */

/**
 * The tools' event fields as the calendar services take them. `endDate`
 * leaves inclusive and arrives exclusive, as in the event dialog.
 */
export function eventPayload({ title, date, endDate, start, end, ...rest }) {
  if (!start) return { ...rest, title, date, endDate: addDays(endDate && endDate > date ? endDate : date, 1), allDay: true };
  const startMin = toMinutes(start);
  return { ...rest, title, date, startMin, endMin: end ? toMinutes(end) : startMin + 60, allDay: false };
}

/** Fields only Google knows, as its service takes them. */
function googleFields({ reminderMinutes, guests, ...rest }) {
  return {
    ...rest,
    ...(reminderMinutes === undefined ? {} : { reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: reminderMinutes }] } }),
    ...(guests ? { guests: guests.map((email) => ({ email })), notify: true } : {}),
  };
}

/** The complete event after a change; only what was asked for may move. */
export function changedEvent(item, fields) {
  const next = { title: item.title, date: item.date, endDate: item.endDate, start: item.start, end: item.end, ...fields };
  if ('date' in fields && !('endDate' in fields)) next.endDate = addDays(item.endDate, daysBetween(item.date, fields.date));
  if (!next.start) {
    next.end = '';
    return eventPayload(next);
  }
  const overnight = item.start && item.endDate > item.date;
  if (item.start && !('end' in fields)) {
    // A new start keeps the length, also across midnight.
    const length = toMinutes(item.end) - toMinutes(item.start) + (overnight ? 24 * 60 * daysBetween(item.date, item.endDate) : 0);
    const { end: _end, ...rest } = next;
    const payload = eventPayload(rest);
    // An event ending exactly at midnight has its last day before the end.
    return { ...payload, endDate: undefined, endMin: payload.startMin + (length > 0 ? length : length + 24 * 60) };
  }
  return { ...eventPayload(next), endDate: undefined };
}

async function runEvent(action, state) {
  if (action.op === 'create') {
    const { repeat, repeatUntil, ...fields } = action.fields;
    const payload = googleFields(eventPayload(fields));
    const eventId = await createExternalEvent('google', { ...payload, ...(repeat ? { repeat: { every: repeat, until: repeatUntil || '' } } : {}) });
    const ref = { provider: 'google', eventId, calendarId: fields.calendarId || 'primary' };
    return { id: `google:${ref.calendarId}:${eventId}`, item: { title: fields.title, date: fields.date }, undo: () => deleteExternalEvent(ref) };
  }
  const item = itemsOf(state, 'event').find((e) => e.id === action.id);
  if (!item) throw new Error('Der Termin existiert nicht mehr.');
  if (action.op === 'delete') {
    await deleteExternalEvent(item.raw);
    // Bringing it back would mean inviting everybody again.
    const canRestore = item.raw.provider === 'google' && !item.guests.length;
    const { location, description, calendarId } = item;
    return {
      id: item.id,
      item: null,
      undo: canRestore ? () => createExternalEvent('google', { ...changedEvent(item, {}), location, description, calendarId }) : null,
    };
  }
  if (action.fields.response) {
    await respondToEvent(item.raw, action.fields.response);
    return { id: item.id, item: { id: item.id, title: item.title, ...action.fields }, undo: null };
  }
  const payload = googleFields(changedEvent(item, action.fields));
  // The list replaces the invited guests; the user and the organizer stay on it.
  if (payload.guests) payload.guests.unshift(...(item.raw.guests || []).filter((g) => g.self || g.organizer));
  await updateExternalEvent(item.raw, payload);
  const before = Object.fromEntries(Object.keys(action.fields).map((key) => [key, item[key] ?? '']));
  return {
    id: item.id,
    item: { id: item.id, title: item.title, ...action.fields },
    undo: action.fields.guests
      ? null
      : () =>
          updateExternalEvent(item.raw, {
            ...changedEvent(item, {}),
            ...pick(before, ['location', 'description', 'free']),
            ...('reminderMinutes' in before ? { reminders: item.raw.reminders } : {}),
          }),
  };
}

const pick = (object, keys) => Object.fromEntries(keys.filter((k) => k in object).map((k) => [k, object[k]]));

/* ------------------------------------------------------------------ */
/* Settings and favourites                                             */
/* ------------------------------------------------------------------ */

const TIMER_KEYS = ['workMinutes', 'shortBreakMinutes', 'longBreakMinutes', 'longBreakEvery', 'autoStartBreak', 'autoStartWork', 'sound', 'focusScene'];
const DEVICE = {
  layout: (value) => layoutPref.update((p) => ({ ...p, mode: value })),
  sidebarColor: (value) => layoutPref.update((p) => ({ ...p, tone: value })),
  textSize: (value) => textSizePref.set(value),
  phoneMode: (value) => mobilePref.set({ mode: value }),
  calendarView: (value) => calendarExperiencePref.set({ mode: value, migrated: true }),
};

function applySettings(fields) {
  const shared = {};
  const timer = {};
  for (const [key, value] of Object.entries(fields)) {
    if (DEVICE[key]) DEVICE[key](value);
    else (TIMER_KEYS.includes(key) ? timer : shared)[key] = value;
  }
  if (Object.keys(timer).length) updatePomodoroPrefs(timer);
  if (Object.keys(shared).length) updateSettings(shared);
}

function runSettings(action, state) {
  const before = itemsOf(state, 'settings')[0];
  const { dayStartsAt, dayEndsAt } = { ...before, ...action.fields };
  if (dayEndsAt <= dayStartsAt) throw new Error('dayEndsAt muss nach dayStartsAt liegen.');
  applySettings(action.fields);
  return { id: 'settings', item: action.fields, undo: () => applySettings(pick(before, Object.keys(action.fields))) };
}

/** Favourites are a list on this device, the other fields belong to the note. */
function runNoteUpdate(action) {
  const { favorite, ...fields } = action.fields;
  const mark = (on) => get(noteFavorites).includes(action.id) !== on && toggleNoteFavorite(action.id);
  const rest = Object.keys(fields).length ? executeAction({ ...action, fields }) : null;
  mark(favorite);
  return {
    id: action.id,
    item: { ...rest?.item, id: action.id, favorite },
    undo: () => {
      mark(!favorite);
      rest?.undo();
    },
  };
}

function runAction(action, state) {
  if (action.type === 'event') return runEvent(action, state);
  if (action.type === 'settings') return runSettings(action, state);
  if (action.type === 'note' && 'favorite' in action.fields) return runNoteUpdate(action);
  return executeAction(action);
}

/* ------------------------------------------------------------------ */
/* Batches                                                             */
/* ------------------------------------------------------------------ */

/** Run a batch in order; one failure does not stop the others. */
export async function executeAppActions(actions, state) {
  const results = [];
  for (const action of actions) {
    try {
      const result = await runAction(action, state);
      results.push({ action, ok: true, ...result });
    } catch (error) {
      results.push({ action, ok: false, error: String(error?.message || error) });
    }
  }
  return results;
}

/** Undo a batch, newest first. Returns how many could not be undone. */
export async function undoAppResults(results) {
  let failed = 0;
  for (const result of [...results].reverse()) {
    if (!result.ok) continue;
    try {
      await result.undo();
    } catch {
      failed += 1;
    }
  }
  return failed;
}

/* ------------------------------------------------------------------ */
/* The app itself                                                      */
/* ------------------------------------------------------------------ */

function controlFocus({ action, minutes, linkType, linkId }) {
  const ok = (done, why) => (done ? { ok: true, status: getPomodoro()?.status || 'aus' } : { ok: false, error: why });
  switch (action) {
    case 'start': {
      const length = Number(minutes) > 0 ? { minutes: Number(minutes) } : {};
      if (!linkId) return ok(startPomodoro(length).ok, 'Es läuft schon eine Runde.');
      const type = linkType || 'homework';
      if (!['homework', 'exam', 'session'].includes(type) || !itemsOf(get(appState), type).some((e) => e.id === linkId)) {
        return { ok: false, error: `Kein Eintrag ${type} mit id "${linkId}".` };
      }
      return ok(startFocusOn({ kind: type, id: linkId }, length) !== 'busy', 'Es läuft schon eine Runde.');
    }
    case 'pause':
      return ok(pausePomodoro(), 'Der Timer läuft nicht.');
    case 'resume':
      return ok(resumePomodoro(), 'Der Timer ist nicht pausiert.');
    case 'break':
      return ok(chooseBreak(recommendedBreakType(getPomodoro())), 'Eine Pause geht erst nach einer fertigen Runde.');
    case 'skip_break':
      return ok(skipBreak(), 'Es läuft keine Pause.');
    case 'next':
      return ok(startNextRound().ok, 'Die Runde ist noch nicht fertig.');
    case 'stop':
      return ok(dismissPomodoro(), 'Es läuft kein Timer.');
    default:
      return { ok: false, error: `Unbekannte Aktion "${action}".` };
  }
}

function openPage({ page, id }) {
  if (page === 'note' || page === 'module') {
    if (!(get(appState)[ENTITY_TYPES[page].collection] || []).some((e) => e.id === id)) return { ok: false, error: `Kein Eintrag ${page} mit id "${id}".` };
    navigate(page === 'note' ? notePath(id) : modulePath(id));
    return { ok: true };
  }
  if (!Object.hasOwn(PAGES, page)) return { ok: false, error: `Unbekannte Seite "${page}".` };
  navigate(PAGES[page]);
  return { ok: true };
}

const FILE_PART = 20_000;

async function readFile({ type, id, name, offset }) {
  const owner = ['note', 'module'].includes(type) && itemsOf(get(appState), type).find((e) => e.id === id);
  if (!owner) return { ok: false, error: `Kein Eintrag ${type} mit id "${id}".` };
  const names = (owner.attachments || []).map((a) => a.name);
  if (!names.length) return { ok: false, error: 'Hier hängt keine Datei.' };
  const wanted = (name && owner.attachments.find((a) => a.name.toLowerCase() === String(name).toLowerCase())) || (names.length === 1 && owner.attachments[0]);
  if (!wanted) return { ok: false, error: `Welche Datei? Vorhanden: ${names.join(', ')}.` };
  const record = (await listAttachments(id)).find((r) => r.id === wanted.id);
  if (!record?.blob) return { ok: false, error: 'Die Datei liegt auf einem anderen Gerät und ist hier nicht verfügbar.' };
  const text = await textOfFile(record);
  const from = Math.max(0, Number(offset) || 0);
  const next = from + FILE_PART;
  return { ok: true, name: wanted.name, text: text.slice(from, next), ...(next < text.length ? { nextOffset: next, totalCharacters: text.length } : {}) };
}

async function manageApp({ action, calendarId }) {
  switch (action) {
    case 'sync_calendar': {
      if (!connectedProviders().length) return { ok: false, error: 'Kein Kalender verbunden.' };
      const results = Object.values(await syncAll(getState, { interactive: false }));
      if (results.some((r) => r.needsAuth)) return { ok: false, error: 'Die Anmeldung ist abgelaufen. Neu verbinden: Einstellungen → Stundenplan & Kalender.' };
      const failed = results.find((r) => r.error || r.offline);
      return failed ? { ok: false, error: failed.error || 'Du bist offline.' } : { ok: true };
    }
    case 'sync_cloud':
      if (!get(cloud).session) return { ok: false, error: 'Nicht angemeldet. Anmelden: Einstellungen → Daten & Konto.' };
      await runSync({ reason: 'manual' });
      return get(cloud).lastError ? { ok: false, error: 'Der Abgleich hat nicht geklappt.' } : { ok: true };
    case 'show_calendar':
    case 'hide_calendar': {
      const entry = Object.entries(get(calendarBusy).calendars || {}).find(([, list]) => list.some((c) => c.id === calendarId));
      if (!entry) return { ok: false, error: `Kein Kalender mit id "${calendarId}". Die ids stehen in get_overview.` };
      setCalendarShown(entry[0], calendarId, action === 'show_calendar');
      return { ok: true };
    }
    case 'download_backup':
      await downloadBackup();
      return { ok: true };
    case 'export_ics':
      downloadIcs(getState(), {});
      return { ok: true };
    default:
      return { ok: false, error: `Unbekannte Aktion "${action}".` };
  }
}

async function runTool(name, args) {
  if (name === 'control_focus') return controlFocus(args);
  if (name === 'open_page') return openPage(args);
  if (name === 'read_file') return readFile(args);
  if (name === 'manage_app') return manageApp(args);
  return { ok: false, error: `Unbekanntes Werkzeug "${name}".` };
}

/** Run a tool with access 'app'. A failure is an answer for the model, not the end. */
export async function runAppTool(name, args = {}) {
  try {
    return await runTool(name, args);
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}
