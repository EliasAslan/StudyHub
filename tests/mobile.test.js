import { describe, it, expect } from 'vitest';
import { resolveMobileMode, normalizeMobilePref, MOBILE_PREF_DEFAULTS, choiceFor } from '../src/lib/stores/viewPrefs.js';
import { swipeOutcome } from '../src/lib/actions/swipe.js';
import { tabSwipeDirection } from '../src/lib/actions/tabSwipe.js';

describe('resolveMobileMode', () => {
  it('turns on for phones in auto mode only', () => {
    expect(resolveMobileMode('auto', { width: 390, coarse: true })).toBe(true);
    // A narrow desktop window keeps the desktop layout.
    expect(resolveMobileMode('auto', { width: 600, coarse: false })).toBe(false);
    // A touch tablet is wide enough for the normal layout.
    expect(resolveMobileMode('auto', { width: 1024, coarse: true })).toBe(false);
  });

  it('follows an explicit choice', () => {
    expect(resolveMobileMode('on', { width: 1600, coarse: false })).toBe(true);
    expect(resolveMobileMode('off', { width: 390, coarse: true })).toBe(false);
    expect(resolveMobileMode(undefined, { width: 390, coarse: true })).toBe(true);
  });
});

describe('normalizeMobilePref', () => {
  it('fills defaults for partial or legacy stored values', () => {
    expect(normalizeMobilePref(null)).toEqual(MOBILE_PREF_DEFAULTS);
    expect(normalizeMobilePref({ mode: 'on' })).toEqual({ ...MOBILE_PREF_DEFAULTS, mode: 'on' });
    expect(normalizeMobilePref({ mode: 'auto', dock: 'docked', density: 'compact', calendarStart: 'week', calmToday: true })).toEqual({
      mode: 'auto',
      dock: 'docked',
      density: 'compact',
      calendarStart: 'week',
      calmToday: true,
    });
  });

  it('rejects unknown option values safely', () => {
    expect(normalizeMobilePref({ mode: 'invalid', dock: 'weird', density: 'huge', calendarStart: 'year' })).toEqual(MOBILE_PREF_DEFAULTS);
  });
});

describe('swipeOutcome', () => {
  const both = { right: { run() {} }, left: { run() {} } };
  it('needs about a third of the row (at least 72 px)', () => {
    expect(swipeOutcome(100, 360, both)).toBeNull();
    expect(swipeOutcome(120, 360, both)).toBe('right');
    expect(swipeOutcome(-120, 360, both)).toBe('left');
    expect(swipeOutcome(80, 200, both)).toBe('right');
  });
  it('ignores a side without an action', () => {
    expect(swipeOutcome(-200, 360, { right: both.right })).toBeNull();
  });
});

describe('choiceFor', () => {
  it('keeps today\'s choice and drops yesterday\'s', () => {
    const stored = { date: '2026-12-02', dismissed: ['homework:a'], pinned: 'exam:b' };
    expect(choiceFor(stored, '2026-12-02')).toEqual(stored);
    expect(choiceFor(stored, '2026-12-03')).toEqual({ date: '2026-12-03', dismissed: [], pinned: null });
    expect(choiceFor(null, '2026-12-03').dismissed).toEqual([]);
  });
});

describe('tabSwipeDirection', () => {
  it('commits clear horizontal drags and quick flicks', () => {
    expect(tabSwipeDirection(-70, 8, 300)).toBe(1);
    expect(tabSwipeDirection(70, -10, 300)).toBe(-1);
    expect(tabSwipeDirection(-40, 5, 160)).toBe(1);
  });

  it('ignores vertical scrolling and short jitter', () => {
    expect(tabSwipeDirection(-25, 4, 300)).toBe(0);
    expect(tabSwipeDirection(-60, 55, 250)).toBe(0);
    expect(tabSwipeDirection(10, 90, 200)).toBe(0);
  });
});
