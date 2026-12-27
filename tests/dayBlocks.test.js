import { describe, it, expect } from 'vitest';
import { assignLanes, dayBlocks, dayModel } from '../src/lib/data/dayBlocks.js';

const block = (id, start, end) => ({ id, start, end });
const of = (list, id) => list.find((b) => b.id === id);

describe('lanes', () => {
  it('only entries that overlap share the width', () => {
    const out = assignLanes([block('a', 900, 945), block('b', 960, 1020), block('c', 975, 1065)]);
    expect(of(out, 'a')).toMatchObject({ lane: 0, lanes: 1 });
    expect(of(out, 'b')).toMatchObject({ lane: 0, lanes: 2 });
    expect(of(out, 'c')).toMatchObject({ lane: 1, lanes: 2 });
  });
  it('a chain of overlaps is one group and reuses free lanes', () => {
    const out = assignLanes([block('a', 0, 60), block('b', 30, 120), block('c', 60, 90)]);
    expect(out.map((b) => b.lanes)).toEqual([2, 2, 2]);
    expect(of(out, 'c').lane).toBe(0);
  });
  it('back to back is not an overlap', () => {
    expect(assignLanes([block('a', 0, 60), block('b', 60, 120)]).map((b) => b.lanes)).toEqual([1, 1]);
  });
  it('nothing in, nothing out', () => expect(assignLanes([])).toEqual([]));
});

describe('dayBlocks', () => {
  const date = '2026-12-17';
  const state = {
    settings: {},
    modules: [{ id: 'm', title: 'Mathe', code: 'MA' }],
    lessons: [{ id: 'l', dayOfWeek: 4, start: '08:00', end: '09:30', moduleId: 'm', room: 'A1' }],
    exams: [{ id: 'e', title: 'Test', date, time: '08:15', durationMinutes: 45 }, { id: 'u', title: 'Ohne Zeit', date }],
    homework: [{ id: 'h', title: 'Blatt', dueDate: date }, { id: 'd', title: 'Fertig', dueDate: date, done: true }],
    sessions: [
      { id: 's', date, start: '16:00', minutes: 60, title: 'Üben' },
      { id: 'x', date, start: '17:00', status: 'skipped' },
      { id: 't', date, start: '18:00', minutes: 30, title: 'Zahnarzt', external: { type: 'appointment' } },
    ],
    externalBusy: { [date]: [{ id: 'g', start: 1200, end: 1260, title: 'Google' }] },
  };
  it('puts lessons first and marks what lies on one', () => {
    const out = dayBlocks(dayModel(date, state), state);
    expect(out.map((b) => b.id)).toEqual(['l-l', 'e-e', 's-s', 's-t', 'ext-2026-12-17-g']);
    expect(out.map((b) => !!b.onLesson)).toEqual([false, true, false, false, false]);
  });
  it('leaves out hidden kinds', () => {
    const out = dayBlocks(dayModel(date, state), state, { lessons: false, exams: false, events: false, external: false });
    expect(out.map((b) => b.id)).toEqual(['s-s']);
  });
  it('lists only open homework as due', () => expect(dayModel(date, state).due.map((h) => h.id)).toEqual(['h']));
});
