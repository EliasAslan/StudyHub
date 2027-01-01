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

/** Colour of the sidebar: the look's own (neutral), darker, lighter, plain, or accent tint (app.css, --chrome-*). */
export const CHROME_TONES = ['neutral', 'darker', 'lighter', 'plain', 'accent', 'program', 'sand', 'sage', 'sky'];

export function applyLayout(mode, tone = 'neutral') {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.layout = LAYOUTS.includes(mode) ? mode : 'zen';
  document.documentElement.dataset.chrome = CHROME_TONES.includes(tone) ? tone : 'neutral';
}

/** Text size per device. Sizes in the app are rem, so everything grows together. */
export const TEXT_SIZES = [
  { id: 'small', label: 'Klein', percent: 93.75 },
  { id: 'normal', label: 'Normal', percent: 100 },
  { id: 'large', label: 'Gross', percent: 112.5 },
];
export const textSizePref = persistedStore('studyhub_text_size', 'normal');

export function applyTextSize(id) {
  if (typeof document === 'undefined') return;
  const size = TEXT_SIZES.find((s) => s.id === id);
  document.documentElement.style.fontSize = size && size.percent !== 100 ? `${size.percent}%` : '';
}

/** Shared layout preference of the classic calendar. */
export const calendarPrefs = persistedStore('studyhub_calendar_prefs', {});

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
 * Phone mode & mobile layout preferences per device: never synced, because a
 * phone and a laptop want different answers.
 */
export const MOBILE_DOCK_STYLES = ['floating', 'docked'];
export const MOBILE_DENSITIES = ['comfortable', 'compact'];
export const MOBILE_CALENDAR_STARTS = ['day', 'week', 'month', 'agenda'];

export const MOBILE_PREF_DEFAULTS = {
  mode: 'auto',
  dock: 'floating',
  density: 'comfortable',
  calendarStart: 'day',
  calmToday: false,
};

export function normalizeMobilePref(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    mode: ['auto', 'on', 'off'].includes(src.mode) ? src.mode : MOBILE_PREF_DEFAULTS.mode,
    dock: MOBILE_DOCK_STYLES.includes(src.dock) ? src.dock : MOBILE_PREF_DEFAULTS.dock,
    density: MOBILE_DENSITIES.includes(src.density) ? src.density : MOBILE_PREF_DEFAULTS.density,
    calendarStart: MOBILE_CALENDAR_STARTS.includes(src.calendarStart) ? src.calendarStart : MOBILE_PREF_DEFAULTS.calendarStart,
    calmToday: Boolean(src.calmToday),
  };
}

export const mobilePref = persistedStore('studyhub_mobile_mode', { ...MOBILE_PREF_DEFAULTS });

export function applyMobilePrefs(raw, isPhone) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.toggleAttribute('data-phone', Boolean(isPhone));
  if (isPhone) {
    const p = normalizeMobilePref(raw);
    root.dataset.phoneDock = p.dock;
    root.dataset.phoneDensity = p.density;
  } else {
    delete root.dataset.phoneDock;
    delete root.dataset.phoneDensity;
  }
}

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
