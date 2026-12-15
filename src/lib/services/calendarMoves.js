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
