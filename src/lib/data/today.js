/**
 * "What matters today, how does my day look, and what should I do next?"
 *
 * Pure, deterministic rules for the Heute page, the phone's command centre and
 * the desktop companion. No scoring magic: every suggestion carries the plain
 * reasons it was picked, and the order follows fixed tiers (see TIERS).
 */

import { addDays, daysBetween, parseDateKey, todayKey, WEEKDAYS } from './dates.js';
import {
  busyBlocks,
  dayLoad,
  formatMinutes,
  freeDayFor,
  fromMinutes,
  isoWeekday,
  lessonsOnDate,
  sessionConflicts,
  sessionsOnDate,
  toMinutes,
} from './planning.js';
import { lessonLabel } from './schedule.js';
import { isAppointment, sessionName } from './appointments.js';

/** Homework without an estimate counts as this much when time is tight. */
export const DEFAULT_ESTIMATE = 30;

/** Lower tier = more pressing. Fixed, so the order is explainable. */
export const TIERS = Object.freeze({
  sessionNow: 0, // a planned session runs now or starts within 15 minutes
  urgent: 1, // overdue, due today, exam within 2 days
  soon: 2, // due tomorrow, or not enough free time left before the due date
  plannedToday: 3, // a session for today without a fixed time
  examPrep: 4, // exam within a week and nothing planned for it
  later: 5, // due within a week
  someday: 6, // due later or without a date
});

const dayFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'short' });

function minuteOf(now) {
  return now.getHours() * 60 + now.getMinutes();
}

function weekdayName(key) {
  const d = parseDateKey(key);
  return d ? dayFmt.format(d).replace('.', '') : '';
}

/** "heute", "morgen", "am Fr", "in 9 Tagen" */
export function whenLabel(days, key) {
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days > 1 && days < 7) return `am ${weekdayName(key)}`;
  return `in ${days} Tagen`;
}

function overdueLabel(days) {
  const n = Math.abs(days);
  return n === 1 ? 'Seit gestern überfällig' : `Seit ${n} Tagen überfällig`;
}

function moduleCode(state, id) {
  const m = (state?.modules || []).find((x) => x.id === id);
  return m ? m.code || m.title || '' : '';
}

/** Free minutes from now until the start of `dueKey` (exclusive). */
export function freeMinutesBefore(state, dueKey, now = new Date()) {
  const today = todayKey(now);
  let total = 0;
  for (let key = today; key && key < dueKey; key = addDays(key, 1)) {
    total += dayLoad(state, key, now).freeMinutes;
    if (daysBetween(today, key) > 21) break;
  }
  return total;
}

/**
 * The gap the user is in right now: minutes until the next lesson, exam or
 * session today (or until the end of the planning window), and what comes.
 */
export function currentGap(state, now = new Date()) {
  const key = todayKey(now);
  const minute = minuteOf(now);
  const end = toMinutes(state?.settings?.dayEndsAt) ?? 20 * 60;
  const blocks = busyBlocks(state, key);
  if (blocks.some((b) => b.start <= minute && minute < b.end)) return null;
  const next = blocks.find((b) => b.start > minute) || null;
  const until = next ? next.start : end;
  if (until <= minute) return null;
  let label = '';
  if (next?.kind === 'lesson') {
    const lesson = (state?.lessons || []).find((l) => l.id === next.id);
    label = lesson ? lessonLabel(state, lesson) : 'Unterricht';
  } else if (next?.kind === 'exam') label = 'Prüfung';
  else if (next?.kind === 'session') label = 'Lernzeit';
  else if (next?.kind === 'external' || next?.kind === 'appointment') label = 'Termin';
  return { minutes: until - minute, until: fromMinutes(until), next: next ? next.kind : 'end', label };
}

function sessionCandidate(state, session, minute) {
  const start = session.start ? toMinutes(session.start) : null;
  const end = start != null ? start + (Number(session.minutes) || 0) : null;
  if (start != null && end <= minute) return null; // over
  const reasons = [];
  let tier = TIERS.plannedToday;
  if (start != null && start - 15 <= minute) {
    tier = TIERS.sessionNow;
    reasons.push(start <= minute ? `Geplant bis ${fromMinutes(end)}` : `Beginnt in ${start - minute} Min`);
  } else if (start != null) {
    tier = TIERS.later;
    reasons.push(`Geplant um ${session.start}`);
  } else {
    reasons.push('Für heute geplant');
  }
  return {
    kind: 'session',
    key: `session:${session.id}`,
    id: session.id,
    item: session,
    title: session.title || 'Lernzeit',
    moduleId: session.moduleId || null,
    minutes: Number(session.minutes) || null,
    tier,
    sortDate: '',
    important: false,
    reasons,
  };
}

function homeworkCandidate(state, hw, now, plannedFor) {
  const today = todayKey(now);
  const days = hw.dueDate ? daysBetween(today, hw.dueDate) : null;
  const estimate = Number(hw.estimateMinutes) || null;
  const reasons = [];
  let tier = TIERS.someday;
  if (days !== null && days < 0) {
    tier = TIERS.urgent;
    reasons.push(overdueLabel(days));
  } else if (days === 0) {
    tier = TIERS.urgent;
    reasons.push('Heute fällig');
  } else if (days === 1) {
    tier = TIERS.soon;
    reasons.push('Morgen fällig');
  } else if (days !== null && days < 7) {
    tier = TIERS.later;
    reasons.push(`Fällig ${whenLabel(days, hw.dueDate)}`);
    const need = estimate || 0;
    if (need) {
      const free = freeMinutesBefore(state, hw.dueDate, now);
      // Tight: the work would take most of the free time that is left.
      if (need >= free * 0.6) {
        tier = TIERS.soon;
        reasons.push(free <= 0 ? `Braucht ${formatMinutes(need)}, bis dann ist nichts mehr frei` : `Braucht ${formatMinutes(need)}, bis dann sind ${formatMinutes(free)} frei`);
      }
    }
  } else if (days !== null) {
    reasons.push(`Fällig ${whenLabel(days, hw.dueDate)}`);
  } else {
    reasons.push('Ohne Fälligkeit');
  }
  if (hw.important) {
    reasons.push('Als wichtig markiert');
    if (tier > TIERS.soon && days !== null && days <= 3) tier = TIERS.soon;
  }
  // Already planned before the due date: no need to push it now.
  const planned = plannedFor.get(hw.id);
  if (planned && tier >= TIERS.soon && (!hw.dueDate || planned.date <= hw.dueDate)) {
    tier = Math.max(tier, TIERS.later);
    reasons.push(planned.date === today ? 'Lernzeit heute geplant' : `Lernzeit ${whenLabel(daysBetween(today, planned.date), planned.date)} geplant`);
  }
  return {
    kind: 'homework',
    key: `homework:${hw.id}`,
    id: hw.id,
    item: hw,
    title: hw.title || 'Hausaufgabe',
    moduleId: hw.moduleId || null,
    minutes: estimate,
    tier,
    sortDate: hw.dueDate || '9999-12-31',
    important: !!hw.important,
    reasons,
  };
}

function examCandidate(state, exam, now, plannedMinutes) {
  const days = daysBetween(todayKey(now), exam.date);
  if (days === null || days < 0 || days > 14) return null;
  const reasons = [days === 0 ? 'Prüfung heute' : days === 1 ? 'Prüfung morgen' : `Prüfung ${whenLabel(days, exam.date)}`];
  let tier = TIERS.someday;
  if (days <= 2) tier = TIERS.urgent;
  else if (days <= 7 && !plannedMinutes) {
    tier = TIERS.examPrep;
    reasons.push('Noch keine Lernzeit geplant');
  } else if (days <= 7) {
    tier = TIERS.later;
    reasons.push(`${formatMinutes(plannedMinutes)} Lernzeit geplant`);
  }
  if (days === 0 && exam.time && toMinutes(exam.time) <= minuteOf(now)) return null;
  return {
    kind: 'exam',
    key: `exam:${exam.id}`,
    id: exam.id,
    item: exam,
    title: exam.title || 'Prüfung',
    moduleId: exam.moduleId || null,
    minutes: null,
    tier,
    sortDate: exam.date,
    important: false,
    reasons,
  };
}

function compareCandidates(a, b) {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.important !== b.important) return a.important ? -1 : 1;
  if (a.fits !== b.fits) return a.fits ? -1 : 1;
  if (a.sortDate !== b.sortDate) return a.sortDate < b.sortDate ? -1 : 1;
  return (a.item.createdAt || 0) - (b.item.createdAt || 0);
}

/**
 * Everything worth doing, most pressing first, each with its reasons.
 * `dismissed` holds candidate keys hidden for today ("Nicht jetzt").
 * `pinned` (a key) moves the user's own choice to the top.
 */
export function rankCandidates(state, now = new Date(), { dismissed = [], pinned = null } = {}) {
  const today = todayKey(now);
  const minute = minuteOf(now);
  const hidden = new Set(dismissed);

  // First planned session per homework (from today on).
  const plannedFor = new Map();
  const examPlanned = new Map();
  for (const s of state?.sessions || []) {
    if (s.status !== 'planned' || !s.date || s.date < today) continue;
    if (s.homeworkId && (!plannedFor.has(s.homeworkId) || s.date < plannedFor.get(s.homeworkId).date)) plannedFor.set(s.homeworkId, s);
    if (s.examId) examPlanned.set(s.examId, (examPlanned.get(s.examId) || 0) + (Number(s.minutes) || 0));
  }

  const out = [];
  for (const s of sessionsOnDate(state, today)) {
    if (s.status !== 'planned' || isAppointment(s)) continue;
    const c = sessionCandidate(state, s, minute);
    if (c) out.push(c);
  }
  // A session today already stands for its homework/exam; skip the duplicate.
  const coveredToday = new Set(out.flatMap((c) => [c.item.homeworkId, c.item.examId]).filter(Boolean));
  for (const hw of state?.homework || []) {
    if (hw.done || coveredToday.has(hw.id)) continue;
    out.push(homeworkCandidate(state, hw, now, plannedFor));
  }
  for (const exam of state?.exams || []) {
    if (coveredToday.has(exam.id)) continue;
    const c = examCandidate(state, exam, now, examPlanned.get(exam.id) || 0);
    if (c) out.push(c);
  }

  const gap = currentGap(state, now);
  for (const c of out) {
    c.fits = !!(gap && c.minutes && c.minutes <= gap.minutes);
    if (c.fits && gap.minutes < 120 && c.tier > TIERS.sessionNow && c.kind !== 'session') {
      c.reasons.push(gap.next === 'end' ? `Passt in die ${gap.minutes} Min bis Tagesende` : `Passt in die ${gap.minutes} Min bis ${gap.label}`);
    }
  }

  const ranked = out.filter((c) => !hidden.has(c.key)).sort(compareCandidates);
  if (pinned) {
    const i = ranked.findIndex((c) => c.key === pinned);
    if (i > 0) {
      const [choice] = ranked.splice(i, 1);
      ranked.unshift({ ...choice, pinned: true, reasons: ['Von dir gewählt', ...choice.reasons] });
    }
  }
  return ranked;
}

/** The suggestion and a few alternatives to choose from. */
export function recommendNext(state, now = new Date(), options = {}) {
  const ranked = rankCandidates(state, now, options);
  // Things due in more than a week or without a date are no "next action".
  const useful = ranked.filter((c) => c.tier < TIERS.someday || c.pinned);
  return {
    primary: useful[0] || null,
    alternatives: ranked.filter((c) => c !== useful[0]).slice(0, 4),
    hiddenCount: (options.dismissed || []).length,
    gap: currentGap(state, now),
  };
}

/** Minutes of homework due today or tomorrow that has no session yet. */
function unplannedDueSoon(state, now) {
  const today = todayKey(now);
  const tomorrow = addDays(today, 1);
  const planned = new Set((state?.sessions || []).filter((s) => s.status === 'planned' && s.date >= today).map((s) => s.homeworkId));
  return (state?.homework || [])
    .filter((h) => !h.done && h.dueDate && h.dueDate <= tomorrow && !planned.has(h.id))
    .reduce((sum, h) => sum + (Number(h.estimateMinutes) || DEFAULT_ESTIMATE), 0);
}

/**
 * What kind of day this is, in one sentence. Kinds: holiday, weekend,
 * school, after-school, free, evening; `overloaded` is set on top when the
 * known work does not fit into the free time left.
 */
export function dayContext(state, now = new Date()) {
  const key = todayKey(now);
  const minute = minuteOf(now);
  const settings = state?.settings || {};
  const endOfDay = toMinutes(settings.dayEndsAt) ?? 20 * 60;
  const free = freeDayFor(settings, key);
  const lessons = lessonsOnDate(state, key);
  const left = lessons.filter((l) => toMinutes(l.end) > minute);
  const load = dayLoad(state, key, now);
  const plannedLeft = sessionsOnDate(state, key)
    .filter((s) => s.status === 'planned' && !isAppointment(s) && (!s.start || toMinutes(s.start) + (Number(s.minutes) || 0) > minute))
    .reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
  const needed = unplannedDueSoon(state, now);
  const overloaded = needed > 0 && needed > load.freeMinutes;
  const dow = isoWeekday(key);
  const weekend = dow >= 6 && !lessons.length;
  const freeText = load.freeMinutes ? `${formatMinutes(load.freeMinutes)} frei` : 'keine freie Zeit mehr';

  let kind;
  let title;
  let line;
  if (minute >= endOfDay) {
    kind = 'evening';
    title = 'Feierabend';
    const tomorrow = addDays(key, 1);
    const tLessons = lessonsOnDate(state, tomorrow);
    const tDue = (state?.homework || []).filter((h) => !h.done && h.dueDate === tomorrow).length;
    const parts = [];
    if (tLessons.length) parts.push(`${tLessons.length} ${tLessons.length === 1 ? 'Lektion' : 'Lektionen'} ab ${tLessons[0].start}`);
    if (tDue) parts.push(`${tDue} fällig`);
    line = parts.length ? `Morgen: ${parts.join(', ')}.` : 'Morgen ist nichts fällig.';
  } else if (free) {
    kind = 'holiday';
    title = free.label || 'Freier Tag';
    line = `Kein Unterricht, ${freeText}.`;
  } else if (weekend) {
    kind = 'weekend';
    title = WEEKDAYS.find((d) => d.value === dow)?.label || 'Wochenende';
    line = `Wochenende, ${freeText}.`;
  } else if (left.length) {
    kind = 'school';
    title = 'Schultag';
    const last = lessons[lessons.length - 1];
    const current = left.find((l) => toMinutes(l.start) <= minute);
    const lead = current ? `Jetzt ${lessonLabel(state, current)} bis ${current.end}` : `Noch ${left.length} ${left.length === 1 ? 'Lektion' : 'Lektionen'}`;
    line = `${lead}, Schluss um ${last.end}. Danach ${freeText}.`;
  } else if (lessons.length) {
    kind = 'after-school';
    title = 'Unterricht vorbei';
    line = `Noch ${freeText} bis ${fromMinutes(endOfDay)}.`;
  } else {
    kind = 'free';
    title = 'Kein Unterricht';
    line = `Heute ohne Lektionen, ${freeText}.`;
  }
  if (overloaded && kind !== 'evening') {
    line = `${line} Bis morgen fällig: etwa ${formatMinutes(needed)} Arbeit, mehr als frei ist.`;
  } else if (plannedLeft && kind !== 'evening') {
    line = `${line} ${formatMinutes(plannedLeft)} Lernzeit geplant.`;
  }
  return {
    kind,
    title,
    line,
    overloaded,
    lessonsTotal: lessons.length,
    lessonsLeft: left.length,
    freeMinutes: load.freeMinutes,
    plannedMinutes: plannedLeft,
    neededMinutes: needed,
  };
}

/**
 * Today as one ordered line: lessons, timed exams, placed sessions, busy
 * times from other calendars and the free gaps (30 minutes or more) in the
 * planning window. Sessions without a time come back separately.
 */
export function todayTimeline(state, now = new Date()) {
  const key = todayKey(now);
  const minute = minuteOf(now);
  const items = [];
  for (const l of lessonsOnDate(state, key)) {
    const start = toMinutes(l.start);
    const end = toMinutes(l.end);
    if (start == null || end == null) continue;
    items.push({ kind: 'lesson', id: l.id, start, end, title: lessonLabel(state, l), detail: l.room || '', moduleId: l.moduleId || null, ref: l });
  }
  const allDayExams = [];
  for (const e of state?.exams || []) {
    if (e.date !== key) continue;
    const start = e.time ? toMinutes(e.time) : null;
    if (start == null) {
      allDayExams.push({ id: e.id, title: e.title || 'Prüfung', detail: moduleCode(state, e.moduleId), moduleId: e.moduleId || null, ref: e });
      continue;
    }
    items.push({ kind: 'exam', id: e.id, start, end: start + (Number(e.durationMinutes) || 60), title: e.title || 'Prüfung', detail: moduleCode(state, e.moduleId), moduleId: e.moduleId || null, ref: e });
  }
  const unplaced = [];
  for (const s of sessionsOnDate(state, key)) {
    if (s.status === 'skipped') continue;
    if (!s.start) {
      if (s.status === 'planned') unplaced.push(s);
      continue;
    }
    const start = toMinutes(s.start);
    items.push({ kind: 'session', id: s.id, start, end: start + (Number(s.minutes) || 0), title: sessionName(s), detail: (isAppointment(s) && s.external.location) || moduleCode(state, s.moduleId), moduleId: s.moduleId || null, done: s.status === 'done', ref: s });
  }
  for (const [i, b] of (state?.externalBusy?.[key] || []).entries()) {
    if (b && b.end > b.start) items.push({ kind: 'external', id: `ext-${i}`, start: b.start, end: b.end, title: b.title || 'Belegt', detail: b.source || 'Kalender', moduleId: null, ref: b });
  }
  // Free gaps of the whole planning window (not just from now), so the line
  // reads the same all day; gaps that are over are marked past.
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  for (const g of dayLoad(state, key, midnight).gaps) {
    const start = Math.max(g.start, g.end > minute && g.start < minute ? minute : g.start);
    if (g.end - start >= 30) items.push({ kind: 'free', id: `free-${g.start}`, start, end: g.end, title: 'Frei', detail: formatMinutes(g.end - start), moduleId: null });
  }
  items.sort((a, b) => a.start - b.start || (a.kind === 'free' ? 1 : -1));
  for (const item of items) {
    item.past = item.end <= minute;
    item.now = item.start <= minute && minute < item.end;
    item.from = fromMinutes(item.start);
    item.to = fromMinutes(item.end);
  }
  return { key, items, unplaced, allDayExams, minute };
}

/**
 * The days ahead, for planning: per day what is due and how much time is
 * free, plus the things that need attention — exams without preparation,
 * larger homework without a session, and planned sessions with conflicts.
 */
export function lookAhead(state, now = new Date(), days = 7) {
  const today = todayKey(now);
  const week = [];
  for (let i = 1; i <= days; i++) {
    const key = addDays(today, i);
    const load = dayLoad(state, key, now);
    const due = (state?.homework || []).filter((h) => !h.done && h.dueDate === key);
    const exams = (state?.exams || []).filter((e) => e.date === key);
    const lessons = lessonsOnDate(state, key);
    week.push({
      key,
      weekday: weekdayName(key),
      day: parseDateKey(key).getDate(),
      due: due.length,
      exams: exams.length,
      lessons: lessons.length,
      freeDay: freeDayFor(state?.settings, key),
      plannedMinutes: load.plannedMinutes,
      freeMinutes: load.freeMinutes,
      neededMinutes: due.reduce((sum, h) => sum + (Number(h.estimateMinutes) || 0), 0),
    });
  }

  const attention = [];
  const horizon = addDays(today, days);
  const sessions = (state?.sessions || []).filter((s) => s.status === 'planned' && s.date && s.date >= today);
  for (const exam of state?.exams || []) {
    const d = daysBetween(today, exam.date);
    if (d === null || d < 1 || d > 14) continue;
    const planned = sessions.filter((s) => s.examId === exam.id).reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
    attention.push({
      kind: 'exam',
      key: `exam:${exam.id}`,
      id: exam.id,
      date: exam.date,
      days: d,
      title: exam.title || 'Prüfung',
      moduleId: exam.moduleId || null,
      plannedMinutes: planned,
      text: planned ? `${formatMinutes(planned)} Lernzeit geplant` : 'Noch keine Lernzeit geplant',
      needsAction: !planned,
      item: exam,
    });
  }
  const plannedHomework = new Set(sessions.map((s) => s.homeworkId).filter(Boolean));
  for (const hw of state?.homework || []) {
    if (hw.done || !hw.dueDate || hw.dueDate > horizon) continue;
    const d = daysBetween(today, hw.dueDate);
    // Due today/tomorrow is the "Jetzt" suggestion's job; small work needs no slot.
    if (d < 2 || plannedHomework.has(hw.id)) continue;
    const estimate = Number(hw.estimateMinutes) || 0;
    if (estimate < 30 && !hw.important) continue;
    attention.push({
      kind: 'unplanned',
      key: `homework:${hw.id}`,
      id: hw.id,
      date: hw.dueDate,
      days: d,
      title: hw.title || 'Hausaufgabe',
      moduleId: hw.moduleId || null,
      text: estimate ? `${formatMinutes(estimate)} geschätzt, keine Lernzeit` : 'Wichtig, keine Lernzeit',
      needsAction: true,
      item: hw,
    });
  }
  for (const s of sessions) {
    if (s.date > horizon) continue;
    const conflicts = sessionConflicts(state, s);
    if (!conflicts.length) continue;
    const late = conflicts.some((c) => c.kind === 'late');
    attention.push({
      kind: 'conflict',
      key: `session:${s.id}`,
      id: s.id,
      date: s.date,
      days: daysBetween(today, s.date),
      title: s.title || 'Lernzeit',
      moduleId: s.moduleId || null,
      text: late ? 'Nach der Fälligkeit geplant' : s.start ? `Um ${s.start} schon belegt` : 'Überschneidung',
      needsAction: true,
      item: s,
    });
  }
  for (const day of week) {
    if (day.neededMinutes && day.neededMinutes > day.freeMinutes + day.plannedMinutes && !day.freeDay) {
      // The day before a full deadline day is where the work must happen.
      attention.push({
        kind: 'tight',
        key: `day:${day.key}`,
        id: day.key,
        date: day.key,
        days: daysBetween(today, day.key),
        title: `${day.weekday} ${day.day}.`,
        moduleId: null,
        text: `${formatMinutes(day.neededMinutes)} fällig, nur ${formatMinutes(day.freeMinutes)} frei`,
        needsAction: true,
        item: null,
      });
    }
  }
  const order = { conflict: 0, tight: 1, exam: 2, unplanned: 3 };
  attention.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : order[a.kind] - order[b.kind]));
  return { week, attention };
}

/**
 * The homework that matters today, once and in reading order: what is late,
 * what is due today, what comes in the next days, and what was finished today.
 * When nothing falls in that window, the nearest later deadline stands in for
 * it, so the list never hides that something is coming.
 */
export function homeworkOverview(state, now = new Date(), { days = 7 } = {}) {
  const today = todayKey(now);
  const horizon = addDays(today, days);
  const planned = new Set(
    (state?.sessions || [])
      .filter((s) => s.status === 'planned' && s.homeworkId && s.date && s.date >= today)
      .map((s) => s.homeworkId),
  );
  const all = state?.homework || [];
  const open = all
    .filter((h) => !h.done)
    .map((h) => ({ ...h, planned: planned.has(h.id) }));
  const dated = open
    .filter((h) => h.dueDate)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || Number(!!b.important) - Number(!!a.important) || (a.createdAt || 0) - (b.createdAt || 0));
  const later = dated.filter((h) => h.dueDate > horizon);
  const within = dated.filter((h) => h.dueDate > today && h.dueDate <= horizon);
  return {
    overdue: dated.filter((h) => h.dueDate < today),
    today: dated.filter((h) => h.dueDate === today),
    upcoming: within,
    next: within.length ? null : later[0] || null,
    done: all.filter((h) => h.done && Number.isFinite(h.doneAt) && todayKey(new Date(h.doneAt)) === today),
    openCount: open.length,
    undatedCount: open.length - dated.length,
  };
}
