import { describe, it, expect } from 'vitest';
import {
  normalizeTimetables, timetablesOf, timetableOn, lessonsOfTimetable, suggestQuarters, mergeTimetables,
  changeTimetable, timetableProblem, schoolYearOf, schoolYearLabel, timelineOf, nearestTimetable,
} from '../src/lib/data/timetables.js';
import { lessonsOnDate, nextLessonDateForModule } from '../src/lib/data/planning.js';
import { nextLesson } from '../src/lib/data/schedule.js';
import { buildEvents } from '../src/lib/services/calendarExport.js';
import { normalizeState } from '../src/lib/data/entities.js';
import { parseTimeInput, stepTime } from '../src/lib/data/timeInput.js';
import { addDays } from '../src/lib/data/dates.js';
import { toRow, fromRow, rowForLevel, tombstoneToRow } from '../src/lib/services/cloudMap.js';
import { mergeStates, cloudLevelOf, uploadMergedData, clearLastSyncedUid } from '../src/lib/services/cloudSync.js';
import { recurrenceRule, mergeAttendees, eventPatch, eventShape } from '../src/lib/services/calendarSync/google.js';

const Q = [
  { id: 'q1', name: 'Q1', from: '2026-08-17', to: '2026-11-08', updatedAt: 1 },
  { id: 'q2', name: 'Q2', from: '2026-11-09', to: '2027-01-31', updatedAt: 1 },
];
// Mondays: 2026-11-02 is in Q1, 2026-11-09 in Q2.
const lessons = [
  { id: 'a', dayOfWeek: 1, start: '08:00', end: '08:45', moduleId: 'm', timetableId: 'q1' },
  { id: 'b', dayOfWeek: 1, start: '10:00', end: '10:45', moduleId: 'm', timetableId: 'q2' },
  { id: 'c', dayOfWeek: 1, start: '12:00', end: '12:45', label: 'Lunch', timetableId: null },
];
const state = { settings: { timetables: Q, freeDays: [] }, lessons, homework: [], exams: [], sessions: [], modules: [] };
const ids = (key, s = state) => lessonsOnDate(s, key).map((l) => l.id);

describe('timetable periods', () => {
  it('switches on the day the next period starts and keeps the past', () => {
    expect(ids('2026-11-02')).toEqual(['a', 'c']);
    expect(ids('2026-11-09')).toEqual(['b', 'c']);
    expect(timetableOn(state.settings, '2026-11-08').id).toBe('q1');
  });

  it('has no lessons outside every period, and all of them without periods', () => {
    expect(ids('2026-08-10')).toEqual([]);
    expect(ids('2026-11-02', { ...state, settings: {} })).toEqual(['a', 'b', 'c']);
  });

  it('is followed by next lesson, module dates and the export', () => {
    expect(nextLesson(state, new Date(2026, 10, 2, 13, 0)).lesson.id).toBe('b');
    const only = { ...state, lessons: [lessons[1]] };
    expect(nextLessonDateForModule(only, 'm', '2026-10-20')).toBe('2026-11-09');
    const events = buildEvents(state, { from: '2026-11-02', to: '2026-11-09', include: { lessons: true } }).filter((e) => e.kind === 'lesson');
    expect(events.map((e) => e.uid.split('-')[1])).toEqual(['a', 'c', 'b', 'c']);
  });

  it('suggests four periods without gaps or overlaps', () => {
    for (const year of [2024, 2025, 2026, 2027, 2028]) {
      const quarters = suggestQuarters(year);
      expect(quarters).toHaveLength(4);
      for (let i = 1; i < 4; i++) expect(quarters[i].from).toBe(addDays(quarters[i - 1].to, 1));
      expect(quarters.every((q) => q.from < q.to && schoolYearOf(q.from) === year)).toBe(true);
    }
    const next = suggestQuarters(2027)[0].from;
    expect(suggestQuarters(2026)[3].to < next).toBe(true);
    expect(schoolYearLabel(2099)).toBe('2099/00');
  });

  it('moves a touching neighbour along and refuses an overlap', () => {
    const { timetables } = changeTimetable({ timetables: Q }, 'q1', { to: '2026-11-15' }, 5);
    expect(timetables[1]).toMatchObject({ id: 'q2', from: '2026-11-16', updatedAt: 5 });
    expect(changeTimetable({ timetables: Q }, 'q1', { to: '2027-03-01' }).problem).toContain('Q2');
    const gap = [Q[0], { ...Q[1], from: '2026-11-20' }];
    expect(changeTimetable({ timetables: gap }, 'q1', { to: '2026-11-25' }).problem).toContain('Überschneidet');
    expect(changeTimetable({ timetables: Q }, 'q1', { to: '2026-08-01' }).problem).toBeTruthy();
    expect(timetableProblem({ timetables: Q }, { id: 'x', from: '2027-02-01', to: '2027-03-01' })).toBe('');
  });

  it('survives broken data', () => {
    expect(normalizeTimetables([null, { id: 'x' }, { id: 'y', from: '2026-02-01', to: '2026-01-01' }])).toHaveLength(1);
    expect(nearestTimetable({}, '2026-01-01')).toBeNull();
    expect(timelineOf([], '2026-01-01').segments).toEqual([]);
    const s = normalizeState({ lessons: [{ id: 'l' }], settings: { timetables: Q } });
    expect(s.lessons[0]).toMatchObject({ teacher: '', timetableId: null });
    expect(lessonsOfTimetable(s, 'q1')).toHaveLength(1);
  });
});

describe('periods in the cloud', () => {
  const v3 = { ...toRow('settings', { updatedAt: 1, timetables: [] }) };
  const empty = { programs: [], modules: [], topics: [], notes: [], homework: [], exams: [], links: [], lessons: [], study_sessions: [], checklist_items: [], user_settings: [] };

  it('round-trips the new columns and leaves them out for an older cloud', () => {
    const row = toRow('lessons', { ...lessons[0], teacher: 'Frau Keller' });
    expect(fromRow('lessons', row)).toMatchObject({ teacher: 'Frau Keller', timetableId: 'q1' });
    const old = rowForLevel('lessons', row, 2);
    expect(old).not.toHaveProperty('teacher');
    expect(fromRow('lessons', old)).not.toHaveProperty('timetableId');
    expect(Object.keys(tombstoneToRow('lessons', { id: 'x', deletedAt: 1 })).sort()).toEqual(Object.keys(row).sort());
  });

  it('tells the level from the columns it sees', () => {
    expect(cloudLevelOf({ ...empty, study_sessions: null })).toBe(1);
    expect(cloudLevelOf(empty)).toBe(2);
    expect(cloudLevelOf({ ...empty, user_settings: [rowForLevel('user_settings', v3, 2)] })).toBe(2);
    expect(cloudLevelOf({ ...empty, user_settings: [v3] })).toBe(3);
  });

  it('merges period by period, whichever settings are newer', () => {
    const local = { settings: { updatedAt: 9, theme: 'dark', timetables: [Q[0]] } };
    const cloud = { settings: { updatedAt: 5, theme: 'light', timetables: [{ ...Q[0], deleted: true, updatedAt: 7 }, Q[1]] } };
    for (const [a, b] of [[local, cloud], [cloud, local]]) {
      const { settings } = mergeStates(a, b).mergedState;
      expect(settings.theme).toBe('dark');
      expect(timetablesOf(settings).map((t) => t.id)).toEqual(['q2']);
    }
    expect(mergeTimetables(Q, undefined)).toHaveLength(2);
  });

  it('keeps this device\'s periods when the cloud has no column for them', () => {
    const cloud = { settings: fromRow('settings', rowForLevel('user_settings', toRow('settings', { updatedAt: 99 }), 2)) };
    expect(mergeStates({ settings: { updatedAt: 1, timetables: Q } }, cloud).mergedState.settings.timetables).toHaveLength(2);
  });

  function fakeCloud(tables) {
    const db = structuredClone(tables);
    return {
      db,
      auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
      from: (t) => ({
        select: () => ({ eq: async () => ({ data: structuredClone(db[t]) }) }),
        upsert: async (rows) => {
          for (const r of rows) {
            const i = db[t].findIndex((x) => x.id === r.id);
            if (i < 0) db[t].push(r);
            else db[t][i] = { ...db[t][i], ...r };
          }
          return {};
        },
      }),
    };
  }

  it('holds back lessons of new periods until the cloud can tell them apart', async () => {
    const merged = normalizeState({ lessons, settings: { timetables: Q, updatedAt: 3 } });
    const oldCloud = fakeCloud({ ...empty, lessons: [rowForLevel('lessons', toRow('lessons', { ...lessons[0], updatedAt: 1 }), 2)] });
    await uploadMergedData(oldCloud, merged, { uid: 'u' });
    expect(oldCloud.db.lessons.map((r) => r.id).sort()).toEqual(['a', 'c']);

    const newCloud = fakeCloud({ ...empty, user_settings: [{ ...v3, user_id: 'u' }] });
    await uploadMergedData(newCloud, merged, { uid: 'u' });
    expect(newCloud.db.lessons).toHaveLength(3);
    expect(newCloud.db.lessons.find((r) => r.id === 'b').timetable_id).toBe('q2');
    clearLastSyncedUid();
  });
});

describe('typed times', () => {
  it('reads every common way to write 24 hours', () => {
    const cases = { 8: '08:00', 830: '08:30', '0830': '08:30', '8:30': '08:30', '8.30': '08:30', '14 Uhr': '14:00', '14h30': '14:30', '': '' };
    for (const [text, time] of Object.entries(cases)) expect(parseTimeInput(text)).toBe(time);
    for (const bad of ['25', '12:75', 'abc', '8:30 pm']) expect(parseTimeInput(bad)).toBeNull();
  });
  it('steps on the grid and stays within the day', () => {
    expect(stepTime('08:10', 1)).toBe('08:15');
    expect(stepTime('08:10', -1)).toBe('08:00');
    expect(stepTime('23:45', 1)).toBe('23:45');
    expect(stepTime('00:00', -1)).toBe('00:00');
  });
});

describe('Google: series, guests, invitations', () => {
  it('builds a rule that ends on the chosen day', () => {
    expect(recurrenceRule({ every: 'biweekly' })).toBe('RRULE:FREQ=WEEKLY;INTERVAL=2');
    expect(recurrenceRule({ every: 'weekly', until: '2027-01-31' }, true)).toBe('RRULE:FREQ=WEEKLY;UNTIL=20270131');
    expect(recurrenceRule({ every: 'weekly', until: '2027-01-31' })).toMatch(/UNTIL=\d{8}T\d{6}Z$/);
    expect(recurrenceRule({ every: '' })).toBe('');
    const body = eventPatch({ title: 'x', startIso: 'a', endIso: 'b', repeat: { every: 'weekly' }, timeZone: 'Europe/Zurich' });
    expect(body.start).toEqual({ dateTime: 'a', timeZone: 'Europe/Zurich' });
  });
  it('never overwrites an answer given in the meantime', () => {
    const current = [{ email: 'Anna@x.ch', responseStatus: 'accepted', comment: 'ok' }, { email: 'room', resource: true }];
    const next = mergeAttendees(current, [{ email: 'anna@x.ch', status: 'needsAction' }, { email: 'neu@x.ch' }]);
    expect(next).toEqual([current[0], { email: 'neu@x.ch' }, current[1]]);
  });
  it('offers an answer only for invitations by others', () => {
    const invite = { id: '1', start: { date: '2026-12-24' }, end: { date: '2026-12-25' }, organizer: { email: 'o' }, attendees: [{ self: true, email: 'me', responseStatus: 'tentative' }] };
    expect(eventShape(invite, { id: 'c', writable: true })).toMatchObject({ canRespond: true, response: 'tentative', editable: false });
    expect(eventShape({ ...invite, organizer: { self: true } }, { id: 'c' }).canRespond).toBe(false);
  });
});
