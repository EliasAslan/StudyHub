import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { appState, createSession, logFocusMinutes, replaceState } from '../src/lib/stores/app.js';
import { defaultState } from '../src/lib/data/entities.js';
import { planWrite } from '../src/lib/data/aiTools.js';
import { executeActions, undoResults } from '../src/lib/services/ai/actions.js';

function plan(name, args) {
  const result = planWrite(get(appState), name, args);
  if (result.error) throw new Error(result.error);
  return result.action;
}

beforeEach(() => {
  const state = defaultState();
  state.modules = [{ id: 'm1', programId: 'program-emvs', code: 'MATH', title: 'Mathematik', createdAt: 1, updatedAt: 1 }];
  state.notes = [
    { id: 'n1', title: 'Ableitungen', body: 'Siehe [[Integrale]]', moduleId: 'm1', type: 'note', createdAt: 1, updatedAt: 1 },
    { id: 'n2', title: 'Integrale', body: 'alt', moduleId: 'm1', type: 'note', createdAt: 1, updatedAt: 1 },
  ];
  state.homework = [
    { id: 'h1', title: 'Serie 4', dueDate: '2026-12-03', done: false, moduleId: 'm1', subtasks: [], createdAt: 1, updatedAt: 1 },
  ];
  replaceState(state, { saveNow: false });
});

describe('executing AI actions through the app store', () => {
  it('creates, updates and deletes with the same rules as the UI, and undoes them', () => {
    const results = executeActions([
      plan('create_item', { type: 'exam', fields: { title: 'Mathe', date: '2026-12-11', moduleId: 'MATH', time: '08:15' } }),
      plan('update_item', { type: 'homework', id: 'h1', fields: { dueDate: '2026-12-10', done: true } }),
      plan('create_item', { type: 'homework', fields: { title: 'Lesen', recurrence: 'weekly', dueDate: '2026-12-08' } }),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    let s = get(appState);
    const exam = s.exams.find((e) => e.title === 'Mathe');
    expect(exam).toMatchObject({ moduleId: 'm1', date: '2026-12-11', time: '08:15', grade: null });
    const hw = s.homework.find((h) => h.id === 'h1');
    expect(hw.dueDate).toBe('2026-12-10');
    expect(hw.doneAt).toBeGreaterThan(0); // set by updateHomework, as in the UI
    expect(s.homework.find((h) => h.title === 'Lesen').recurrence).toMatchObject({ freq: 'weekly', interval: 1 });

    undoResults(results);
    s = get(appState);
    expect(s.exams.find((e) => e.title === 'Mathe')).toBeUndefined();
    expect(s.homework.find((h) => h.id === 'h1')).toMatchObject({ dueDate: '2026-12-03', done: false });
    expect(s.homework.find((h) => h.title === 'Lesen')).toBeUndefined();
  });

  it('adds a plain appointment without Google and keeps it one when it changes', () => {
    const inApp = (name, args) => planWrite({ ...get(appState), app: {} }, name, args).action;
    const [made] = executeActions([inApp('create_item', { type: 'session', fields: { title: 'Zahnarzt', date: '2026-12-10', start: '14:00', minutes: 60, appointment: true, location: 'Bern' } })]);
    const read = () => get(appState).sessions.find((s) => s.id === made.id);
    expect(read().external).toMatchObject({ type: 'appointment', location: 'Bern' });
    const [changed] = executeActions([inApp('update_item', { type: 'session', id: made.id, fields: { location: 'Thun' } })]);
    expect(read()).toMatchObject({ title: 'Zahnarzt', external: { type: 'appointment', location: 'Thun' } });
    undoResults([changed]);
    expect(read().external).toMatchObject({ type: 'appointment', location: 'Bern' });
  });

  it('renames a note with its wiki links and restores both on undo', () => {
    const [result] = executeActions([plan('update_item', { type: 'note', id: 'n2', fields: { title: 'Integralrechnung' } })]);
    expect(result.ok).toBe(true);
    let s = get(appState);
    expect(s.notes.find((n) => n.id === 'n1').body).toBe('Siehe [[Integralrechnung]]');
    undoResults([result]);
    s = get(appState);
    expect(s.notes.find((n) => n.id === 'n2').title).toBe('Integrale');
    expect(s.notes.find((n) => n.id === 'n1').body).toBe('Siehe [[Integrale]]');
  });

  it('deletes a module with everything in it and restores it all', () => {
    const [result] = executeActions([plan('delete_item', { type: 'module', id: 'm1' })]);
    let s = get(appState);
    expect(s.modules).toHaveLength(0);
    expect(s.notes).toHaveLength(0);
    expect(s.tombstones.length).toBeGreaterThan(0);
    undoResults([result]);
    s = get(appState);
    expect(s.modules.map((m) => m.id)).toEqual(['m1']);
    expect(s.notes).toHaveLength(2);
    expect(s.homework).toHaveLength(1);
  });

  it('manages free days inside the settings', () => {
    const [created] = executeActions([plan('create_item', { type: 'free_day', fields: { from: '2027-02-08', to: '2027-02-12', label: 'Sportferien' } })]);
    expect(get(appState).settings.freeDays).toEqual([expect.objectContaining({ from: '2027-02-08', to: '2027-02-12', label: 'Sportferien' })]);
    undoResults([created]);
    expect(get(appState).settings.freeDays).toEqual([]);
  });

  it('reports a record that vanished instead of failing the whole batch', () => {
    const stale = plan('update_item', { type: 'homework', id: 'h1', fields: { important: true } });
    const ok = plan('create_item', { type: 'checklist', fields: { text: 'Wasser trinken' } });
    get(appState).homework = [];
    const results = executeActions([stale, ok]);
    expect(results[0]).toMatchObject({ ok: false });
    expect(results[1]).toMatchObject({ ok: true });
  });
});

describe('session focus persistence', () => {
  it('preserves status and focusedMinutes in createSession and logFocusMinutes', () => {
    const direct = createSession({
      title: 'Direkte Session',
      date: '2026-12-03',
      minutes: 25,
      focusedMinutes: 25,
      status: 'done',
      moduleId: 'm1',
    });
    expect(direct).toMatchObject({ status: 'done', focusedMinutes: 25, minutes: 25 });

    const logged = logFocusMinutes({ link: { kind: 'homework', id: 'h1' }, minutes: 30 });
    expect(logged).toMatchObject({ homeworkId: 'h1', status: 'done', focusedMinutes: 30, minutes: 30 });
  });
});
