import { describe, expect, it } from 'vitest';
import {
  toMinutes,
  fromMinutes,
  isoWeekday,
  lessonsOnDate,
  sessionsOnDate,
  dayLoad,
  firstFreeStart,
  sessionConflicts,
  conflictText,
  nextSchoolDay,
  nextLessonDateForModule,
  rescheduleTargets,
  formatMinutes,
  weekKeys,
  weekModel,
  agendaModel,
  hourRange,
  plannedMinutesFor,
  subtaskCount,
  dayPlan,
} from '../src/lib/data/planning.js';
import { pickStartHere } from '../src/lib/data/startHere.js';
import { normalizeState, ensureSession, normalizeSubtasks, normalizeFreeDays } from '../src/lib/data/entities.js';
import { importData, serializeData } from '../src/lib/services/store.js';
import { toRow, fromRow, rowForLevel, toCloudDataset, fromCloudDataset } from '../src/lib/services/cloudMap.js';
import { mergeStates, cloudLevelOf, isMissingTableError, validateCloudDatasetShape } from '../src/lib/services/cloudSync.js';

// 2026-12-07 is a Monday.
const MON = '2026-12-07';
const at = (key, hh = 10, mm = 0) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, hh, mm);
};

function sample() {
  return normalizeState({
    modules: [{ id: 'm1', programId: 'program-emvs', code: 'M1', title: 'Mathe' }],
    lessons: [
      { id: 'l1', dayOfWeek: 1, start: '08:00', end: '12:00', moduleId: 'm1' },
      { id: 'l2', dayOfWeek: 3, start: '13:00', end: '15:00', moduleId: 'm1' },
    ],
    homework: [{ id: 'h1', title: 'Blatt 3', moduleId: 'm1', dueDate: '2026-12-09', estimateMinutes: 60 }],
    exams: [{ id: 'e1', title: 'Test', date: '2026-12-08', time: '10:00', durationMinutes: 90 }],
    sessions: [
      { id: 's1', homeworkId: 'h1', title: 'Blatt 3', date: MON, start: '14:00', minutes: 60 },
      { id: 's2', title: 'Lesen', date: MON, start: '', minutes: 30 },
    ],
    settings: { dayStartsAt: '08:00', dayEndsAt: '18:00' },
  });
}

describe('planning basics', () => {
  it('converts times and weekdays', () => {
    expect(toMinutes('08:30')).toBe(510);
    expect(toMinutes('24:00')).toBeNull();
    expect(fromMinutes(510)).toBe('08:30');
    expect(isoWeekday(MON)).toBe(1);
    expect(isoWeekday('2026-12-13')).toBe(7);
    expect(weekKeys('2026-12-10')[0]).toBe(MON);
    expect(formatMinutes(45)).toBe('45 Min');
    expect(formatMinutes(90)).toBe('1 h 30');
    expect(formatMinutes(120)).toBe('2 h');
  });

  it('hides lessons on free days', () => {
    const s = sample();
    expect(lessonsOnDate(s, MON)).toHaveLength(1);
    s.settings.freeDays = normalizeFreeDays([{ from: '2026-12-07', to: '2026-12-11', label: 'Ferien' }]);
    expect(lessonsOnDate(s, MON)).toHaveLength(0);
  });

  it('orders sessions: placed by time, unplaced last', () => {
    expect(sessionsOnDate(sample(), MON).map((x) => x.id)).toEqual(['s1', 's2']);
  });

  it('computes planned and free minutes around lessons and sessions', () => {
    const load = dayLoad(sample(), MON, at('2026-12-01'));
    // Window 08–18, lesson 08–12, session 14–15 → gaps 12–14 and 15–18 = 300 min, minus 30 unplaced.
    expect(load.plannedMinutes).toBe(90);
    expect(load.freeMinutes).toBe(270);
    expect(load.gaps).toEqual([
      { start: 720, end: 840 },
      { start: 900, end: 1080 },
    ]);
  });

  it('counts only the rest of today as free', () => {
    const load = dayLoad(sample(), MON, at(MON, 16, 0));
    expect(load.gaps).toEqual([{ start: 960, end: 1080 }]);
  });

  it('suggests the first free quarter hour that fits', () => {
    expect(firstFreeStart(sample(), MON, 60, at('2026-12-01'))).toBe('12:00');
    expect(firstFreeStart(sample(), MON, 150, at('2026-12-01'))).toBe('15:00');
    expect(firstFreeStart(sample(), MON, 400, at('2026-12-01'))).toBe('');
  });

  it('finds conflicts with lessons, exams and late sessions', () => {
    const s = sample();
    expect(conflictText(sessionConflicts(s, { id: 'x', date: MON, start: '11:00', minutes: 60 }))).toMatch(/Unterricht/);
    expect(conflictText(sessionConflicts(s, { id: 'x', date: '2026-12-08', start: '10:30', minutes: 30 }))).toMatch(/Prüfung/);
    expect(conflictText(sessionConflicts(s, { id: 'x', date: MON, start: '14:30', minutes: 30 }))).toMatch(/anderen Session/);
    expect(conflictText(sessionConflicts(s, { id: 'x', date: '2026-12-10', homeworkId: 'h1', minutes: 30 }))).toMatch(/Fälligkeit/);
    expect(sessionConflicts(s, { id: 's1', date: MON, start: '14:00', minutes: 60 })).toEqual([]);
  });

  it('offers reschedule targets with the next lesson of the module', () => {
    const s = sample();
    expect(nextSchoolDay(s, '2026-12-11')).toBe('2026-12-14');
    expect(nextLessonDateForModule(s, 'm1', '2026-12-09')).toBe('2026-12-14');
    const targets = rescheduleTargets(s, s.homework[0], at(MON));
    expect(targets.map((t) => t.key)).toContain('lesson');
    expect(targets.find((t) => t.key === 'tomorrow').date).toBe('2026-12-08');
    expect(targets.length).toBeLessThanOrEqual(4);
    const overdue = rescheduleTargets(s, { ...s.homework[0], dueDate: '2026-12-01' }, at(MON));
    expect(overdue[0]).toMatchObject({ key: 'today', date: MON });
  });

  it('builds a week and an agenda', () => {
    const week = weekModel(sample(), '2026-12-09', at(MON));
    expect(week).toHaveLength(7);
    expect(week[0].isToday).toBe(true);
    expect(week[1].exams).toHaveLength(1);
    expect(week[2].due.map((h) => h.id)).toEqual(['h1']);
    const agenda = agendaModel(sample(), MON, 7, at(MON));
    expect(agenda.map((d) => d.key)).toEqual([MON, '2026-12-08', '2026-12-09']);
  });

  it('sums planned minutes and subtasks', () => {
    expect(plannedMinutesFor(sample(), 'h1')).toBe(60);
    expect(subtaskCount({ subtasks: [{ text: 'a', done: true }, { text: 'b' }] })).toEqual({ done: 1, total: 2 });
  });
});

describe('planning data model', () => {
  it('normalises sessions, subtasks and free days', () => {
    const s = ensureSession({ id: 'x', date: 'bad', start: '25:00', minutes: 2, status: 'weird' });
    expect(s).toMatchObject({ date: null, start: '', minutes: 5, status: 'planned', focusedMinutes: 0 });
    expect(normalizeSubtasks([{ text: ' ' }, { text: 'a', done: true }, null])).toHaveLength(1);
    expect(normalizeFreeDays([{ from: '2026-12-10', to: '2026-12-01' }])[0]).toMatchObject({ from: '2026-12-01', to: '2026-12-10' });
    const st = normalizeState({});
    expect(st.sessions).toEqual([]);
    expect(st.settings.dayEndsAt).toBe('20:00');
  });

  it('round-trips the new fields through a backup, including recurrence', () => {
    const s = sample();
    s.homework[0].important = true;
    s.homework[0].subtasks = [{ id: 'a', text: 'Teil 1', done: false }];
    s.homework[0].recurrence = { freq: 'weekly', interval: 1, seriesId: 'h1' };
    const back = importData(serializeData(s));
    expect(back.success).toBe(true);
    const hw = back.data.homework[0];
    expect(hw).toMatchObject({ important: true, estimateMinutes: 60 });
    expect(hw.subtasks).toHaveLength(1);
    expect(hw.recurrence).not.toBeNull();
    expect(back.data.sessions).toHaveLength(2);
    expect(back.data.exams[0]).toMatchObject({ time: '10:00', durationMinutes: 90 });
  });
});

describe('cloud schema levels', () => {
  it('maps sessions and level-2 columns', () => {
    const s = sample();
    const row = toRow('sessions', s.sessions[0]);
    expect(row).toMatchObject({ homework_id: 'h1', start_time: '14:00', minutes: 60, status: 'planned' });
    expect(fromRow('sessions', row)).toMatchObject({ id: 's1', start: '14:00', homeworkId: 'h1' });
    const hwRow = toRow('homework', { ...s.homework[0], important: true });
    expect(hwRow.important).toBe(true);
    expect(rowForLevel('homework', hwRow, 1)).not.toHaveProperty('important');
    expect(fromRow('homework', rowForLevel('homework', hwRow, 1))).not.toHaveProperty('important');
    expect(toCloudDataset(s).study_sessions).toHaveLength(2);
    expect(fromCloudDataset({ study_sessions: [row] }).sessions).toHaveLength(1);
  });

  it('detects the level and missing-table errors', () => {
    expect(cloudLevelOf({ study_sessions: [] })).toBe(2);
    expect(cloudLevelOf({ study_sessions: null })).toBe(1);
    expect(isMissingTableError({ code: 'PGRST205' })).toBe(true);
    expect(isMissingTableError({ message: 'relation "public.study_sessions" does not exist' })).toBe(true);
    expect(isMissingTableError({ code: '23505' })).toBe(false);
    const tables = Object.fromEntries(
      ['programs', 'modules', 'topics', 'notes', 'homework', 'exams', 'links', 'lessons', 'checklist_items', 'user_settings'].map((t) => [t, []]),
    );
    expect(validateCloudDatasetShape({ ...tables, study_sessions: null })).toBe(true);
  });

  it('keeps fields an older cloud does not store when the cloud row wins', () => {
    const local = sample();
    local.homework[0].important = true;
    local.homework[0].updatedAt = 1;
    const cloudHw = fromRow('homework', rowForLevel('homework', toRow('homework', { ...local.homework[0], title: 'Neu', updatedAt: 5 }), 1));
    const merged = mergeStates(local, { homework: [cloudHw] }).mergedState;
    const hw = merged.homework.find((h) => h.id === 'h1');
    expect(hw.title).toBe('Neu');
    expect(hw.important).toBe(true);
  });
});

describe('home day plan', () => {
  it('shows the lesson now, the next session and free time', () => {
    const p = dayPlan(sample(), at(MON, 9, 0));
    expect(p.current.id).toBe('l1');
    expect(p.nextSession.id).toBe('s1');
    expect(p.sessionNow).toBe(false);
    expect(p.sessions).toHaveLength(2);
    expect(p.examTomorrow?.id).toBe('e1');
  });

  it('marks a running session and school being over', () => {
    const p = dayPlan(sample(), at(MON, 14, 30));
    expect(p.current).toBeNull();
    expect(p.schoolOver).toBe(true);
    expect(p.sessionNow).toBe(true);
    expect(p.nextSession.id).toBe('s1');
  });

  it('puts important homework first on the same due date', () => {
    const s = normalizeState({ homework: [
      { id: 'a', title: 'A', dueDate: '2026-12-09', createdAt: 1 },
      { id: 'b', title: 'B', dueDate: '2026-12-09', important: true, createdAt: 2 },
    ] });
    expect(pickStartHere(s, at(MON)).item.id).toBe('b');
  });
});

describe('hourRange', () => {
  it('shows the study day and widens it for early and late entries', () => {
    const settings = { dayStartsAt: '08:00', dayEndsAt: '18:00' };
    expect(hourRange(settings)).toEqual({ start: 480, end: 1080 });
    expect(hourRange(settings, [{ start: 330, end: 390 }, { start: 1100, end: 1500 }])).toEqual({ start: 300, end: 1440 });
    expect(hourRange({ dayStartsAt: '23:00', dayEndsAt: '23:30' })).toEqual({ start: 1200, end: 1440 });
    expect(hourRange(null)).toEqual({ start: 480, end: 1200 });
  });
});
