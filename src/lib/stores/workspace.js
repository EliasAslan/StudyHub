import { derived, get, writable } from 'svelte/store';
import { route, navigate } from '../router.js';
import { persistedStore, calendarExperiencePref, resolveCalendarExperience } from './viewPrefs.js';
import { mobileMode } from './mobile.js';
import { todayKey } from '../data/dates.js';
import { DEFAULT_HOUR_HEIGHT, clampHourHeight } from '../components/calendar/spatialCalendar.js';

export const WORKSPACES = ['study', 'calendar'];
export const CALENDAR_SCALES = ['year', 'month', 'week', 'day'];

/**
 * Tracks the direction of the most recent workspace switch so the shell canvas
 * and sidebar body can animate directionally (1 = Study -> Calendar, -1 = Calendar -> Study).
 */
export const workspaceTransition = writable({ dir: 0, seq: 0 });

export const DEFAULT_CALENDAR_CATEGORIES = {
  lessons: true,
  exams: true,
  homework: true,
  sessions: true,
  events: true,
  external: true,
};

/**
 * Remembers the last visited Study route so switching Study -> Calendar -> Study
 * lands back on the exact page the user was working on.
 */
export const lastStudyPath = persistedStore('studyhub_last_study_path', '/');

/**
 * Independent sidebar & view state for the Calendar workspace.
 * Preserved across workspace switches and page reloads.
 */
export const calendarWorkspace = persistedStore('studyhub_calendar_workspace', {
  scale: 'week',
  anchorDate: '',
  selectedDate: '',
  sidebarCollapsed: false,
  hourHeight: DEFAULT_HOUR_HEIGHT,
  categories: { ...DEFAULT_CALENDAR_CATEGORIES },
});

/** Ensure a calendar workspace snapshot always has valid fields. */
export function normalizeCalendarWorkspace(raw, fallbackDate = todayKey()) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const scale = CALENDAR_SCALES.includes(src.scale) ? src.scale : 'week';
  const anchorDate = typeof src.anchorDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.anchorDate) ? src.anchorDate : fallbackDate;
  const selectedDate = typeof src.selectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.selectedDate) ? src.selectedDate : anchorDate;
  const categories = {
    ...DEFAULT_CALENDAR_CATEGORIES,
    ...(src.categories && typeof src.categories === 'object' ? src.categories : {}),
  };
  return {
    scale,
    anchorDate,
    selectedDate,
    sidebarCollapsed: !!src.sidebarCollapsed,
    hourHeight: clampHourHeight(src.hourHeight ?? DEFAULT_HOUR_HEIGHT),
    categories,
  };
}

/**
 * Whether the active Calendar route is running in the new Workspace experience
 * (desktop + calendarExperience === 'workspace').
 */
export const isCalendarWorkspaceMode = derived(
  [calendarExperiencePref, mobileMode],
  ([$exp, $mobile]) => !$mobile && resolveCalendarExperience($exp) === 'workspace',
);

/** Active workspace: 'calendar' when on #/calendar, otherwise 'study'. */
export const activeWorkspace = derived(route, ($route) => ($route.name === 'calendar' ? 'calendar' : 'study'));

/**
 * Whether the shared left sidebar should render the dedicated Calendar
 * workspace sidebar instead of the Study sidebar.
 */
export const showCalendarSidebar = derived(
  [activeWorkspace, isCalendarWorkspaceMode],
  ([$ws, $isCalWs]) => $ws === 'calendar' && $isCalWs,
);

/** Record the current Study path whenever the user navigates within Study. */
export function rememberStudyRoute(nextRoute) {
  if (!nextRoute || nextRoute.name === 'calendar' || nextRoute.name === 'notfound') return;
  const path = nextRoute.path || '/';
  if (path && path !== get(lastStudyPath)) {
    lastStudyPath.set(path);
  }
}

/**
 * Switch between the Study and Calendar workspaces without losing either
 * workspace's navigation or sidebar state.
 */
export function switchWorkspace(target) {
  const current = get(activeWorkspace);
  if (target === 'calendar') {
    if (current !== 'calendar') {
      const r = get(route);
      rememberStudyRoute(r);
      workspaceTransition.set({ dir: 1, seq: Date.now() + Math.random() });
    }
    navigate('/calendar');
    return;
  }
  if (target === 'study') {
    if (current === 'study') return;
    workspaceTransition.set({ dir: -1, seq: Date.now() + Math.random() });
    const targetPath = get(lastStudyPath) || '/';
    navigate(targetPath === '/calendar' ? '/' : targetPath);
  }
}

/** Toggle between Study and Calendar workspaces. */
export function toggleWorkspace() {
  const current = get(activeWorkspace);
  switchWorkspace(current === 'calendar' ? 'study' : 'calendar');
}

export function setCalendarScale(scale) {
  if (!CALENDAR_SCALES.includes(scale)) return;
  calendarWorkspace.update((s) => ({ ...normalizeCalendarWorkspace(s), scale }));
}

/** Zoom of the week and day grid, in pixels per hour. */
export function setCalendarHourHeight(height) {
  calendarWorkspace.update((s) => ({ ...normalizeCalendarWorkspace(s), hourHeight: clampHourHeight(height) }));
}

export function setCalendarAnchor(dateKeyStr) {
  if (!dateKeyStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateKeyStr)) return;
  calendarWorkspace.update((s) => ({
    ...normalizeCalendarWorkspace(s),
    anchorDate: dateKeyStr,
    selectedDate: dateKeyStr,
  }));
}

export function setCalendarSelected(dateKeyStr) {
  if (!dateKeyStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateKeyStr)) return;
  calendarWorkspace.update((s) => ({
    ...normalizeCalendarWorkspace(s),
    selectedDate: dateKeyStr,
  }));
}

export function toggleCalendarCategory(key) {
  if (!(key in DEFAULT_CALENDAR_CATEGORIES)) return;
  calendarWorkspace.update((s) => {
    const norm = normalizeCalendarWorkspace(s);
    return {
      ...norm,
      categories: {
        ...norm.categories,
        [key]: !norm.categories[key],
      },
    };
  });
}

export function toggleCalendarSidebarCollapsed() {
  calendarWorkspace.update((s) => {
    const norm = normalizeCalendarWorkspace(s);
    return { ...norm, sidebarCollapsed: !norm.sidebarCollapsed };
  });
}

/**
 * One-shot action channel from the Calendar Workspace Sidebar to the Calendar
 * Workspace canvas (e.g. quick event creation, jump to today, open peek).
 */
export const calendarCommand = writable(null);

export function dispatchCalendarCommand(type, payload = {}) {
  calendarCommand.set({ type, payload, seq: Date.now() + Math.random() });
}
