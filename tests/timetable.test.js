import { describe, expect, it } from 'vitest';
import { defaultState, normalizeState } from '../src/lib/data/entities.js';
import { lessonsOnDate, nextLessonDateForModule, nextModuleLesson } from '../src/lib/data/planning.js';
import { nextLesson } from '../src/lib/data/schedule.js';
import { lessonsForDate, overlappingTimetablePeriods, timetablePeriodForDate } from '../src/lib/data/timetable.js';

const periodA = {
  id: 'period-a',
  name: 'Herbst',
  startDate: '2026-08-01',
  endDate: '2026-10-31',
  lessons: [
    { id: 'lesson-a', dayOfWeek: 2, start: '08:00', end: '09:00', moduleId: 'math', teacher: 'Frau Meier', room: 'A1' },
  ],
};

const periodB = {
  id: 'period-b',
  name: 'Winter',
  startDate: '2026-11-01',
  endDate: '2027-01-31',
  lessons: [
    { id: 'lesson-b', dayOfWeek: 2, start: '09:00', end: '10:15', moduleId: 'math', teacher: 'Herr Roth', room: 'B2' },
  ],
};

function state(overrides = {}) {
  return {
    ...defaultState(),
    ...overrides,
    settings: { ...defaultState().settings, ...overrides.settings },
  };
}

describe('date-scoped timetable periods', () => {
  it('selects inclusive period boundaries and returns no lessons for uncovered dates', () => {
    const app = state({ timetablePeriods: [periodA, periodB] });

    expect(timetablePeriodForDate(app.timetablePeriods, '2026-08-01')?.id).toBe('period-a');
    expect(timetablePeriodForDate(app.timetablePeriods, '2026-10-31')?.id).toBe('period-a');
    expect(timetablePeriodForDate(app.timetablePeriods, '2026-11-01')?.id).toBe('period-b');
    expect(lessonsForDate(app, '2027-02-01')).toEqual([]);
    expect(lessonsOnDate(app, '2026-10-27').map((lesson) => lesson.id)).toEqual(['lesson-a']);
    expect(lessonsOnDate(app, '2026-11-03').map((lesson) => lesson.id)).toEqual(['lesson-b']);
  });

  it('refuses ambiguous overlapping periods and reports the conflict', () => {
    const overlapping = { ...periodB, startDate: '2026-10-31' };
    const app = state({ timetablePeriods: [periodA, overlapping] });

    expect(overlappingTimetablePeriods(app.timetablePeriods, periodA)).toHaveLength(2);
    expect(timetablePeriodForDate(app.timetablePeriods, '2026-10-31')).toBeNull();
    expect(lessonsOnDate(app, '2026-10-31')).toEqual([]);
  });

  it('uses the legacy weekly timetable until the first period is configured', () => {
    const legacy = { id: 'legacy', dayOfWeek: 2, start: '08:00', end: '09:00' };
    const app = state({ lessons: [legacy] });

    expect(lessonsForDate(app, '2026-11-03')).toEqual([legacy]);
    expect(lessonsForDate({ ...app, timetablePeriods: [periodA] }, '2026-11-03')).toEqual([]);
  });

  it('chooses the next lesson from the period valid on its date', () => {
    const app = state({ timetablePeriods: [periodA, periodB] });
    const next = nextLesson(app, new Date(2026, 9, 30, 10, 0));

    expect(next).toMatchObject({ date: '2026-11-03', lesson: { id: 'lesson-b', start: '09:00' } });
    expect(nextLessonDateForModule(app, 'math', '2026-10-30')).toBe('2026-11-03');
  });

  it('suggests the next future lesson for a module and skips vacations', () => {
    const app = state({
      timetablePeriods: [periodA, periodB],
      settings: { freeDays: [{ id: 'break', from: '2026-11-03', to: '2026-11-03', label: 'Ferien' }] },
    });

    expect(nextModuleLesson(app, 'math', '2026-10-30', new Date(2026, 9, 30, 10, 0))).toMatchObject({
      date: '2026-11-10',
      lesson: { id: 'lesson-b', start: '09:00' },
    });
    expect(nextModuleLesson(app, 'unknown', '2026-10-30', new Date(2026, 9, 30, 10, 0))).toBeNull();
  });

  it('does not suggest a lesson that has already started today', () => {
    const app = state({ timetablePeriods: [periodA] });

    expect(nextModuleLesson(app, 'math', '2026-10-27', new Date(2026, 9, 27, 8, 30))).toBeNull();
    expect(nextModuleLesson(app, 'math', '2026-10-27', new Date(2026, 9, 27, 7, 0))).toMatchObject({
      date: '2026-10-27',
      lesson: { id: 'lesson-a' },
    });
  });

  it('skips vacation dates when selecting timetable lessons', () => {
    const app = state({
      timetablePeriods: [periodA],
      settings: { freeDays: [{ id: 'break', from: '2026-10-27', to: '2026-10-27', label: 'Ferien' }] },
    });

    expect(lessonsOnDate(app, '2026-10-27')).toEqual([]);
  });

  it('normalizes teachers and rejects invalid period dates without touching dated records', () => {
    const exam = { id: 'exam', title: 'Prüfung', date: '2026-10-20', time: '10:00', updatedAt: 123 };
    const normalized = normalizeState({
      timetablePeriods: [periodA, { ...periodB, id: 'invalid', startDate: '2026-02-30' }],
      exams: [exam],
    });

    expect(normalized.timetablePeriods).toHaveLength(1);
    expect(normalized.timetablePeriods[0].lessons[0]).toMatchObject({ teacher: 'Frau Meier', room: 'A1' });
    expect(normalized.exams[0]).toMatchObject({ date: '2026-10-20', time: '10:00', updatedAt: 123 });
  });
});
