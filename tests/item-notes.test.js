import { describe, it, expect } from 'vitest';
import { splitItemLink, joinItemLink, notesForItem, linkIndex, resolveIn, outgoingLinks } from '../src/lib/data/wikiLinks.js';
import { examPreparation } from '../src/lib/data/planning.js';

const exam = { kind: 'exam', id: 'ex-1' };
const state = {
  notes: [
    { id: 'n1', title: 'Lineare Funktionen', body: 'Text\n\n[[exam:ex-1|Lineare Funktionen]]', updatedAt: 1 },
    { id: 'n2', title: 'Formeln', body: 'Siehe [[Probe]]', updatedAt: 2 },
    { id: 'n3', title: 'Anderes', body: 'nichts', updatedAt: 3 },
  ],
  exams: [{ id: 'ex-1', title: 'Lineare Funktionen', moduleId: 'm1', date: '2026-12-22' }, { id: 'ex-2', title: 'Probe' }],
  homework: [{ id: 'h1', title: 'A', moduleId: 'm1' }, { id: 'h2', title: 'B', moduleId: 'm1', done: true }],
  sessions: [
    { id: 's1', examId: 'ex-1', date: '2026-12-15', status: 'done', minutes: 60, focusedMinutes: 45 },
    { id: 's2', examId: 'ex-1', date: '2026-12-18', status: 'planned', minutes: 45 },
    { id: 's3', examId: 'ex-1', date: '2026-12-10', status: 'planned', minutes: 30 },
  ],
};

describe('notes that belong to an exam or homework', () => {
  it('keeps the link as the last line and gives the text back unchanged', () => {
    const body = joinItemLink('Erste Zeile\n\nMehr', exam, 'LB [1] | X');
    expect(body).toBe('Erste Zeile\n\nMehr\n\n[[exam:ex-1|LB  1    X]]');
    expect(splitItemLink(body)).toEqual({ text: 'Erste Zeile\n\nMehr', item: exam });
    expect(splitItemLink(joinItemLink('', exam, 'T'))).toEqual({ text: '', item: exam });
  });
  it('leaves links inside the text alone', () => {
    const body = 'Ende mit [[exam:ex-1|T]]';
    expect(splitItemLink(body)).toEqual({ text: body, item: null });
    expect(splitItemLink('Siehe\n[[Probe]]').item).toBeNull();
  });
  it('finds the exam by id even when a note has the same title', () => {
    expect(resolveIn(linkIndex(state), 'exam:ex-1')).toMatchObject({ kind: 'exam', id: 'ex-1' });
    expect(resolveIn(linkIndex(state), 'exam:gone')).toBeNull();
    expect(outgoingLinks(state, 'n1')[0].entry).toMatchObject({ kind: 'exam', id: 'ex-1' });
  });
  it('lists linked notes from the exam side, by id and by title', () => {
    expect(notesForItem(state, 'exam', 'ex-1').map((n) => n.id)).toEqual(['n1']);
    expect(notesForItem(state, 'exam', 'ex-2').map((n) => n.id)).toEqual(['n2']);
  });
  it('sums up the preparation', () => {
    expect(examPreparation(state, state.exams[0], new Date('2026-12-17T10:00:00'))).toEqual({ done: 45, planned: 45, openHomework: 1 });
  });
});
