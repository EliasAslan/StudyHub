import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { appState, replaceState, updateHomework, updateExam, createHomework, createExam } from '../src/lib/stores/app.js';
import { defaultState } from '../src/lib/data/entities.js';
import { examConflicts, examConflictText } from '../src/lib/data/planning.js';

beforeEach(() => {
  const state = defaultState();
  state.homework = [{ id: 'h1', title: 'Serie 4', dueDate: '2026-12-03', done: false, subtasks: [], createdAt: 1, updatedAt: 1 }];
  state.exams = [
    { id: 'e1', title: 'Mathe', date: '2026-12-11', time: '08:15', createdAt: 1, updatedAt: 1 },
    { id: 'e2', title: 'Englisch', date: '2026-12-12', createdAt: 1, updatedAt: 1 },
  ];
  state.sessions = [{ id: 's1', title: 'Lernen', examId: 'e2', date: '2026-12-11', status: 'planned', minutes: 45, createdAt: 1, updatedAt: 1 }];
  replaceState(state, { saveNow: false });
});

const hw = (id) => get(appState).homework.find((h) => h.id === id);
const ex = (id) => get(appState).exams.find((e) => e.id === id);

describe('dates are checked where they are saved', () => {
  it('keeps the old due date when a bad one comes in, but allows clearing it', () => {
    updateHomework('h1', { dueDate: '2026-13-40', title: 'Serie 5' });
    expect(hw('h1').dueDate).toBe('2026-12-03');
    expect(hw('h1').title).toBe('Serie 5');
    updateHomework('h1', { dueDate: '' });
    expect(hw('h1').dueDate).toBeNull();
    updateHomework('h1', { dueDate: '2026-12-20' });
    expect(hw('h1').dueDate).toBe('2026-12-20');
  });

  it('never stores a bad test date or time', () => {
    updateExam('e1', { date: 'morgen', time: '25:99' });
    expect(ex('e1').date).toBe('2026-12-11');
    expect(ex('e1').time).toBe('');
    updateExam('e1', { date: '' });
    expect(ex('e1').date).toBe('2026-12-11');
  });

  it('creates with clean dates', () => {
    createHomework({ title: 'X', dueDate: 'nope' });
    expect(get(appState).homework.at(-1).dueDate).toBeNull();
    createExam({ title: 'Y', date: '2026-02-30', time: 'abc' });
    const e = get(appState).exams.at(-1);
    expect(e.date).toBe('');
    expect(e.time).toBe('');
  });
});

describe('test conflicts', () => {
  it('finds another test on the same day and study time planned after the test', () => {
    const s = get(appState);
    expect(examConflicts(s, { ...ex('e1'), date: '2026-12-12' })).toEqual([{ kind: 'sameDay', id: 'e2', title: 'Englisch' }]);
    expect(examConflictText(examConflicts(s, { ...ex('e1'), date: '2026-12-12' }))).toBe('Am selben Tag: Englisch');
    expect(examConflicts(s, { ...ex('e2'), date: '2026-12-10' })[0].kind).toBe('sessionAfter');
    expect(examConflicts(s, ex('e1'))).toEqual([]);
  });
});
