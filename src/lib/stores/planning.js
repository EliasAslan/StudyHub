/**
 * The app state plus busy times from connected calendars: what the planner,
 * the session dialog and home use to compute free time and conflicts.
 * Calendars switched off in the calendar list are left out.
 */
import { derived } from 'svelte/store';
import { appState } from './app.js';
import { calendarBusy, calendarShown, visibleBusy } from '../services/calendarSync/index.js';

export const planningState = derived([appState, calendarBusy, calendarShown], ([$s, $busy, $shown]) => {
  const { byDate, allDay } = visibleBusy($busy, $shown);
  return { ...$s, externalBusy: byDate, externalAllDay: allDay };
});
