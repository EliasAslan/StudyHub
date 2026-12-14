/**
 * The app state plus busy times from connected calendars: what the planner,
 * the session dialog and home use to compute free time and conflicts.
 */
import { derived } from 'svelte/store';
import { appState } from './app.js';
import { calendarBusy } from '../services/calendarSync/index.js';

export const planningState = derived([appState, calendarBusy], ([$s, $busy]) => ({ ...$s, externalBusy: $busy?.byDate || {}, externalAllDay: $busy?.allDay || {} }));
