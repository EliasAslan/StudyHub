import { describe, it, expect } from 'vitest';
import { shouldShowWeekend, sessionConflictMap } from '../src/lib/data/planning.js';

describe('calendar phase 2 pure helpers', () => {
  const week = [
    '2026-12-14',
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
    '2026-12-18',
    '2026-12-19', // Sa
    '2026-12-20', // So
  ];

  it('hides empty weekend when pref is false and active day is weekday', () => {
    const state = { exams: [], homework: [], sessions: [] };
    expect(shouldShowWeekend(week, state, false, '2026-12-18')).toBe(false);
  });

  it('shows weekend when pref is true even if empty', () => {
    const state = { exams: [], homework: [], sessions: [] };
    expect(shouldShowWeekend(week, state, true, '2026-12-14')).toBe(true);
  });

  it('shows weekend when active day is Saturday or Sunday', () => {
    const state = { exams: [], homework: [], sessions: [] };
    expect(shouldShowWeekend(week, state, false, '2026-12-19')).toBe(true);
    expect(shouldShowWeekend(week, state, false, '2026-12-20')).toBe(true);
  });

  it('shows weekend when open homework, exam, or non-skipped session falls on weekend', () => {
    expect(shouldShowWeekend(week, { homework: [{ dueDate: '2026-12-19', done: true }], exams: [], sessions: [] }, false)).toBe(false);
    expect(shouldShowWeekend(week, { homework: [{ dueDate: '2026-12-19', done: false }], exams: [], sessions: [] }, false)).toBe(true);
    expect(shouldShowWeekend(week, { homework: [], exams: [{ date: '2026-12-20' }], sessions: [] }, false)).toBe(true);
    expect(shouldShowWeekend(week, { homework: [], exams: [], sessions: [{ date: '2026-12-19', status: 'skipped' }] }, false)).toBe(false);
    expect(shouldShowWeekend(week, { homework: [], exams: [], sessions: [{ date: '2026-12-19', status: 'planned' }] }, false)).toBe(true);
  });

  it('precomputes conflict map for planned sessions and skips non-planned ones', () => {
    const state = {
      settings: { freeDays: [] },
      lessons: [{ id: 'l1', dayOfWeek: 5, start: '09:00', end: '10:30' }], // Fri 2026-12-18
      exams: [],
      sessions: [
        { id: 's1', date: '2026-12-18', start: '09:30', minutes: 60, status: 'planned' },
        { id: 's2', date: '2026-12-18', start: '14:00', minutes: 60, status: 'planned' },
        { id: 's3', date: '2026-12-18', start: '09:30', minutes: 60, status: 'done' },
      ],
    };
    const map = sessionConflictMap(state);
    expect(map.get('s1').length).toBeGreaterThan(0);
    expect(map.get('s2')).toEqual([]);
    expect(map.get('s3')).toEqual([]);
  });
});
