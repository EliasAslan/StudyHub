import { describe, it, expect } from 'vitest';
import {
  DEFAULT_HOUR_HEIGHT,
  MIN_HOUR_HEIGHT,
  MAX_HOUR_HEIGHT,
  nextHourHeight,
  wheelZoomFactor,
  stepScale,
  shiftAnchorByScale,
  classifyWheelGesture,
  rubberband,
  computeInteractiveZoomScale,
  shouldCommitZoom,
  computeInteractiveSwipeOffset,
  shouldCommitSwipe,
  weekRowIndexInMonth,
  computeClipInset,
  formatClipInset,
  estimateWeekRowInset,
  estimateDayColumnInset,
  yearModel,
} from '../src/lib/components/calendar/spatialCalendar.js';
import { resolveCalendarExperience } from '../src/lib/stores/viewPrefs.js';
import { normalizeCalendarWorkspace } from '../src/lib/stores/workspace.js';

describe('spatialCalendar scale & period navigation', () => {
  it('uses a readable hour height between 56 and 64px', () => {
    expect(DEFAULT_HOUR_HEIGHT).toBeGreaterThanOrEqual(56);
    expect(DEFAULT_HOUR_HEIGHT).toBeLessThanOrEqual(64);
  });

  it('steps through year -> month -> week -> day and respects boundaries', () => {
    expect(stepScale('year', 1)).toBe('month');
    expect(stepScale('month', 1)).toBe('week');
    expect(stepScale('week', 1)).toBe('day');
    expect(stepScale('day', 1)).toBeNull();

    expect(stepScale('day', -1)).toBe('week');
    expect(stepScale('week', -1)).toBe('month');
    // The year is a separate overview: no gesture falls into it.
    expect(stepScale('month', -1)).toBeNull();
    expect(stepScale('year', -1)).toBeNull();
  });

  it('shifts anchor dates accurately per scale with month-end clamping', () => {
    expect(shiftAnchorByScale('2026-12-18', 'day', 1)).toBe('2026-12-19');
    expect(shiftAnchorByScale('2026-12-18', 'week', 1)).toBe('2026-12-25');
    expect(shiftAnchorByScale('2026-01-31', 'month', 1)).toBe('2026-02-28');
    expect(shiftAnchorByScale('2026-12-18', 'year', 1)).toBe('2027-12-18');
  });
});

describe('spatialCalendar wheel & scrolling model', () => {
  it('never hijacks normal vertical scrolling', () => {
    expect(classifyWheelGesture({ deltaX: 0, deltaY: 120 })).toEqual({ kind: 'scroll' });
    expect(classifyWheelGesture({ deltaX: 5, deltaY: -80 })).toEqual({ kind: 'scroll' });
  });

  it('routes Ctrl/Cmd + wheel (and trackpad pinch) to zoom', () => {
    expect(classifyWheelGesture({ deltaY: -60, ctrlKey: true })).toEqual({
      kind: 'zoom',
      delta: -60,
      direction: 1,
    });
    expect(classifyWheelGesture({ deltaY: 60, metaKey: true })).toEqual({
      kind: 'zoom',
      delta: 60,
      direction: -1,
    });
  });

  it('routes Shift + wheel and horizontal trackpad swipe to period navigation', () => {
    expect(classifyWheelGesture({ deltaY: 80, shiftKey: true })).toEqual({
      kind: 'navigate',
      direction: 1,
    });
    expect(classifyWheelGesture({ deltaY: -80, shiftKey: true })).toEqual({
      kind: 'navigate',
      direction: -1,
    });
    expect(classifyWheelGesture({ deltaX: 35, deltaY: 4 })).toEqual({
      kind: 'navigate',
      direction: 1,
    });
    expect(classifyWheelGesture({ deltaX: -35, deltaY: 4 })).toEqual({
      kind: 'navigate',
      direction: -1,
    });
  });

  it('provides continuous rubber-banded zoom and horizontal swipe math', () => {
    expect(rubberband(0, 200)).toBe(0);
    expect(rubberband(100, 200)).toBeGreaterThan(0);
    expect(rubberband(100, 200)).toBeLessThan(100);

    // Zooming in grows scale smoothly; blocked boundary resists strongly
    const freeIn = computeInteractiveZoomScale(120, { canZoomIn: true, canZoomOut: true });
    const blockedIn = computeInteractiveZoomScale(120, { canZoomIn: false, canZoomOut: true });
    expect(freeIn).toBeGreaterThan(1.08);
    expect(blockedIn).toBeGreaterThan(1);
    expect(blockedIn).toBeLessThan(freeIn);

    // Commit thresholds: forgiving during gentle pinch, commits when intentional
    expect(shouldCommitZoom(40, { settling: false })).toBe(0);
    expect(shouldCommitZoom(90, { settling: false })).toBe(0);
    expect(shouldCommitZoom(90, { settling: true })).toBe(1);
    expect(shouldCommitZoom(160, { settling: false })).toBe(1);
    expect(shouldCommitZoom(-160, { settling: false })).toBe(-1);

    // Horizontal touchpad swipe tracks opposite to deltaX and commits cleanly
    expect(computeInteractiveSwipeOffset(60)).toBeLessThan(0);
    expect(computeInteractiveSwipeOffset(-60)).toBeGreaterThan(0);
    expect(shouldCommitSwipe(30, { settling: true })).toBe(0);
    expect(shouldCommitSwipe(55, { settling: true })).toBe(1);
    expect(shouldCommitSwipe(-110, { settling: false })).toBe(-1);
  });
});

describe('spatialCalendar shared-geometry clip math', () => {
  it('computes non-scaling clip insets from stage and target rects', () => {
    const stage = { top: 100, left: 264, right: 1264, bottom: 900, width: 1000, height: 800 };
    const weekRow = { top: 300, left: 264, right: 1264, bottom: 420 };
    const inset = computeClipInset(stage, weekRow);
    expect(inset).toEqual({ top: 200, right: 0, bottom: 480, left: 0 });
    expect(formatClipInset(inset)).toBe('inset(200px 0px 480px 0px)');
    expect(formatClipInset(inset, 8)).toBe('inset(200px 0px 480px 0px round 8px)');
  });

  it('locates week row index and estimates fallback insets cleanly', () => {
    const idx = weekRowIndexInMonth(2026, 11, '2026-12-18');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(6);

    const wkInset = estimateWeekRowInset(632, 2, 6, 32);
    expect(wkInset.top).toBe(232);
    expect(wkInset.bottom).toBe(300);

    const dayInset = estimateDayColumnInset(756, 3, 7, 56);
    expect(dayInset.left).toBe(356);
    expect(dayInset.right).toBe(300);
  });
});

describe('spatialCalendar yearModel & category filters', () => {
  const sampleState = {
    exams: [{ id: 'e1', date: '2026-12-18', title: 'Mathe Prüfung' }],
    homework: [
      { id: 'h1', dueDate: '2026-12-18', title: 'Übungen', done: false },
      { id: 'h2', dueDate: '2026-12-18', title: 'Schon fertig', done: true },
    ],
    sessions: [{ id: 's1', date: '2026-12-18', title: 'Lernzeit', status: 'planned' }],
    externalBusy: {},
    externalAllDay: {},
  };

  it('builds 12 months with accurate activity counts', () => {
    const months = yearModel(2026, sampleState, {}, new Date(2026, 11, 18));
    expect(months).toHaveLength(12);
    const dec = months[11];
    expect(dec.isCurrentMonth).toBe(true);
    expect(dec.examCount).toBe(1);
    expect(dec.homeworkCount).toBe(1);
    expect(dec.sessionCount).toBe(1);
    const day18 = dec.weeks.flat().find((d) => d.key === '2026-12-18');
    expect(day18.total).toBe(3);
    expect(day18.hasExam).toBe(true);
    expect(day18.intensity).toBe(2);
  });

  it('respects category visibility filters', () => {
    const months = yearModel(2026, sampleState, { exams: false, sessions: false, homework: true }, new Date(2026, 11, 18));
    const dec = months[11];
    expect(dec.examCount).toBe(0);
    expect(dec.sessionCount).toBe(0);
    expect(dec.homeworkCount).toBe(1);
  });
});

describe('calendar experience migration & workspace state', () => {
  it('defaults safely to workspace for existing users and invalid values', () => {
    expect(resolveCalendarExperience(undefined)).toBe('workspace');
    expect(resolveCalendarExperience(null)).toBe('workspace');
    expect(resolveCalendarExperience({})).toBe('workspace');
    expect(resolveCalendarExperience({ mode: 'unknown' })).toBe('workspace');
    expect(resolveCalendarExperience({ mode: 'workspace' })).toBe('workspace');
    expect(resolveCalendarExperience({ mode: 'classic' })).toBe('classic');
  });

  it('normalizes calendar workspace snapshots safely', () => {
    const norm = normalizeCalendarWorkspace({ scale: 'invalid', anchorDate: 'bad' }, '2026-12-18');
    expect(norm.scale).toBe('week');
    expect(norm.anchorDate).toBe('2026-12-18');
    expect(norm.selectedDate).toBe('2026-12-18');
    expect(norm.categories.lessons).toBe(true);
    expect(norm.categories.exams).toBe(true);
  });
});

describe('hour zoom', () => {
  it('stops at both limits and reports it by returning the same height', () => {
    let h = DEFAULT_HOUR_HEIGHT;
    for (let i = 0; i < 20; i++) h = nextHourHeight(h, wheelZoomFactor(-120, true));
    expect(h).toBe(MAX_HOUR_HEIGHT);
    expect(nextHourHeight(h, wheelZoomFactor(-120, true))).toBe(h);
    for (let i = 0; i < 20; i++) h = nextHourHeight(h, wheelZoomFactor(120, true));
    expect(h).toBe(MIN_HOUR_HEIGHT);
  });

  it('gives a pinch small steps and never more than one large one', () => {
    expect(wheelZoomFactor(-2)).toBeGreaterThan(1);
    expect(wheelZoomFactor(-2)).toBeLessThan(1.03);
    expect(wheelZoomFactor(-4000)).toBe(wheelZoomFactor(-40));
  });

  it('repairs a stored height that makes no sense', () => {
    expect(normalizeCalendarWorkspace({ hourHeight: 'x' }).hourHeight).toBe(DEFAULT_HOUR_HEIGHT);
    expect(normalizeCalendarWorkspace({ hourHeight: 9999 }).hourHeight).toBe(MAX_HOUR_HEIGHT);
    expect(normalizeCalendarWorkspace({}).hourHeight).toBe(DEFAULT_HOUR_HEIGHT);
  });
});
