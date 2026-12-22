import { writable } from 'svelte/store';
import { WIDGET_DISPLAY_DEFAULTS, normalizeWidgetDisplay } from '../data/widgetSnapshot.js';

/** Device-level view preference (filters, layout) persisted in localStorage. */
export function persistedStore(key, initial) {
  let start = initial;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) start = JSON.parse(raw);
  } catch {
    start = initial;
  }
  const store = writable(start);
  store.subscribe((value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* preferences are best-effort */
    }
  });
  return store;
}

/**
 * Window layout per device: 'zen' (floating frame, tinted sidebar, tiles) or
 * 'classic' (solid sidebar, plain list, docked tab bar). Not synced: it is a
 * display choice like the collapsed sidebar.
 */
export const LAYOUTS = ['zen', 'classic'];
export const layoutPref = persistedStore('studyhub_layout', { mode: 'zen', tone: 'neutral' });

/** Colour of the sidebar: grey, like the page, or a light tint of the accent or programme. */
export const CHROME_TONES = ['neutral', 'plain', 'accent', 'program'];

export function applyLayout(mode, tone = 'neutral') {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.layout = LAYOUTS.includes(mode) ? mode : 'zen';
  document.documentElement.dataset.chrome = CHROME_TONES.includes(tone) ? tone : 'neutral';
}

/** Shared layout preference used by the calendar and its settings control. */
export const calendarPrefs = persistedStore('studyhub_calendar_prefs', { agenda: 'list' });

/**
 * Calendar experience per device: 'workspace' (new spatial Calendar workspace
 * with its own dedicated sidebar, default) or 'classic' (the previous calendar
 * inside the Study shell). Both modes read and write the exact same data layer.
 */
export const CALENDAR_EXPERIENCES = ['workspace', 'classic'];

export function resolveCalendarExperience(pref) {
  const mode = typeof pref === 'string' ? pref : pref?.mode;
  return CALENDAR_EXPERIENCES.includes(mode) ? mode : 'workspace';
}

export const calendarExperiencePref = persistedStore('studyhub_calendar_experience', {
  mode: 'workspace',
  migrated: true,
});

/**
 * What the focus timer is working on: { kind: 'homework' | 'exam' | 'session', id } or
 * null. Device-local, like the timer itself.
 */
export const focusTask = persistedStore('studyhub_focus_task', null);

/**
 * Heute's "Jetzt" suggestion: what the user hid ("Nicht jetzt") or picked
 * ("Andere wählen") today. Device-local and reset every day.
 */
export const todayChoice = persistedStore('studyhub_today_choice', { date: null, dismissed: [], pinned: null });

/** The choice for `date`, or an empty one when it is from another day. */
export function choiceFor(value, date) {
  return value && value.date === date
    ? { date, dismissed: Array.isArray(value.dismissed) ? value.dismissed : [], pinned: value.pinned || null }
    : { date, dismissed: [], pinned: null };
}

/**
 * Phone mode per device: 'auto' (phones: narrow screen and a touch pointer),
 * 'on' or 'off'. Never synced: a phone and a laptop want different answers.
 */
export const MOBILE_MODES = ['auto', 'on', 'off'];
export const mobilePref = persistedStore('studyhub_mobile_mode', { mode: 'auto' });

/** Whether phone mode applies, from the preference and the device. Pure. */
export function resolveMobileMode(mode, { width = 1024, coarse = false } = {}) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return coarse && width < 700;
}

/** Hash path that opens Focus with a task picked. */
export function focusPath(kind, id) {
  const param = kind === 'exam' ? 'exam' : kind === 'session' ? 'session' : 'hw';
  return `/focus?${param}=${encodeURIComponent(id)}`;
}

/**
 * Look of the Seelen UI desktop widget (sections, accent, refresh). Chosen in
 * Settings and carried to the widget inside every snapshot. Device-local.
 */
export const widgetPrefs = persistedStore('studyhub_widget_prefs', normalizeWidgetDisplay(WIDGET_DISPLAY_DEFAULTS));
