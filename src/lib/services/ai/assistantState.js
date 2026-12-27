/**
 * What the assistant sees beyond the app state: events of the connected
 * calendars and the focus timer, as `state.app` (see data/aiTools.js).
 *
 * The planner keeps events from a week ago to six weeks ahead. Before the
 * assistant reads the calendar they are refreshed when older than a minute,
 * and a range outside is read from the calendar directly.
 */

import { get } from 'svelte/store';
import { appState } from '../../stores/app.js';
import { addDays, dateKey, isValidDateKey, todayKey } from '../../data/dates.js';
import { fromMinutes } from '../../data/planning.js';
import { noteFavorites } from '../../stores/notes.js';
import { cloud } from '../../stores/cloud.js';
import { calendarExperiencePref, layoutPref, mobilePref, textSizePref, resolveCalendarExperience } from '../../stores/viewPrefs.js';
import { getLastWeekSessions, getTodaySessions, loadPomodoroHistoryState, summarizeSessions } from '../store.js';
import { getPomodoro, getPomodoroPrefs, PHASE, remainingMs } from '../pomodoroEngine.js';
import {
  PROVIDERS,
  calendarBusy,
  calendarIsShown,
  calendarLinks,
  calendarShown,
  connectedProviders,
  readEvents,
  refreshBusy,
  renewQuietly,
  visibleBusy,
} from '../calendarSync/index.js';

const FRESH_MS = 60_000;
/** A slow calendar must not hold up the answer. */
const WAIT_MS = 12_000;
const MAX_RANGE_DAYS = 400;
const KEPT_BACK_DAYS = 7;
const KEPT_AHEAD_DAYS = 41;

const CALENDAR_TOOLS = new Set(['get_overview', 'get_agenda', 'search']);

/** Whether a tool call looks at calendar events. */
export function needsCalendar(name, args = {}) {
  return CALENDAR_TOOLS.has(name) || /event|termin/i.test(String(args.type || ''));
}

function clock(iso) {
  const d = new Date(iso);
  return fromMinutes(d.getHours() * 60 + d.getMinutes());
}

/** The first reminder in minutes, from the event or its calendar. */
function reminderOf(ev) {
  const list = ev.reminders?.useDefault === false ? ev.reminders.overrides : ev.defaultReminders;
  return list?.[0]?.minutes;
}

/** One planner event as the tools read it; `source` events stay in `raw`. */
export function eventRow(ev, key) {
  const row = {
    id: ev.eventId ? `${ev.provider}:${ev.calendarId || ''}:${ev.eventId}` : `busy:${key}:${ev.start}`,
    title: ev.title || 'Belegt',
    source: ev.source || '',
    calendar: ev.calendarName || ev.source || '',
    calendarId: ev.calendarId || '',
    location: ev.location || '',
    description: ev.description || '',
    guests: (ev.guests || []).filter((g) => !g.self && !g.organizer).map((g) => g.email).filter(Boolean),
    organizer: ev.organizer || '',
    response: ev.canRespond ? ev.response || 'needsAction' : '',
    canRespond: !!ev.canRespond,
    free: !!ev.free,
    reminderMinutes: reminderOf(ev),
    recurring: !!ev.recurring,
    editable: !!ev.eventId && !!ev.editable,
    deletable: !!ev.eventId && (ev.deletable ?? ev.editable) === true,
    raw: ev,
  };
  if (ev.allDay) {
    const last = ev.endDate && ev.endDate > ev.date ? addDays(ev.endDate, -1) : ev.date;
    return { ...row, allDay: true, date: ev.date, endDate: last, start: '', end: '' };
  }
  if (!ev.startIso) return { ...row, date: key, endDate: key, start: fromMinutes(ev.start), end: fromMinutes(ev.end) };
  // An event ending at midnight belongs to the day before.
  const end = new Date(new Date(ev.endIso).getTime() - 1);
  return { ...row, date: dateKey(new Date(ev.startIso)), endDate: dateKey(end), start: clock(ev.startIso), end: clock(ev.endIso) };
}

/** Every event once, although the planner lists it under each of its days. */
export function eventRows({ byDate = {}, allDay = {} }) {
  const rows = new Map();
  for (const map of [byDate, allDay]) {
    for (const [key, list] of Object.entries(map)) {
      for (const ev of list || []) {
        const row = eventRow(ev, key);
        if (!rows.has(row.id)) rows.set(row.id, row);
      }
    }
  }
  return [...rows.values()];
}

function withTimeout(promise) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), WAIT_MS);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function focusRow() {
  const timer = getPomodoro();
  const history = loadPomodoroHistoryState();
  const today = summarizeSessions(getTodaySessions(history));
  const week = summarizeSessions(getLastWeekSessions(history));
  const done = { minutesToday: today.focusMinutes, roundsToday: today.workRounds, minutesLast7Days: week.focusMinutes, roundsLast7Days: week.workRounds };
  if (!timer) return { status: 'aus', ...done };
  return {
    ...done,
    phase: timer.phase === PHASE.work ? 'Fokus' : 'Pause',
    status: timer.status,
    remainingMinutes: Math.ceil(remainingMs(timer) / 60000),
    ...(timer.link ? { linkType: timer.link.kind, linkId: timer.link.id } : {}),
  };
}

/** Settings this device keeps for itself, under the names the tools use. */
function deviceSettings() {
  const { workMinutes, shortBreakMinutes, longBreakMinutes, longBreakEvery, autoStartBreak, autoStartWork, sound, focusScene } = getPomodoroPrefs();
  const layout = get(layoutPref);
  return {
    layout: layout.mode,
    sidebarColor: layout.tone || 'neutral',
    textSize: get(textSizePref),
    phoneMode: get(mobilePref).mode,
    calendarView: resolveCalendarExperience(get(calendarExperiencePref)),
    workMinutes, shortBreakMinutes, longBreakMinutes, longBreakEvery, autoStartBreak, autoStartWork, sound, focusScene,
  };
}

function cloudRow() {
  const c = get(cloud);
  return { signedIn: !!c.session, lastSynced: c.lastSynced || undefined, problem: c.lastError ? String(c.lastError.message || c.lastError) : undefined };
}

/** The range a tool call asks about, or null for the usual weeks. */
function askedRange(name, args) {
  if (name === 'get_agenda' || name === 'list_items') {
    const from = isValidDateKey(args.from) ? args.from : null;
    const to = isValidDateKey(args.to) ? args.to : null;
    if (!from && !to) return null;
    const start = from || (to < todayKey() ? addDays(to, -31) : todayKey());
    const end = to || addDays(start, KEPT_AHEAD_DAYS);
    if (end < start) return null;
    return { from: start, to: end > addDays(start, MAX_RANGE_DAYS) ? addDays(start, MAX_RANGE_DAYS) : end };
  }
  return null;
}

/**
 * One reader per question: events found in one step (say, next summer) stay
 * known in the next step, when the model changes one of them.
 */
export function createStateReader() {
  let extra = [];
  let stale = false;

  function build(note) {
    const state = get(appState);
    const busy = get(calendarBusy);
    const shown = get(calendarShown);
    const connected = connectedProviders(get(calendarLinks));
    // A cut connection leaves its last events behind; they no longer count.
    const kept = connected.length ? visibleBusy(busy, shown) : { byDate: {}, allDay: {} };
    const parts = [kept, ...extra.map((e) => visibleBusy(e, shown))];
    const events = new Map(parts.flatMap(eventRows).map((row) => [row.id, row]));
    const externalBusy = Object.assign({}, ...parts.map((p) => p.byDate).reverse());
    const calendars = connected.flatMap((pid) => busy.calendars?.[pid] || []);
    const signedIn = connected.every((pid) => PROVIDERS[pid].hasToken());
    return {
      ...state,
      externalBusy,
      app: {
        focus: focusRow(),
        device: deviceSettings(),
        cloud: cloudRow(),
        favorites: get(noteFavorites) || [],
        calendar: {
          connected: connected.map((pid) => PROVIDERS[pid].label),
          creatable: connected.includes('google'),
          signedIn,
          asOf: busy.fetchedAt ? `${dateKey(new Date(busy.fetchedAt))} ${clock(busy.fetchedAt)}` : undefined,
          calendars: calendars.map((c) => ({ id: c.id, name: c.name, primary: c.primary || undefined, writable: c.writable || undefined, hidden: calendarIsShown(shown, 'google', c) ? undefined : true })),
          note,
          events: [...events.values()],
        },
      },
    };
  }

  return {
    /** The state as it is now, without waiting for anything. */
    now: () => build(),
    /** After a change in a calendar: read it again before the next look. */
    changed() {
      stale = true;
      extra = [];
    },
    /** The state for one tool call, with the calendar refreshed if it matters. */
    async forCall(name, args = {}) {
      if (!needsCalendar(name, args) || !connectedProviders(get(calendarLinks)).length) return build();
      let note;
      try {
        if (!(await withTimeout(renewQuietly()))) {
          note = 'Die Anmeldung beim Kalender ist abgelaufen, das ist der letzte bekannte Stand. Neu verbinden: Einstellungen → Stundenplan & Kalender.';
        } else {
          if (stale || Date.now() - (get(calendarBusy).fetchedAt || 0) > FRESH_MS) {
            await withTimeout(refreshBusy());
            stale = false;
          }
          const range = askedRange(name, args);
          const today = todayKey();
          if (range && (range.from < addDays(today, -KEPT_BACK_DAYS) || range.to > addDays(today, KEPT_AHEAD_DAYS))) {
            extra = [...extra, await withTimeout(readEvents(range.from, range.to))];
          }
        }
      } catch {
        note = 'Der Kalender war gerade nicht erreichbar. Termine können fehlen oder veraltet sein; sag das dem Nutzer.';
      }
      return build(note);
    },
  };
}
