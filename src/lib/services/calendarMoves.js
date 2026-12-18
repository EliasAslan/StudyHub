/**
 * Moving calendar entries to another day, with the same rules everywhere
 * (month grid, week and day view, quick view):
 * - homework: the due date changes;
 * - tests: the date changes, then the test conflicts are checked on the saved test;
 * - study time: the date changes, the planning conflicts are checked;
 * - lessons belong to the timetable and are never moved here.
 * The store validates the date again when it saves (see stores/app.js).
 */
import { get } from 'svelte/store';
import { appState, updateHomework, updateExam, updateSession } from '../stores/app.js';
import { examConflicts, examConflictText, sessionConflicts, conflictText } from '../data/planning.js';
import { isValidDateKey, formatDate } from '../data/dates.js';
import { toast } from '../stores/toast.js';

const FIELD = { homework: 'dueDate', exam: 'date', session: 'date' };
const COLLECTION = { homework: 'homework', exam: 'exams', session: 'sessions' };

function find(kind, id) {
  return (get(appState)[COLLECTION[kind]] || []).find((x) => x.id === id) || null;
}

function apply(kind, id, key) {
  if (kind === 'homework') return updateHomework(id, { dueDate: key });
  if (kind === 'exam') return updateExam(id, { date: key });
  if (kind === 'session') return updateSession(id, { date: key });
  return null;
}

/** Warning text for an entry as it is saved now ('' when fine). */
export function moveWarning(kind, id) {
  const state = get(appState);
  const item = find(kind, id);
  if (!item) return '';
  if (kind === 'exam') return examConflictText(examConflicts(state, item));
  if (kind === 'session') return conflictText(sessionConflicts(state, item));
  return '';
}

/**
 * Move an entry to `toKey`. Returns { ok, from, warning } and shows a toast
 * with "Rückgängig" unless `silent`.
 */
export function moveToDate(kind, id, toKey, { silent = false } = {}) {
  if (!FIELD[kind] || !isValidDateKey(toKey)) return { ok: false };
  const item = find(kind, id);
  if (!item) return { ok: false };
  const from = item[FIELD[kind]] || null;
  if (from === toKey) return { ok: false, from };
  apply(kind, id, toKey);
  const warning = moveWarning(kind, id);
  if (!silent) {
    const moved = `«${item.title || 'Eintrag'}» auf ${formatDate(toKey, 'short')} verschoben`;
    toast(warning ? `${moved}. ${warning}.` : moved, {
      action: { label: 'Rückgängig', fn: () => apply(kind, id, from || '') },
    });
  }
  return { ok: true, from, warning };
}

/**
 * Move a session or exam to a specific date and time slot (or clear the time for all-day).
 * Homework is strictly date-based and will only ever update `dueDate`, ignoring `start`/`minutes`.
 * Lessons belong to the timetable and are never moved here.
 */
export function moveToSlot(kind, id, { date, start = '', minutes = null, silent = false } = {}) {
  if (!FIELD[kind] || !isValidDateKey(date)) return { ok: false };
  if (kind === 'homework') return moveToDate('homework', id, date, { silent });
  const item = find(kind, id);
  if (!item) return { ok: false };

  if (kind === 'session') {
    const before = { date: item.date || '', start: item.start || '', minutes: Number(item.minutes) || 30 };
    const patch = { date, start: start || '' };
    if (minutes != null && Number.isFinite(Number(minutes))) patch.minutes = Math.max(15, Math.round(Number(minutes)));
    if (patch.date === before.date && patch.start === before.start && (patch.minutes == null || patch.minutes === before.minutes)) {
      return { ok: false, from: before };
    }
    updateSession(id, patch);
    const warning = moveWarning('session', id);
    if (!silent) {
      const when = `${formatDate(date, 'short')}${patch.start ? ` ${patch.start}` : ''}`;
      toast(warning ? `Verschoben · ${warning}` : `Verschoben auf ${when}`, {
        action: { label: 'Rückgängig', fn: () => updateSession(id, before) },
      });
    }
    return { ok: true, from: before, warning };
  }

  if (kind === 'exam') {
    const before = { date: item.date || '', time: item.time || '', durationMinutes: item.durationMinutes ?? null };
    const patch = { date, time: start || '' };
    if (minutes != null && Number.isFinite(Number(minutes))) patch.durationMinutes = Math.max(15, Math.round(Number(minutes)));
    if (patch.date === before.date && patch.time === before.time && (patch.durationMinutes == null || patch.durationMinutes === before.durationMinutes)) {
      return { ok: false, from: before };
    }
    updateExam(id, patch);
    const warning = moveWarning('exam', id);
    if (!silent) {
      const when = `${formatDate(date, 'short')}${patch.time ? ` ${patch.time}` : ' (ganztags)'}`;
      const msg = `«${item.title || 'Prüfung'}» auf ${when} verschoben`;
      toast(warning ? `${msg}. ${warning}.` : msg, {
        action: { label: 'Rückgängig', fn: () => updateExam(id, before) },
      });
    }
    return { ok: true, from: before, warning };
  }

  return { ok: false };
}
