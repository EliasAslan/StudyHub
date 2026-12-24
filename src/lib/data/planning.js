/**
 * Planning helpers: study sessions, free time, rescheduling.
 * Due dates say when something must be done; sessions say when you work on
 * it. Pure and DOM-free so the calendar, home, widget and tests share it.
 */

import { addDays, dateKey, parseDateKey, todayKey, daysBetween, weekdayShort } from './dates.js';
import { lessonActiveOn } from './timetables.js';
import { isAppointment } from './appointments.js';

export function toMinutes(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function fromMinutes(total) {
  const t = Math.max(0, Math.min(24 * 60 - 1, Math.round(total)));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** 1 = Monday … 7 = Sunday, like lesson.dayOfWeek. */
export function isoWeekday(key) {
  const d = parseDateKey(key);
  if (!d) return null;
  return d.getDay() === 0 ? 7 : d.getDay();
}

/** True when the date lies in one of the settings' free-day ranges. */
export function isFreeDay(settings, key) {
  return freeDayFor(settings, key) !== null;
}

export function freeDayFor(settings, key) {
  for (const range of settings?.freeDays || []) {
    if (range && key >= range.from && key <= (range.to || range.from)) return range;
  }
  return null;
}

/** Lessons on a date, from the timetable of that date (none on free days). Sorted by start. */
export function lessonsOnDate(state, key) {
  if (isFreeDay(state?.settings, key)) return [];
  const dow = isoWeekday(key);
  return (state?.lessons || [])
    .filter((l) => Number(l.dayOfWeek) === dow && lessonActiveOn(state?.settings, l, key))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** Sessions on a date: placed ones by start time, unplaced ones last. */
export function sessionsOnDate(state, key) {
  return (state?.sessions || [])
    .filter((s) => s.date === key)
    .sort((a, b) => {
      if (!a.start && !b.start) return (a.createdAt || 0) - (b.createdAt || 0);
      if (!a.start) return 1;
      if (!b.start) return -1;
      return a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
    });
}

/** Sessions for one homework or exam, oldest first. */
export function sessionsFor(state, kind, id) {
  const key = kind === 'exam' ? 'examId' : 'homeworkId';
  return (state?.sessions || [])
    .filter((s) => s[key] === id)
    .sort((a, b) => ((a.date || '') + (a.start || '') < (b.date || '') + (b.start || '') ? -1 : 1));
}

/** Next planned session for a homework/exam from today on, or null. */
export function nextSessionFor(state, kind, id, now = new Date()) {
  const today = todayKey(now);
  return sessionsFor(state, kind, id).find((s) => s.status === 'planned' && s.date && s.date >= today) || null;
}

/** Minutes still planned (not done) for a homework, and the estimate. */
export function plannedMinutesFor(state, homeworkId) {
  return sessionsFor(state, 'homework', homeworkId)
    .filter((s) => s.status === 'planned')
    .reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
}

/**
 * How far the preparation for an exam is, from what is there anyway: study
 * time done and still planned, and open homework of the module.
 */
export function examPreparation(state, exam, now = new Date()) {
  const today = todayKey(now);
  let done = 0;
  let planned = 0;
  for (const s of sessionsFor(state, 'exam', exam.id)) {
    if (s.status === 'done') done += Number(s.focusedMinutes) || Number(s.minutes) || 0;
    else {
      done += Number(s.focusedMinutes) || 0;
      if (s.status === 'planned' && s.date >= today) planned += Math.max(0, (Number(s.minutes) || 0) - (Number(s.focusedMinutes) || 0));
    }
  }
  const openHomework = exam.moduleId ? (state?.homework || []).filter((h) => !h.done && h.moduleId === exam.moduleId).length : 0;
  return { done, planned, openHomework };
}

export function subtaskCount(hw) {
  const list = Array.isArray(hw?.subtasks) ? hw.subtasks : [];
  return { done: list.filter((s) => s.done).length, total: list.length };
}

/** Busy blocks on a date in minutes: lessons, timed exams, placed sessions. */
export function busyBlocks(state, key, { ignoreSessionId = null } = {}) {
  const blocks = [];
  for (const l of lessonsOnDate(state, key)) {
    const start = toMinutes(l.start);
    const end = toMinutes(l.end);
    if (start != null && end != null && end > start) blocks.push({ kind: 'lesson', id: l.id, start, end });
  }
  for (const e of state?.exams || []) {
    if (e.date !== key || !e.time) continue;
    const start = toMinutes(e.time);
    if (start == null) continue;
    blocks.push({ kind: 'exam', id: e.id, start, end: start + (Number(e.durationMinutes) || 60) });
  }
  for (const s of state?.sessions || []) {
    if (s.date !== key || !s.start || s.id === ignoreSessionId || s.status === 'skipped') continue;
    const start = toMinutes(s.start);
    if (start == null) continue;
    blocks.push({ kind: isAppointment(s) ? 'appointment' : 'session', id: s.id, start, end: start + (Number(s.minutes) || 0) });
  }
  // Busy times from connected calendars (not stored; added by the planner).
  for (const [i, b] of (state?.externalBusy?.[key] || []).entries()) {
    if (b && b.end > b.start && !b.free) blocks.push({ kind: 'external', id: `ext-${i}`, start: b.start, end: b.end, source: b.source || '' });
  }
  return blocks.sort((a, b) => a.start - b.start);
}

/** Merge overlapping blocks into a sorted list of [start, end] ranges. */
function mergeRanges(blocks) {
  const out = [];
  for (const b of [...blocks].sort((a, b2) => a.start - b2.start)) {
    const last = out[out.length - 1];
    if (last && b.start <= last[1]) last[1] = Math.max(last[1], b.end);
    else out.push([b.start, b.end]);
  }
  return out;
}

/**
 * Workload of one day: minutes planned, minutes free inside the planning
 * window (settings.dayStartsAt–dayEndsAt) and the free gaps. On today only
 * the time from now on counts as free.
 */
export function dayLoad(state, key, now = new Date()) {
  const settings = state?.settings || {};
  let from = toMinutes(settings.dayStartsAt) ?? 8 * 60;
  const to = toMinutes(settings.dayEndsAt) ?? 20 * 60;
  const today = todayKey(now);
  if (key < today) from = to;
  else if (key === today) from = Math.max(from, now.getHours() * 60 + now.getMinutes());
  const blocks = busyBlocks(state, key);
  const busy = mergeRanges(blocks.map((b) => ({ start: Math.max(b.start, from), end: Math.min(b.end, to) })).filter((b) => b.end > b.start));
  const gaps = [];
  let cursor = from;
  for (const [s, e] of busy) {
    if (s > cursor) gaps.push({ start: cursor, end: s });
    cursor = Math.max(cursor, e);
  }
  if (to > cursor) gaps.push({ start: cursor, end: to });
  const sessions = sessionsOnDate(state, key).filter((s) => s.status === 'planned' && !isAppointment(s));
  const unplacedMinutes = sessions.filter((s) => !s.start).reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
  const freeMinutes = Math.max(0, gaps.reduce((sum, g) => sum + (g.end - g.start), 0) - unplacedMinutes);
  return {
    plannedMinutes: sessions.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0),
    freeMinutes,
    gaps,
    overbooked: unplacedMinutes > 0 && freeMinutes === 0 && gaps.reduce((sum, g) => sum + (g.end - g.start), 0) < unplacedMinutes,
  };
}

/** First free gap on a date that fits `minutes`, as 'HH:MM', or ''. */
export function firstFreeStart(state, key, minutes, now = new Date()) {
  const { gaps } = dayLoad(state, key, now);
  // Round up to the next quarter hour so blocks line up in the planner.
  for (const g of gaps) {
    const start = Math.ceil(g.start / 15) * 15;
    if (start + minutes <= g.end) return fromMinutes(start);
  }
  return '';
}

/**
 * Problems with a session: overlaps with lessons/exams/sessions, and being
 * planned after the homework is due.
 */
export function sessionConflicts(state, session) {
  const out = [];
  // Appointments are fixed: study time makes room for them, not the other way round.
  if (!session?.date || isAppointment(session)) return out;
  if (session.start) {
    const start = toMinutes(session.start);
    const end = start + (Number(session.minutes) || 0);
    for (const b of busyBlocks(state, session.date, { ignoreSessionId: session.id })) {
      if (start < b.end && end > b.start) out.push({ kind: b.kind, id: b.id });
    }
  }
  if (session.homeworkId) {
    const hw = (state?.homework || []).find((h) => h.id === session.homeworkId);
    if (hw?.dueDate && session.date > hw.dueDate) out.push({ kind: 'late', id: hw.id });
  }
  if (session.examId) {
    const exam = (state?.exams || []).find((e) => e.id === session.examId);
    if (exam?.date && session.date > exam.date) out.push({ kind: 'late', id: exam.id });
  }
  return out;
}

export function conflictText(conflicts) {
  if (!conflicts?.length) return '';
  if (conflicts.some((c) => c.kind === 'late')) return 'Nach der Fälligkeit geplant';
  if (conflicts.some((c) => c.kind === 'exam')) return 'Überschneidet sich mit einer Prüfung';
  if (conflicts.some((c) => c.kind === 'lesson')) return 'Überschneidet sich mit dem Unterricht';
  if (conflicts.some((c) => c.kind === 'external')) return 'Im anderen Kalender belegt';
  if (conflicts.some((c) => c.kind === 'appointment')) return 'Überschneidet sich mit einem Termin';
  return 'Überschneidet sich mit einer anderen Session';
}

/**
 * Problems with a test on its (new) date: another test the same day, a
 * homework or study time for it that would then come after it, or a
 * timed test overlapping another timed test.
 */
export function examConflicts(state, exam) {
  const out = [];
  if (!exam?.date) return out;
  for (const other of state?.exams || []) {
    if (other.id === exam.id || other.date !== exam.date) continue;
    out.push({ kind: 'sameDay', id: other.id, title: other.title });
  }
  for (const s of state?.sessions || []) {
    if (s.examId === exam.id && s.status === 'planned' && s.date && s.date > exam.date) {
      out.push({ kind: 'sessionAfter', id: s.id, title: s.title });
    }
  }
  return out;
}

export function examConflictText(conflicts) {
  if (!conflicts?.length) return '';
  const same = conflicts.filter((c) => c.kind === 'sameDay');
  if (same.length) return same.length === 1 ? `Am selben Tag: ${same[0].title || 'andere Prüfung'}` : `${same.length} weitere Prüfungen am selben Tag`;
  return 'Geplante Lernzeit liegt danach';
}

/** Next school day after `key` (skips weekends and free days). */
export function nextSchoolDay(state, key) {
  let next = addDays(key, 1);
  for (let i = 0; i < 60; i++) {
    const dow = isoWeekday(next);
    if (dow <= 5 && !isFreeDay(state?.settings, next)) return next;
    next = addDays(next, 1);
  }
  return addDays(key, 1);
}

/** Next date after `key` with a lesson of this module, or null. */
export function nextLessonDateForModule(state, moduleId, key) {
  if (!moduleId) return null;
  const lessons = (state?.lessons || []).filter((l) => l.moduleId === moduleId);
  if (!lessons.length) return null;
  let next = addDays(key, 1);
  for (let i = 0; i < 90; i++) {
    if (lessonsOnDate({ lessons, settings: state?.settings }, next).length) return next;
    next = addDays(next, 1);
  }
  return null;
}

/** Quick targets for "Verschieben": tomorrow, next lesson of the module, next week. */
export function rescheduleTargets(state, hw, now = new Date()) {
  const today = todayKey(now);
  const base = hw?.dueDate && hw.dueDate > today ? hw.dueDate : today;
  const targets = [];
  const add = (key, label, date) => {
    if (date && !targets.some((t) => t.date === date)) targets.push({ key, label, date });
  };
  if (!hw?.dueDate || hw.dueDate < today) add('today', 'Heute', today);
  add('tomorrow', 'Morgen', addDays(today, 1));
  const lesson = nextLessonDateForModule(state, hw?.moduleId, base);
  if (lesson) add('lesson', `Nächste Lektion (${weekdayShort(parseDateKey(lesson))})`, lesson);
  add('nextSchoolDay', 'Nächster Schultag', nextSchoolDay(state, base));
  add('week', '+1 Woche', addDays(base, 7));
  return targets.slice(0, 4);
}

/** "45 Min" / "1 h 30" / "2 h" */
export function formatMinutes(total) {
  const n = Math.max(0, Math.round(Number(total) || 0));
  if (n < 60) return `${n} Min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Monday-based keys of the week containing `key`. */
export function weekKeys(key) {
  const dow = isoWeekday(key) || 1;
  const monday = addDays(key, 1 - dow);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * Everything the week planner draws for one week. Each day: lessons,
 * exams, due homework, sessions, free-day label and its load.
 */
export function weekModel(state, anchorKey, now = new Date()) {
  const today = todayKey(now);
  return weekKeys(anchorKey).map((key) => {
    const free = freeDayFor(state?.settings, key);
    return {
      key,
      isToday: key === today,
      isPast: key < today,
      weekday: isoWeekday(key),
      freeDay: free,
      lessons: lessonsOnDate(state, key),
      exams: (state?.exams || []).filter((e) => e.date === key),
      due: (state?.homework || []).filter((h) => h.dueDate === key && !h.done),
      sessions: sessionsOnDate(state, key),
      load: dayLoad(state, key, now),
    };
  });
}

/** Agenda: the next `days` days with anything on them. */
export function agendaModel(state, fromKey, days = 14, now = new Date()) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const key = addDays(fromKey, i);
    const day = {
      key,
      isToday: key === todayKey(now),
      freeDay: freeDayFor(state?.settings, key),
      lessons: lessonsOnDate(state, key),
      exams: (state?.exams || []).filter((e) => e.date === key),
      due: (state?.homework || []).filter((h) => h.dueDate === key && !h.done),
      sessions: sessionsOnDate(state, key),
    };
    if (day.exams.length || day.due.length || day.sessions.length || day.freeDay || day.isToday) out.push(day);
  }
  return out;
}

/** Days between today and a date key, or null. */
export function daysFromToday(key, now = new Date()) {
  if (!key) return null;
  return daysBetween(todayKey(now), key);
}

export { dateKey };

/**
 * What the rest of today looks like, for the home page: the lesson now and
 * next, today's planned sessions (the next one first), free time left and
 * an exam tomorrow. Pure.
 */
export function dayPlan(state, now = new Date()) {
  const key = todayKey(now);
  const minute = now.getHours() * 60 + now.getMinutes();
  const lessons = lessonsOnDate(state, key);
  const current = lessons.find((l) => toMinutes(l.start) <= minute && minute < toMinutes(l.end)) || null;
  const nextLessonToday = lessons.find((l) => toMinutes(l.start) > minute) || null;
  const sessions = sessionsOnDate(state, key).filter((s) => s.status === 'planned' && !isAppointment(s));
  const upcoming = sessions.filter((s) => !s.start || toMinutes(s.start) + (Number(s.minutes) || 0) > minute);
  const runningSession = upcoming.find((s) => s.start && toMinutes(s.start) <= minute) || null;
  const nextSession = runningSession || upcoming.find((s) => s.start) || upcoming[0] || null;
  const tomorrow = addDays(key, 1);
  const examTomorrow = (state?.exams || []).find((e) => e.date === tomorrow) || null;
  const lessonsLeft = lessons.filter((l) => toMinutes(l.end) > minute).length;
  return {
    key,
    freeDay: freeDayFor(state?.settings, key),
    current,
    nextLesson: nextLessonToday,
    lessonsLeft,
    sessions: upcoming,
    nextSession,
    sessionNow: !!runningSession,
    freeMinutes: dayLoad(state, key, now).freeMinutes,
    examTomorrow,
    schoolOver: lessons.length > 0 && lessonsLeft === 0,
  };
}

/**
 * Hours a day grid shows without «24 h»: the study day from the settings, wider
 * where something starts earlier or ends later, in whole hours, at least four.
 */
export function hourRange(settings, blocks = []) {
  let start = toMinutes(settings?.dayStartsAt) ?? 480;
  let end = toMinutes(settings?.dayEndsAt) ?? 1200;
  for (const b of blocks) {
    start = Math.min(start, b.start);
    end = Math.max(end, b.end);
  }
  end = Math.min(24 * 60, Math.ceil(end / 60) * 60);
  start = Math.max(0, Math.min(Math.floor(start / 60) * 60, 20 * 60));
  return { start, end: Math.max(end, start + 240) };
}

/**
 * Single source of truth for weekend visibility across the week grid and day strip.
 * Shows Sat/Sun when the preference is on, when any weekend day has content, or
 * when the currently focused day is itself on the weekend.
 */
export function shouldShowWeekend(weekDayKeys, state, weekendPref = false, activeKey = '') {
  if (weekendPref === true) return true;
  const weekend = (weekDayKeys || []).slice(5);
  if (!weekend.length) return false;
  if (activeKey && weekend.includes(activeKey)) return true;
  return weekend.some(
    (key) =>
      (state?.exams || []).some((e) => e.date === key) ||
      (state?.homework || []).some((h) => !h.done && h.dueDate === key) ||
      (state?.sessions || []).some((s) => s.date === key && s.status !== 'skipped'),
  );
}

/**
 * Precompute conflicts for a set of sessions once per reactive update instead of
 * running sessionConflicts() inside the template loop for every rendered block.
 */
export function sessionConflictMap(state, sessions = state?.sessions || []) {
  const map = new Map();
  for (const se of sessions) {
    if (!se || !se.id) continue;
    map.set(se.id, se.status === 'planned' ? sessionConflicts(state, se) : []);
  }
  return map;
}
