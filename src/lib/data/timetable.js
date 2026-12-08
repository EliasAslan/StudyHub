/**
 * Date-scoped timetable periods. Pure helpers shared by settings, planning,
 * calendar export and future scheduling.
 */

import { isValidDateKey } from './dates.js';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanTime(value, fallback) {
  return typeof value === 'string' && TIME_RE.test(value) ? value : fallback;
}

function normalizeLesson(lesson, index) {
  if (!lesson || typeof lesson !== 'object') return null;
  const dayOfWeek = Number(lesson.dayOfWeek);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) return null;
  const start = cleanTime(lesson.start, '');
  const end = cleanTime(lesson.end, '');
  if (!start || !end || end <= start) return null;
  return {
    id: typeof lesson.id === 'string' && lesson.id ? lesson.id : `period-lesson-${index}`,
    dayOfWeek,
    start,
    end,
    moduleId: typeof lesson.moduleId === 'string' && lesson.moduleId ? lesson.moduleId : null,
    label: typeof lesson.label === 'string' ? lesson.label.slice(0, 100) : '',
    teacher: typeof lesson.teacher === 'string' ? lesson.teacher.slice(0, 100) : '',
    room: typeof lesson.room === 'string' ? lesson.room.slice(0, 80) : '',
    createdAt: Number.isFinite(lesson.createdAt) ? lesson.createdAt : 0,
    updatedAt: Number.isFinite(lesson.updatedAt) ? lesson.updatedAt : 0,
  };
}

export function normalizeTimetablePeriods(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (period) =>
        period &&
        typeof period === 'object' &&
        isValidDateKey(period.startDate) &&
        isValidDateKey(period.endDate) &&
        period.startDate <= period.endDate,
    )
    .map((period, index) => ({
      id: typeof period.id === 'string' && period.id ? period.id : `period-${index}-${period.startDate}`,
      name: typeof period.name === 'string' && period.name.trim() ? period.name.trim().slice(0, 80) : 'Zeitraum',
      startDate: period.startDate,
      endDate: period.endDate,
      lessons: (Array.isArray(period.lessons) ? period.lessons : [])
        .map(normalizeLesson)
        .filter(Boolean),
      createdAt: Number.isFinite(period.createdAt) ? period.createdAt : 0,
      updatedAt: Number.isFinite(period.updatedAt) ? period.updatedAt : 0,
    }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
}

/** Returns the unique period for a date, or null when uncovered/ambiguous. */
export function timetablePeriodForDate(periods, key) {
  if (!isValidDateKey(key)) return null;
  const matches = (Array.isArray(periods) ? periods : []).filter(
    (period) => key >= period.startDate && key <= period.endDate,
  );
  return matches.length === 1 ? matches[0] : null;
}

export function overlappingTimetablePeriods(periods, candidate, ignoreId = null) {
  if (!candidate?.startDate || !candidate?.endDate || candidate.startDate > candidate.endDate) return [];
  return (Array.isArray(periods) ? periods : []).filter(
    (period) =>
      period.id !== ignoreId &&
      candidate.startDate <= period.endDate &&
      candidate.endDate >= period.startDate,
  );
}

/** Period lessons override the legacy weekly schedule; gaps stay unscheduled. */
export function lessonsForDate(state, key) {
  const periods = state?.timetablePeriods || [];
  const period = timetablePeriodForDate(periods, key);
  if (period) return period.lessons;
  if (periods.length) return [];
  return state?.lessons || [];
}

