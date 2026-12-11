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

export function rememberRoute(nextRoute) {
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
