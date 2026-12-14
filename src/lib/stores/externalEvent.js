import { writable } from 'svelte/store';

/** The Google/Outlook event open in the edit dialog (or null). */
export const externalEventOpen = writable(null);

/** Open a planner block or all-day tag of another calendar for editing. */
export function openExternalEvent(ev) {
  if (ev?.eventId) externalEventOpen.set(ev);
}
