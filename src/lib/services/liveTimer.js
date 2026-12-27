/**
 * The shared live timer: one row per user in `focus_timer` (cloud schema
 * level 2) holding the engine's timestamp-based state. The app, the widget
 * bridge and other devices read it and compute the countdown themselves, so
 * polling every few seconds never makes the clock drift.
 *
 * `applyTimerCommand` is the pure part both sides use for start/pause/…
 */

import {
  createWorkTimer,
  pauseTimerState,
  resumeTimerState,
  startBreakState,
  startNextWork,
  recommendedBreakType,
  normalizeTimerState,
  tickPomodoro,
  normalizeCycle,
  activeElapsedMs,
  STATUS,
  PHASE,
} from './pomodoro.js';
import { listUserRows, upsertUserRows } from './neonData.js';

export const TIMER_TABLE = 'focus_timer';

/** A stable id for this browser, so a device ignores its own writes. */
export function deviceId() {
  try {
    let id = localStorage.getItem('studyhub_device_id');
    if (!id) {
      id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem('studyhub_device_id', id);
    }
    return id;
  } catch {
    return 'dev-unknown';
  }
}

/**
 * Apply a command to a timer state. Returns the new state (or null when the
 * timer ends). `cycle` comes from the prefs of whoever sends the command.
 */
export function applyTimerCommand(state, command, { cycle = {}, link, now = Date.now() } = {}) {
  const c = normalizeCycle(cycle);
  let s = state ? normalizeTimerState(state, now) : null;
  if (s) s = tickPomodoro(s, now).state;
  let cmd = command;
  if (cmd === 'toggle') {
    if (!s) cmd = 'start';
    else if (s.status === STATUS.running) cmd = 'pause';
    else if (s.status === STATUS.paused) cmd = 'resume';
    else if (s.status === STATUS.workDone) cmd = 'break';
    else cmd = 'next';
  }
  switch (cmd) {
    case 'start':
      if (s && s.phase === PHASE.work && (s.status === STATUS.running || s.status === STATUS.paused)) return s;
      return createWorkTimer({ minutes: c.workMinutes, completedRounds: s?.completedRounds || 0, cycle: c, link: link === undefined ? s?.link || null : link, now });
    case 'pause':
      return s ? pauseTimerState(s, now) : s;
    case 'resume':
      return s ? resumeTimerState(s, now) : s;
    case 'break':
      return s ? startBreakState(s, recommendedBreakType(s, c), now, c) : s;
    case 'next':
      return s ? startNextWork(s, now, c) : s;
    case 'skip':
      if (!s || s.phase === PHASE.work) return s;
      return { ...s, status: STATUS.breakDone, accumulatedMs: Math.min(s.durationMs, activeElapsedMs(s, now)), runStartedAt: null, updatedAt: now };
    case 'stop':
      return null;
    default:
      return s;
  }
}

/** The row, or null. `missing` is true on an older cloud without the table. */
export async function readTimerRow(client, userId) {
  try {
    const rows = await listUserRows(client, TIMER_TABLE, userId);
    return { row: rows[0] || null, missing: false };
  } catch (error) {
    const msg = String(error?.message || '');
    if (error?.code === 'PGRST205' || error?.code === '42P01' || /does not exist|could not find the table|schema cache/i.test(msg)) {
      return { row: null, missing: true };
    }
    throw error;
  }
}

export async function writeTimerRow(client, userId, state, source = deviceId()) {
  const now = Date.now();
  await upsertUserRows(client, TIMER_TABLE, [{ state: state || null, revision: now, source, updated_at: now }], userId);
  return now;
}

/** When the row says the timer changed after `localUpdatedAt`. */
export function rowIsNewer(row, localState) {
  if (!row) return false;
  const remoteAt = Number(row.state?.updatedAt ?? row.updated_at) || 0;
  const localAt = Number(localState?.updatedAt) || 0;
  if (!row.state && localState) return (Number(row.updated_at) || 0) > localAt;
  return remoteAt > localAt;
}
