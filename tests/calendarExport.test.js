import { describe, expect, it } from 'vitest';
import { buildEvents, buildIcs, icsEscape, foldLine } from '../src/lib/services/calendarExport.js';
import { planPush, eventHash, googleEventId, busyByDate, planPull, pushedShape, remoteTimes, allDayByDate } from '../src/lib/services/calendarSync/diff.js';
import { dateKey } from '../src/lib/data/dates.js';
import { normalizeState } from '../src/lib/data/entities.js';

function sample() {
  return normalizeState({
    modules: [{ id: 'm1', programId: 'program-emvs', code: 'M1', title: 'Mathe' }],
    homework: [
      { id: 'h1', title: 'Blatt; 3, Teil', dueDate: '2026-12-09', moduleId: 'm1' },
      { id: 'h2', title: 'Fertig', dueDate: '2026-12-09', done: true },
    ],
    exams: [
      { id: 'e1', title: 'Test', date: '2026-12-10', time: '08:15', durationMinutes: 90 },
      { id: 'e2', title: 'Ganztag', date: '2026-12-11' },
    ],
    sessions: [
      { id: 's1', title: 'Lernen', date: '2026-12-08', start: '14:00', minutes: 60 },
      { id: 's2', title: 'Offen', date: '2026-12-08', minutes: 30 },
      { id: 's3', title: 'Ausgelassen', date: '2026-12-08', start: '16:00', minutes: 30, status: 'skipped' },
    ],
    lessons: [{ id: 'l1', dayOfWeek: 1, start: '08:00', end: '09:30', moduleId: 'm1', room: 'B1' }],
    settings: { freeDays: [{ from: '2026-12-14', to: '2026-12-14', label: 'Frei' }] },
  });
}

describe('calendar export', () => {
  it('builds events for sessions, exams and open homework in range', () => {
    const ev = buildEvents(sample(), { from: '2026-12-07', to: '2026-12-20' });
    const uids = ev.map((e) => e.uid);
    expect(uids).toContain('session-s1@studyhub');
    expect(uids).toContain('session-s2@studyhub');
    expect(uids).not.toContain('session-s3@studyhub');
    expect(uids).not.toContain('homework-h2@studyhub');
    expect(ev.find((e) => e.uid === 'session-s1@studyhub')).toMatchObject({ allDay: false, startMin: 840, endMin: 900 });
    expect(ev.find((e) => e.uid === 'session-s2@studyhub').allDay).toBe(true);
    expect(ev.find((e) => e.uid === 'exam-e1@studyhub')).toMatchObject({ startMin: 495, endMin: 585 });
    expect(ev.some((e) => e.kind === 'lesson')).toBe(false);
  });

  it('adds lessons per date and skips free days', () => {
    const ev = buildEvents(sample(), { from: '2026-12-07', to: '2026-12-20', include: { lessons: true } });
    const lessons = ev.filter((e) => e.kind === 'lesson').map((e) => e.date);
    expect(lessons).toEqual(['2026-12-07']);
  });

  it('writes valid iCalendar text', () => {
    const ics = buildIcs(sample(), { from: '2026-12-07', to: '2026-12-20' });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics).toContain('DTSTART:20261208T140000');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261208');
    expect(ics).toContain('DTEND;VALUE=DATE:20261210');
    expect(ics).toContain(String.raw`SUMMARY:Fällig: Blatt\; 3\, Teil`);
    expect(icsEscape('a\nb')).toBe(String.raw`a\nb`);
    const long = 'X'.repeat(160);
    expect(foldLine(long).split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});

describe('calendar mirror diff', () => {
  const ev = (uid, summary = 'A') => ({ uid, summary, description: '', date: '2026-12-08', startMin: 600, endMin: 660, allDay: false });

  it('creates, updates, keeps and removes', () => {
    const a = ev('a');
    const b = ev('b');
    const mapping = {
      a: { remoteId: 'ra', hash: eventHash(a) },
      b: { remoteId: 'rb', hash: 'old' },
      gone: { remoteId: 'rg', hash: 'x' },
    };
    const plan = planPush([a, b, ev('c')], mapping);
    expect(plan.keep).toEqual(['a']);
    expect(plan.update.map((u) => u.remoteId)).toEqual(['rb']);
    expect(plan.create.map((c) => c.ev.uid)).toEqual(['c']);
    expect(plan.remove).toEqual([{ uid: 'gone', remoteId: 'rg' }]);
  });

  it('makes stable Google ids in base32hex', () => {
    const id = googleEventId('session-s1@studyhub');
    expect(id).toBe(googleEventId('session-s1@studyhub'));
    expect(id).not.toBe(googleEventId('session-s2@studyhub'));
    expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  it('splits busy ranges per local day', () => {
    const start = new Date(2026, 11, 8, 22, 0).toISOString();
    const end = new Date(2026, 11, 9, 1, 30).toISOString();
    const byDate = busyByDate([{ start, end, source: 'Google' }], (d) => dateKey(d));
    expect(byDate['2026-12-08']).toEqual([{ start: 1320, end: 1440, source: 'Google', startIso: start, endIso: end }]);
    expect(byDate['2026-12-09']).toEqual([{ start: 0, end: 90, source: 'Google', startIso: start, endIso: end }]);
  });
});

describe('two-way calendar sync', () => {
  const ev = (over = {}) => ({ uid: 'session-s1@studyhub', kind: 'session', summary: 'Lernen: Mathe', description: '', date: '2026-12-15', startMin: 600, endMin: 660, allDay: false, ...over });
  const mapped = (e) => ({ [e.uid]: { remoteId: 'r1', hash: eventHash(e), date: e.date, pushed: pushedShape(e) } });

  it('deletes a Study Hub item whose event was deleted in the other calendar', () => {
    const e = ev();
    const plan = planPull([e], mapped(e), { r1: { cancelled: true } });
    expect(plan.deletes).toEqual([{ uid: e.uid, kind: 'session', id: 's1' }]);
  });

  it('takes over a new time and title from the other calendar', () => {
    const e = ev();
    const plan = planPull([e], mapped(e), { r1: { cancelled: false, summary: 'Lernen: Analysis', date: '2026-12-16', startMin: 840, endMin: 930, allDay: false } });
    expect(plan.updates).toEqual([{ uid: e.uid, kind: 'session', id: 's1', patch: { title: 'Analysis', date: '2026-12-16', start: '14:00', minutes: 90 } }]);
  });

  it('keeps a Study Hub edit that is not pushed yet', () => {
    const e = ev();
    const map = mapped(e);
    const edited = ev({ startMin: 700, endMin: 760 });
    const plan = planPull([edited], map, { r1: { cancelled: true } });
    expect(plan.deletes).toEqual([]);
  });

  it('leaves unknown remote events alone and works with older mappings', () => {
    const e = ev();
    const map = { [e.uid]: { remoteId: 'r1', hash: eventHash(e), date: e.date } };
    expect(planPull([e], map, {})).toEqual({ deletes: [], updates: [] });
    const same = { r1: { cancelled: false, summary: e.summary, date: e.date, startMin: 600, endMin: 660, allDay: false } };
    expect(planPull([e], map, same)).toEqual({ deletes: [], updates: [] });
  });

  it('moves a homework deadline and an exam', () => {
    const hw = { uid: 'homework-h1@studyhub', kind: 'homework', summary: 'Fällig: Blatt 3', description: '', date: '2026-12-15', startMin: null, endMin: null, allDay: true };
    const ex = { uid: 'exam-x1@studyhub', kind: 'exam', summary: 'Prüfung: Physik', description: '', date: '2026-12-18', startMin: 480, endMin: 540, allDay: false };
    const map = { [hw.uid]: { remoteId: 'a', hash: eventHash(hw), pushed: pushedShape(hw) }, [ex.uid]: { remoteId: 'b', hash: eventHash(ex), pushed: pushedShape(ex) } };
    const plan = planPull([hw, ex], map, {
      a: { cancelled: false, summary: 'Fällig: Blatt 3', date: '2026-12-17', startMin: null, endMin: null, allDay: true },
      b: { cancelled: false, summary: 'Prüfung: Physik', date: '2026-12-18', startMin: 510, endMin: 600, allDay: false },
    });
    expect(plan.updates).toEqual([
      { uid: hw.uid, kind: 'homework', id: 'h1', patch: { dueDate: '2026-12-17' } },
      { uid: ex.uid, kind: 'exam', id: 'x1', patch: { date: '2026-12-18', time: '08:30', durationMinutes: 90 } },
    ]);
  });

  it('reads remote times in local time and spreads all-day events', () => {
    const start = new Date(2026, 11, 15, 9, 15).toISOString();
    const end = new Date(2026, 11, 15, 10, 0).toISOString();
    expect(remoteTimes({ start, end, allDay: false }, (d) => dateKey(d))).toEqual({ date: '2026-12-15', startMin: 555, endMin: 600, allDay: false });
    const add = (k, n) => dateKey(new Date(new Date(`${k}T12:00:00`).getTime() + n * 864e5));
    const byDay = allDayByDate([{ title: 'Ferien', date: '2026-12-20', endDate: '2026-12-23' }], add);
    expect(Object.keys(byDay)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22']);
  });
});
