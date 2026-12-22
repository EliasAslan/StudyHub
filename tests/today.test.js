import { describe, it, expect } from 'vitest';
import { normalizeState } from '../src/lib/data/entities.js';
import { recommendNext, rankCandidates, dayContext, todayTimeline, lookAhead, currentGap, homeworkOverview, TIERS } from '../src/lib/data/today.js';

// Wednesday 2 December 2026.
const at = (h, m = 0, day = 2) => new Date(2026, 11, day, h, m);

function state(extra = {}) {
  const s = normalizeState({
    modules: [
      { id: 'm-math', code: 'MAT', title: 'Mathematik' },
      { id: 'm-eng', code: 'ENG', title: 'Englisch' },
    ],
    lessons: [
      { id: 'l1', dayOfWeek: 3, start: '08:00', end: '09:30', moduleId: 'm-math' },
      { id: 'l2', dayOfWeek: 3, start: '10:00', end: '11:30', moduleId: 'm-eng' },
    ],
    ...extra,
  });
  return s;
}

const hw = (id, dueDate, extra = {}) => ({ id, title: id, dueDate, moduleId: 'm-math', createdAt: 1, ...extra });

describe('recommendNext', () => {
  it('leads with an overdue task and says why', () => {
    const s = state({ homework: [hw('later', '2026-12-04'), hw('late', '2026-12-01')] });
    const { primary } = recommendNext(s, at(12));
    expect(primary.id).toBe('late');
    expect(primary.reasons[0]).toBe('Seit gestern überfällig');
  });

  it('puts a session that starts soon above everything else', () => {
    const s = state({
      homework: [hw('today', '2026-12-02')],
      sessions: [{ id: 'se', title: 'Mathe üben', date: '2026-12-02', start: '15:00', minutes: 45 }],
    });
    const { primary } = recommendNext(s, at(14, 50));
    expect(primary.kind).toBe('session');
    expect(primary.tier).toBe(TIERS.sessionNow);
    expect(primary.reasons[0]).toBe('Beginnt in 10 Min');
  });

  it('raises homework when the free time before the due date is short', () => {
    // Due Friday, needs 15 hours; only 20 free hours are left before it.
    const s = state({ homework: [hw('big', '2026-12-04', { estimateMinutes: 900 }), hw('small', '2026-12-04', { estimateMinutes: 20 })] });
    const ranked = rankCandidates(s, at(12));
    expect(ranked[0].id).toBe('big');
    expect(ranked[0].tier).toBe(TIERS.soon);
    expect(ranked[0].reasons.join(' ')).toMatch(/Braucht 15 h/);
    expect(ranked.find((c) => c.id === 'small').tier).toBe(TIERS.later);
  });

  it('prefers important work on the same tier', () => {
    const s = state({ homework: [hw('a', '2026-12-03'), hw('b', '2026-12-03', { important: true })] });
    expect(recommendNext(s, at(12)).primary.id).toBe('b');
  });

  it('lowers homework that already has a session before it is due', () => {
    const s = state({
      homework: [hw('planned', '2026-12-03'), hw('open', '2026-12-05')],
      sessions: [{ id: 'se', date: '2026-12-02', start: '18:00', minutes: 30, homeworkId: 'planned' }],
    });
    const ranked = rankCandidates(s, at(12));
    // The session itself stands for the homework; no duplicate entry.
    expect(ranked.filter((c) => c.id === 'planned')).toHaveLength(0);
    expect(ranked.some((c) => c.kind === 'session' && c.id === 'se')).toBe(true);
  });

  it('flags an exam within a week that has no study time', () => {
    const s = state({ exams: [{ id: 'ex', title: 'Funktionen', date: '2026-12-07' }] });
    const { primary } = recommendNext(s, at(12));
    expect(primary.kind).toBe('exam');
    expect(primary.reasons).toContain('Noch keine Lernzeit geplant');
  });

  it('notes when a task fits the gap before the next lesson', () => {
    const s = state({ homework: [hw('quick', '2026-12-03', { estimateMinutes: 20 })] });
    const { primary } = recommendNext(s, at(9, 35));
    expect(primary.reasons).toContain('Passt in die 25 Min bis Englisch');
  });

  it('skips dismissed items and honours the user\'s own pick', () => {
    const s = state({ homework: [hw('a', '2026-12-01'), hw('b', '2026-12-03'), hw('c', '2026-12-04')] });
    expect(recommendNext(s, at(12), { dismissed: ['homework:a'] }).primary.id).toBe('b');
    const picked = recommendNext(s, at(12), { pinned: 'homework:c' }).primary;
    expect(picked.id).toBe('c');
    expect(picked.reasons[0]).toBe('Von dir gewählt');
  });

  it('suggests nothing when only far-off work is left', () => {
    const s = state({ homework: [hw('far', '2026-12-30')] });
    const result = recommendNext(s, at(12));
    expect(result.primary).toBeNull();
    expect(result.alternatives).toHaveLength(1);
  });
});

describe('currentGap', () => {
  it('measures the time until the next lesson', () => {
    expect(currentGap(state(), at(9, 40))).toMatchObject({ minutes: 20, until: '10:00', next: 'lesson', label: 'Englisch' });
  });
  it('is null during a lesson', () => {
    expect(currentGap(state(), at(8, 30))).toBeNull();
  });
});

describe('dayContext', () => {
  it('describes a school day with lessons left', () => {
    const c = dayContext(state(), at(9));
    expect(c.kind).toBe('school');
    expect(c.line).toMatch(/^Jetzt Mathematik bis 09:30, Schluss um 11:30\. Danach .* frei\.$/);
  });

  it('switches to the afternoon once school is over', () => {
    expect(dayContext(state(), at(13)).kind).toBe('after-school');
  });

  it('knows weekends, holidays and evenings', () => {
    expect(dayContext(state(), at(10, 0, 5)).kind).toBe('weekend');
    const holiday = state({ settings: { freeDays: [{ id: 'f', from: '2026-12-02', to: '2026-12-02', label: 'Brückentag' }] } });
    expect(dayContext(holiday, at(10))).toMatchObject({ kind: 'holiday', title: 'Brückentag' });
    expect(dayContext(state(), at(21)).kind).toBe('evening');
  });

  it('marks an overloaded day', () => {
    const s = state({ homework: [hw('huge', '2026-12-03', { estimateMinutes: 900 })] });
    const c = dayContext(s, at(12));
    expect(c.overloaded).toBe(true);
    expect(c.line).toMatch(/mehr als frei ist/);
  });
});

describe('todayTimeline', () => {
  it('orders lessons, sessions and free gaps and marks now', () => {
    const s = state({ sessions: [{ id: 'se', title: 'Üben', date: '2026-12-02', start: '14:00', minutes: 60 }, { id: 'loose', date: '2026-12-02', minutes: 30 }] });
    const t = todayTimeline(s, at(10, 15));
    expect(t.items.map((i) => i.kind)).toEqual(['lesson', 'free', 'lesson', 'free', 'session', 'free']);
    expect(t.items[0].past).toBe(true);
    expect(t.items[2].now).toBe(true);
    expect(t.unplaced.map((x) => x.id)).toEqual(['loose']);
  });
});

describe('lookAhead', () => {
  it('lists exams without preparation, unplanned larger work and conflicts', () => {
    const s = state({
      homework: [hw('essay', '2026-12-06', { estimateMinutes: 90 }), hw('tiny', '2026-12-06', { estimateMinutes: 10 })],
      exams: [{ id: 'ex', title: 'Test', date: '2026-12-08' }],
      sessions: [{ id: 'clash', title: 'Kollision', date: '2026-12-09', start: '08:30', minutes: 30 }],
    });
    const { week, attention } = lookAhead(s, at(12));
    expect(week).toHaveLength(7);
    expect(week[0].key).toBe('2026-12-03');
    const kinds = attention.map((a) => `${a.kind}:${a.id}`);
    expect(kinds).toContain('unplanned:essay');
    expect(kinds).not.toContain('unplanned:tiny');
    expect(kinds).toContain('exam:ex');
    expect(kinds).toContain('conflict:clash');
  });
});

describe('homeworkOverview', () => {
  it('groups late, today, next days and finished today', () => {
    const s = state({
      homework: [
        hw('late', '2026-12-01'),
        hw('now', '2026-12-02'),
        hw('soon', '2026-12-04'),
        hw('far', '2026-12-24'),
        hw('none', null),
        hw('fin', '2026-12-02', { done: true, doneAt: at(12).getTime() }),
        hw('old', '2026-11-20', { done: true, doneAt: at(12).getTime() - 3 * 86400000 }),
      ],
      sessions: [{ id: 's', homeworkId: 'soon', status: 'planned', date: '2026-12-03', start: '16:00', minutes: 30 }],
    });
    const o = homeworkOverview(s, at(12));
    const ids = (list) => list.map((h) => h.id);
    expect([ids(o.overdue), ids(o.today), ids(o.upcoming), ids(o.done)]).toEqual([['late'], ['now'], ['soon'], ['fin']]);
    expect(o.upcoming[0].planned).toBe(true);
    expect(o).toMatchObject({ next: null, openCount: 5, undatedCount: 1 });
  });

  it('shows the nearest later deadline when the next days are empty', () => {
    const o = homeworkOverview(state({ homework: [hw('b', '2027-02-01'), hw('a', '2027-01-10')] }), at(12));
    expect(o.upcoming).toEqual([]);
    expect(o.next.id).toBe('a');
  });
});
