import { describe, expect, it } from 'vitest';
import { createUi, persistable, transition, mayDock, STATES } from '../desktop/Seelen-StudyHub/src/state.js';
import {
  frameFor,
  growDirection,
  nextMonitor,
  normalizePlacement,
  pickMonitor,
  placementAfterDrag,
  TASKBAR,
  marginsFor,
  isNear,
} from '../desktop/Seelen-StudyHub/src/placement.js';
import { checklistRows, durationsFor, pendingChanges, pillContent, validateSnapshot, widgetActionsPath } from '../desktop/Seelen-StudyHub/src/content.js';
import { parseWidgetActions, planWidgetActions } from '../src/lib/data/widgetActions.js';

const EVENTS = ['hover-open', 'hover-close', 'pill', 'open', 'outside', 'escape', 'hotkey', 'dock', 'idle', 'wake', 'announce', 'announce-end', 'watched', 'pin', 'step-up', 'step-down', 'nonsense'];

const at = (state, source = null, pinned = false) => ({ state, source, pinned });

describe('companion state machine', () => {
  it('opens a glance on hover and closes it when the mouse leaves', () => {
    const peek = transition(at('compact'), 'hover-open');
    expect(peek).toMatchObject({ state: 'preview', source: 'hover' });
    expect(transition(peek, 'hover-close').state).toBe('compact');
    expect(transition(at('compact'), 'hover-open', { hoverPeek: false }).state).toBe('compact');
  });

  it('never closes a panel the user opened just because the mouse left', () => {
    const open = transition(at('compact'), 'pill');
    expect(open).toMatchObject({ state: 'expanded', source: 'user' });
    expect(transition(open, 'hover-close')).toBe(open);
    expect(transition(at('preview', 'user'), 'hover-close').state).toBe('preview');
  });

  it('closes on click outside unless pinned', () => {
    expect(transition(at('expanded', 'user'), 'outside').state).toBe('compact');
    expect(transition(at('expanded', 'user', true), 'outside').state).toBe('expanded');
    expect(transition(at('preview', 'hover'), 'outside').state).toBe('compact');
  });

  it('steps back one level per Escape, down to the bar', () => {
    let ui = at('expanded', 'user', true);
    ui = transition(ui, 'escape');
    expect(ui.state).toBe('compact');
    ui = transition(ui, 'escape');
    expect(ui).toMatchObject({ state: 'docked', pinned: false });
    expect(transition(ui, 'escape')).toBe(ui);
    expect(transition(ui, 'wake').state).toBe('compact');
    expect(transition(ui, 'pill').state).toBe('compact');
  });

  it('docks only the plain pill when idle', () => {
    expect(transition(at('compact'), 'idle').state).toBe('docked');
    expect(transition(at('compact', null, true), 'idle').state).toBe('compact');
    expect(transition(at('preview', 'hover'), 'idle').state).toBe('preview');
    expect(transition(at('expanded', 'user'), 'idle').state).toBe('expanded');
    expect(transition(at('docked'), 'announce')).toMatchObject({ state: 'preview', source: 'announce' });
  });

  it('decides when the pill may rest', () => {
    const base = { ui: at('compact'), delayMs: 3000, pointerInside: false, timerRunning: false, stayWhileTimer: true };
    expect(mayDock(base)).toBe(true);
    expect(mayDock({ ...base, delayMs: 0 })).toBe(false);
    expect(mayDock({ ...base, pointerInside: true })).toBe(false);
    expect(mayDock({ ...base, timerRunning: true })).toBe(false);
    expect(mayDock({ ...base, timerRunning: true, stayWhileTimer: false })).toBe(true);
    expect(mayDock({ ...base, ui: at('expanded', 'user') })).toBe(false);
    expect(mayDock({ ...base, ui: at('compact', null, true) })).toBe(false);
  });

  it('toggles with the hotkey from any state', () => {
    expect(transition(at('docked'), 'hotkey').state).toBe('expanded');
    expect(transition(at('preview', 'hover'), 'hotkey').state).toBe('expanded');
    expect(transition(at('expanded', 'user'), 'hotkey').state).toBe('compact');
  });

  it('announces only from the plain pill and only closes its own announcement', () => {
    expect(transition(at('compact'), 'announce')).toMatchObject({ state: 'preview', source: 'announce' });
    expect(transition(at('expanded', 'user'), 'announce').state).toBe('expanded');
    expect(transition(at('preview', 'hover'), 'announce-end').state).toBe('preview');
    expect(transition(at('preview', 'announce'), 'watched').source).toBe('hover');
  });

  it('pins open and unpins in place', () => {
    const pinned = transition(at('compact'), 'pin');
    expect(pinned).toMatchObject({ state: 'expanded', pinned: true });
    expect(transition(pinned, 'pin')).toMatchObject({ state: 'expanded', pinned: false });
  });

  it('returns the same object when nothing changes', () => {
    const ui = at('compact');
    expect(transition(ui, 'hover-close')).toBe(ui);
    expect(transition(ui, 'outside')).toBe(ui);
    expect(transition(ui, 'nonsense')).toBe(ui);
  });

  it('survives any sequence of events in a valid state', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let ui = createUi(null);
    for (let i = 0; i < 5000; i++) {
      ui = transition(ui, EVENTS[Math.floor(random() * EVENTS.length)], { hoverPeek: random() > 0.2 });
      expect(STATES).toContain(ui.state);
      if (ui.state === 'compact' || ui.state === 'docked') expect(ui.source).toBeNull();
      if (ui.state === 'docked') expect(ui.pinned).toBe(false);
    }
  });

  it('only brings a pinned panel back after a restart', () => {
    expect(createUi(persistable(at('expanded', 'user', true))).state).toBe('expanded');
    expect(createUi(persistable(at('expanded', 'user', false))).state).toBe('compact');
    expect(createUi(persistable(at('docked'))).state).toBe('compact');
    expect(createUi({ state: 'expanded', pinned: 'yes' }).state).toBe('compact');
  });
});

const primary = { id: 'A', isPrimary: true, scaleFactor: 1, rect: { left: 0, top: 0, right: 1920, bottom: 1080 } };
const second = { id: 'B', isPrimary: false, scaleFactor: 1.5, rect: { left: 1920, top: -200, right: 4480, bottom: 1240 } };
const monitors = [primary, second];

describe('companion placement', () => {
  it('cleans junk and keeps the defaults', () => {
    expect(normalizePlacement({ edge: 'middle', offset: 7, gap: -3, anchorX: 'x' })).toMatchObject({ edge: 'top', offset: 1, gap: 0, anchorX: 0.5 });
  });

  it('falls back to the primary monitor when the saved one is gone', () => {
    expect(pickMonitor(monitors, 'B').id).toBe('B');
    expect(pickMonitor(monitors, 'gone').id).toBe('A');
    expect(pickMonitor([], 'A')).toBeNull();
    expect(nextMonitor(monitors, 'A').id).toBe('B');
    expect(nextMonitor([primary], 'A')).toBeNull();
  });

  it('sits at each edge and grows inward', () => {
    const size = { width: 200, height: 60 };
    expect(frameFor({ edge: 'top', gap: 10 }, primary, size)).toEqual({ left: 860, top: 10, right: 1060, bottom: 70 });
    const bottom = frameFor({ edge: 'bottom', gap: 10 }, primary, size);
    expect(bottom.bottom).toBe(1080 - 10 - TASKBAR);
    expect(frameFor({ edge: 'left', gap: 10, offset: 0.5 }, primary, size)).toEqual({ left: 10, top: 510, right: 210, bottom: 570 });
    expect(frameFor({ edge: 'right', gap: 10, offset: 0.5 }, primary, size).right).toBe(1910);
    expect(growDirection({ edge: 'bottom' })).toBe('up');
    expect(growDirection({ edge: 'left' })).toBe('right');
  });

  it('keeps the pill edge fixed while the island opens', () => {
    const small = frameFor({ edge: 'bottom', gap: 12 }, primary, { width: 200, height: 56 });
    const big = frameFor({ edge: 'bottom', gap: 12 }, primary, { width: 356, height: 400 });
    expect(big.bottom).toBe(small.bottom);
    expect((big.left + big.right) / 2).toBe((small.left + small.right) / 2);
    const right1 = frameFor({ edge: 'right', gap: 0 }, primary, { width: 60, height: 120 });
    const right2 = frameFor({ edge: 'right', gap: 0 }, primary, { width: 356, height: 300 });
    expect(right2.right).toBe(right1.right);
  });

  it('scales by the target monitor and never leaves it', () => {
    const frame = frameFor({ edge: 'top', gap: 8, offset: 0 }, second, { width: 200, height: 50 });
    expect(frame.right - frame.left).toBe(300);
    expect(frame.top).toBe(-200 + 12);
    expect(frame.left).toBe(1920);
    const huge = frameFor({ edge: 'free', anchorX: 1, anchorY: 1 }, primary, { width: 5000, height: 5000 });
    expect(huge).toEqual({ left: 0, top: 0, right: 1920, bottom: 1080 });
  });

  it('opens a free island upward near the bottom of the screen', () => {
    const p = { edge: 'free', anchorX: 0.5, anchorY: 0.9 };
    const compact = { width: 200, height: 56 };
    const pill = frameFor(p, primary, compact, compact);
    const open = frameFor(p, primary, { width: 356, height: 400 }, compact);
    expect(open.bottom).toBe(pill.bottom);
    const high = { edge: 'free', anchorX: 0.5, anchorY: 0.1 };
    expect(frameFor(high, primary, { width: 356, height: 400 }, compact).top).toBe(frameFor(high, primary, compact, compact).top);
  });

  it('leaves room for the shadow away from the edge', () => {
    const top = marginsFor('top');
    expect(top.bottom).toBeGreaterThan(top.top);
    const left = marginsFor('left');
    expect(left.right).toBeGreaterThan(left.left);
    expect(marginsFor('free', 'up').top).toBeGreaterThan(marginsFor('free', 'down').top);
  });

  it('knows when the mouse is near the bar', () => {
    const frame = { left: 100, top: 0, right: 160, bottom: 20 };
    expect(isNear(frame, { x: 130, y: 10 })).toBe(true);
    expect(isNear(frame, { x: 130, y: 40 })).toBe(false);
    expect(isNear(frame, { x: 130, y: 40 }, 24)).toBe(true);
    expect(isNear(null, { x: 1, y: 1 })).toBe(false);
  });

  it('turns a drag into anchor fractions on the monitor it landed on', () => {
    const next = placementAfterDrag({ edge: 'free' }, monitors, { x: 3000, y: 400 }, { width: 200, height: 56 });
    expect(next.monitorId).toBe('B');
    expect(next.anchorX).toBeCloseTo((3100 - 1920) / 2560);
    expect(next.anchorY).toBeCloseTo((428 + 200) / 1440);
    // and back: the same spot
    const frame = frameFor(next, second, { width: 200 / 1.5, height: 56 / 1.5 });
    expect(frame.left).toBe(3000);
    expect(frame.top).toBe(400);
  });
});

const NOW = new Date(2026, 10, 10, 9, 0, 0);
const snap = (extra = {}) =>
  validateSnapshot({
    version: 1,
    generatedAt: NOW.toISOString(),
    deadlines: [],
    openHomeworkCount: 4,
    startHere: null,
    nextExam: { title: 'LB Mathe', date: '2026-11-12' },
    today: [],
    checklist: {
      done: 1,
      total: 3,
      items: [
        { id: 'hw:a', text: 'Aufsatz', checked: false, kind: 'homework' },
        { id: 'c1', text: 'Vokabeln', checked: true, kind: 'custom' },
        { id: 'studied', text: 'studiert heute', checked: false, kind: 'studied' },
      ],
    },
    ...extra,
  });

describe('companion content', () => {
  it('puts a running timer first, always', () => {
    const timer = { mode: 'focus', remaining: 600, running: true };
    expect(pillContent({ snapshot: snap(), timer, now: NOW })).toMatchObject({ tone: 'live', side: '10:00' });
    expect(pillContent({ snapshot: snap(), timer, pin: 'exam', now: NOW }).tone).toBe('live');
  });

  it('then an exam within three days, then what is due, then what is left', () => {
    expect(pillContent({ snapshot: snap(), now: NOW })).toMatchObject({ tone: 'soon', text: 'LB Mathe', side: 'Prüfung in 2 Tagen' });
    const due = snap({ nextExam: null, today: [{ title: 'Aufsatz', date: '2026-11-10' }] });
    expect(pillContent({ snapshot: due, now: NOW })).toMatchObject({ text: 'Aufsatz', side: 'heute' });
    const left = snap({ nextExam: null });
    expect(pillContent({ snapshot: left, now: NOW })).toMatchObject({ text: '2 Punkte offen' });
    const calm = snap({ nextExam: null, checklist: { done: 2, total: 2 } });
    expect(pillContent({ snapshot: calm, now: NOW })).toMatchObject({ tone: 'idle', text: 'Study Hub' });
  });

  it('puts overdue work before an exam', () => {
    const late = snap({ today: [{ title: 'Alt', date: '2026-11-08' }] });
    expect(pillContent({ snapshot: late, now: NOW })).toMatchObject({ tone: 'warn', text: 'Alt' });
  });

  it('keeps a pinned status visible', () => {
    expect(pillContent({ snapshot: snap(), pin: 'tasks', now: NOW }).text).toBe('4 offen');
    expect(pillContent({ snapshot: snap(), pin: 'focus', now: NOW }).side).toBe('25:00');
    expect(pillContent({ snapshot: snap({ nextExam: null }), pin: 'exam', now: NOW }).text).toBe('Keine Prüfung geplant');
  });

  it('uses the Pomodoro length from Study Hub', () => {
    expect(durationsFor(snap({ focus: { workMinutes: 50, breakMinutes: 10 } }))).toEqual({ focus: 3000, break: 600 });
    expect(durationsFor(snap())).toEqual({ focus: 1500, break: 300 });
    expect(durationsFor(null)).toEqual({ focus: 1500, break: 300 });
  });

  it('asks for data when there is none', () => {
    expect(pillContent({ snapshot: null, now: NOW })).toMatchObject({ tone: 'muted', side: 'Strg+V' });
  });

  it('shows ticks made in the widget and lists only real changes', () => {
    const s = snap();
    const rows = checklistRows(s, { 'hw:a': true, c1: true });
    expect(rows.find((r) => r.id === 'hw:a')).toMatchObject({ checked: true, pending: true });
    expect(rows.find((r) => r.id === 'c1')).toMatchObject({ checked: true, pending: false });
    expect(pendingChanges(s, { 'hw:a': true, c1: true, gone: true })).toEqual([{ id: 'hw:a', checked: true }]);
    expect(checklistRows(snap({ checklist: { done: 0, total: 0 } }), {})).toBeNull();
  });

  it('reflects locally ticked checklist items in the pill immediately', () => {
    const due = snap({ nextExam: null, today: [{ id: 'a', title: 'Aufsatz', date: '2026-11-10' }] });
    expect(pillContent({ snapshot: due, now: NOW })).toMatchObject({ text: 'Aufsatz', side: 'heute' });
    expect(pillContent({ snapshot: due, now: NOW, pending: { 'hw:a': true } })).toMatchObject({ text: '1 Punkt offen', side: 'heute' });
    expect(pillContent({ snapshot: due, now: NOW, pending: { 'hw:a': true, studied: true } })).toMatchObject({ tone: 'idle', text: 'Study Hub' });
  });
});

describe('ticks travel back to Study Hub', () => {
  it('round-trips through the link', () => {
    const path = widgetActionsPath([{ id: 'hw:a,b~c', checked: true }, { id: 'c1', checked: false }]);
    expect(path.startsWith('/?widget-check=')).toBe(true);
    const value = new URLSearchParams(path.split('?')[1]).get('widget-check');
    expect(parseWidgetActions(value)).toEqual([{ id: 'hw:a,b~c', checked: true }, { id: 'c1', checked: false }]);
  });

  it('ignores junk and lets the last tick win', () => {
    expect(parseWidgetActions('x~2,~1,%E0%A4%A~1,a~1,a~0')).toEqual([{ id: 'a', checked: false }]);
    expect(parseWidgetActions(undefined)).toEqual([]);
  });

  it('toggles only items that are not yet as wanted', () => {
    const items = [{ id: 'hw:a', checked: false }, { id: 'c1', checked: true }];
    const plan = planWidgetActions(items, [{ id: 'hw:a', checked: true }, { id: 'c1', checked: true }, { id: 'gone', checked: true }]);
    expect(plan.toggle.map((i) => i.id)).toEqual(['hw:a']);
    expect(plan.missing).toBe(1);
  });
});
