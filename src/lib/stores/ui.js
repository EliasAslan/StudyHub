import { writable } from 'svelte/store';

/** Global command palette visibility, shared by the shell and page chrome. */
export const paletteOpen = writable(false);

export function openPalette() {
  paletteOpen.set(true);
}

export function closePalette() {
  paletteOpen.set(false);
}

export function togglePalette() {
  paletteOpen.update((open) => !open);
}

/** Last page that was not the assistant, used by @seite and inline AI links. */
export const lastNonAssistantRoute = writable(null);

/** The page settings were opened from, so they can offer the way back: {label, path}. */
export const settingsReturn = writable(null);

/** Where the calendar stood ({date}), kept while the app is open. */
export const calendarPlace = { date: '' };

const RETURN_LABELS = {
  today: 'Zurück zu Heute',
  homework: 'Zurück zu Hausaufgaben',
  exams: 'Zurück zu Prüfungen',
  calendar: 'Zurück zum Kalender',
  notes: 'Zurück zu Notizen',
  note: 'Zurück zur Notiz',
  modules: 'Zurück zu Modulen',
  module: 'Zurück zum Modul',
  focus: 'Zurück zu Fokus',
  links: 'Zurück zu Links',
};

export function rememberRoute(nextRoute) {
  const label = nextRoute && RETURN_LABELS[nextRoute.name];
  if (label) settingsReturn.set({ label, path: nextRoute.path, calendar: nextRoute.name === 'calendar' });
  if (!nextRoute || nextRoute.name === 'assistant') return;
  lastNonAssistantRoute.set(nextRoute);
}

/** Desktop: the sidebar's "Erfassen" button asks the shell to open its menu. */
export const captureMenuRequest = writable(0);

export function requestCaptureMenu() {
  captureMenuRequest.update((n) => n + 1);
}

/**
 * Global request to open a creation dialog ('exam' | 'homework' | 'link' |
 * 'module' | 'note' | 'photo' | 'reminder') handled by Shell.svelte.
 */
export const captureRequest = writable(null);

export function requestCapture(mode = 'note', opts = {}) {
  captureRequest.set({ mode, opts, seq: Date.now() + Math.random() });
}

/**
 * Last cloud sync error while signed in, or null. Mirrored from the lazily
 * loaded cloud store so the sidebar and phone header can show it without
 * pulling the cloud chunk into the first load.
 */
export const syncProblem = writable(null);

/** Notes: only the text is on screen (Ctrl Shift F, Esc leaves). */
export const immersive = writable(false);
if (typeof document !== 'undefined') {
  immersive.subscribe((on) => document.body?.classList.toggle('writing-only', on));
}
