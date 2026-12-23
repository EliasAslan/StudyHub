/**
 * Timetable periods ("Quartale"). The timetable changes about every quarter:
 * each period has its own dates and its own weekly lessons, and the date
 * decides which one counts. Pure and DOM-free.
 *
 * Stored as settings.timetables: [{id, name, from, to, updatedAt, deleted?}].
 * Deleted periods stay as a mark, so that merging two devices per entry never
 * brings one back. A lesson points at its period with `timetableId`; without
 * one it takes place in every period. Without periods every lesson counts,
 * exactly as before this existed.
 */

import { addDays, dateKey, daysBetween, parseDateKey, startOfWeek } from './dates.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** School years are told apart by their start in August. */
const YEAR_START_MONTH = 7;

export function normalizeTimetables(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((t) => {
      if (!t || typeof t.id !== 'string' || !t.id || seen.has(t.id)) return false;
      if (!DATE_RE.test(t.from) || !DATE_RE.test(t.to)) return false;
      seen.add(t.id);
      return true;
    })
    .map((t) => ({
      id: t.id,
      name: (typeof t.name === 'string' ? t.name : '').slice(0, 60),
      from: t.from <= t.to ? t.from : t.to,
      to: t.from <= t.to ? t.to : t.from,
      updatedAt: Number.isFinite(t.updatedAt) ? t.updatedAt : 0,
      ...(t.deleted === true ? { deleted: true } : {}),
    }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** The periods that exist, oldest first. */
export function timetablesOf(settings) {
  return (Array.isArray(settings?.timetables) ? settings.timetables : [])
    .filter((t) => t && !t.deleted)
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** Two devices: the newer version of each period wins, not one whole list. */
export function mergeTimetables(local, cloud) {
  const byId = new Map(normalizeTimetables(cloud).map((t) => [t.id, t]));
  for (const t of normalizeTimetables(local)) {
    const other = byId.get(t.id);
    if (!other || t.updatedAt >= other.updatedAt) byId.set(t.id, t);
  }
  return normalizeTimetables([...byId.values()]);
}

/** The period that contains a date, or null (none set up, or a gap). */
export function timetableOn(settings, key) {
  return timetablesOf(settings).find((t) => key >= t.from && key <= t.to) || null;
}

/** The one to show for a date: active, else the next one, else the last. */
export function nearestTimetable(settings, key) {
  const all = timetablesOf(settings);
  return timetableOn(settings, key) || all.find((t) => t.from > key) || all[all.length - 1] || null;
}

/** Whether a lesson belongs to the timetable of a date (weekday not checked). */
export function lessonActiveOn(settings, lesson, key) {
  const all = timetablesOf(settings);
  if (!all.length) return true;
  const active = timetableOn(settings, key);
  if (!active) return false;
  return !lesson.timetableId || lesson.timetableId === active.id;
}

/** Lessons of one period; with none set up, all of them. */
export function lessonsOfTimetable(state, id) {
  const lessons = state?.lessons || [];
  if (!timetablesOf(state?.settings).length) return [...lessons];
  return lessons.filter((l) => !l.timetableId || l.timetableId === id);
}

/** Lessons of the timetable that counts on a date. */
export function lessonsInForce(state, key) {
  return (state?.lessons || []).filter((l) => lessonActiveOn(state?.settings, l, key));
}

/** First calendar year of the school year a date lies in: 2026 for 2026/27. */
export function schoolYearOf(key) {
  const d = parseDateKey(key);
  if (!d) return null;
  return d.getMonth() >= YEAR_START_MONTH ? d.getFullYear() : d.getFullYear() - 1;
}

export function schoolYearLabel(year) {
  return `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
}

/** Four periods over one school year, without gaps, as a starting point. */
export function suggestQuarters(year) {
  const monday = (y, m, d) => dateKey(startOfWeek(new Date(y, m, d)));
  const starts = [monday(year, 7, 20), monday(year, 10, 12), monday(year + 1, 1, 4), monday(year + 1, 3, 24)];
  const end = addDays(monday(year + 1, 6, 15), 4);
  return starts.map((from, i) => ({ name: `${i + 1}. Quartal`, from, to: i < 3 ? addDays(starts[i + 1], -1) : end }));
}

/** What is wrong with a period's dates, as a sentence, or ''. */
export function timetableProblem(settings, candidate) {
  if (!DATE_RE.test(candidate?.from || '') || !DATE_RE.test(candidate?.to || '')) return 'Beginn und Ende fehlen.';
  if (candidate.to < candidate.from) return 'Das Ende muss nach dem Beginn liegen.';
  const other = timetablesOf(settings).find((t) => t.id !== candidate.id && candidate.from <= t.to && candidate.to >= t.from);
  return other ? `Überschneidet sich mit «${other.name || 'einem anderen Zeitraum'}».` : '';
}

/** Positions of the periods on one bar, in percent of its whole length. */
export function timelineOf(periods, today) {
  if (!periods.length) return { segments: [], today: null };
  const start = periods[0].from;
  const end = periods.reduce((max, t) => (t.to > max ? t.to : max), periods[0].to);
  const total = Math.max(1, daysBetween(start, end) + 1);
  const at = (key) => (daysBetween(start, key) / total) * 100;
  return {
    segments: periods.map((t) => ({ ...t, left: at(t.from), width: ((daysBetween(t.from, t.to) + 1) / total) * 100 })),
    today: today >= start && today <= end ? at(today) + 50 / total : null,
  };
}

/**
 * Change one period. A neighbour that touched the old edge moves along, so
 * shifting the end of one quarter never means editing two. Returns the new
 * list, or a sentence saying why the dates do not work.
 */
export function changeTimetable(settings, id, patch, now = Date.now()) {
  const all = timetablesOf(settings);
  const i = all.findIndex((t) => t.id === id);
  if (i < 0) return { problem: 'Diesen Zeitraum gibt es nicht mehr.' };
  const old = all[i];
  const next = { ...old, ...patch, updatedAt: now };
  const list = all.map((t) => ({ ...t }));
  list[i] = next;
  const prev = list[i - 1];
  const after = list[i + 1];
  if (prev && next.from !== old.from && addDays(prev.to, 1) === old.from) {
    if (next.from <= prev.from) return { problem: `Vor dem Beginn von «${prev.name}».` };
    list[i - 1] = { ...prev, to: addDays(next.from, -1), updatedAt: now };
  }
  if (after && next.to !== old.to && addDays(old.to, 1) === after.from) {
    if (next.to >= after.to) return { problem: `Nach dem Ende von «${after.name}».` };
    list[i + 1] = { ...after, from: addDays(next.to, 1), updatedAt: now };
  }
  const problem = timetableProblem({ timetables: list }, next);
  if (problem) return { problem };
  const gone = (settings?.timetables || []).filter((t) => t.deleted);
  return { timetables: normalizeTimetables([...list, ...gone]) };
}
