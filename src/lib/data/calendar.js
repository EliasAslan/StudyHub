/**
 * Calendar grouping. Pure and DOM-free.
 */

import { monthGrid, todayKey } from './dates.js';
import { lessonsOnDate } from './planning.js';

export function monthModel(year, monthIndex, state, now = new Date()) {
  const weeks = monthGrid(year, monthIndex).map((week) =>
    week.map((key) => {
      const inMonth = Number(key.slice(5, 7)) - 1 === monthIndex && Number(key.slice(0, 4)) === year;
      return {
        key,
        inMonth,
        isToday: key === todayKey(now),
        homework: [],
        exams: [],
        sessions: [],
        lessons: [],
      };
    }),
  );
  const byKey = new Map();
  weeks.forEach((week) => week.forEach((day) => byKey.set(day.key, day)));

  // The grid shows a few days of the neighbouring months; fill those too.
  const flat = weeks.flat();
  const from = flat[0].key;
  const to = flat[flat.length - 1].key;

  for (const day of flat) {
    day.lessons = lessonsOnDate(state, day.key);
  }

  for (const h of state.homework || []) {
    if (!h.dueDate || h.done) continue;
    if (h.dueDate < from || h.dueDate > to) continue;
    byKey.get(h.dueDate)?.homework.push(h);
  }
  for (const s of state.sessions || []) {
    if (!s.date || s.status === 'skipped') continue;
    if (s.date < from || s.date > to) continue;
    byKey.get(s.date)?.sessions.push(s);
  }
  for (const e of state.exams || []) {
    if (!e.date) continue;
    if (e.date < from || e.date > to) continue;
    byKey.get(e.date)?.exams.push(e);
  }

  return weeks;
}

/** All items on one date, homework first. */
export function itemsOnDate(state, key) {
  const homework = (state.homework || []).filter((h) => h.dueDate === key);
  const exams = (state.exams || []).filter((e) => e.date === key);
  const sessions = (state.sessions || []).filter((s) => s.date === key);
  return { homework, exams, sessions };
}
