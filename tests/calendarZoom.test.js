import { describe, it, expect } from 'vitest';
import {
  computeZoomAnchor,
  computeNextZoom,
  computeAnchoredScrollTop,
  detectHorizontalSwipe,
  createSwipeTracker,
  ZOOM_MIN,
  ZOOM_MAX,
} from '../src/lib/components/calendar/calendarZoom.js';

describe('calendarZoom pure math', () => {
  it('preserves the focal minute under the cursor across zoom changes', () => {
    const rangeStart = 480;
    const pad = 10;
    const oldPx = 0.8;
    const newPx = 1.6;
    const scrollTop = 120;
    const cursorY = 200;

    const anchorMin = computeZoomAnchor({ scrollTop, cursorY, pad, oldPxPerMin: oldPx, rangeStart });
    const nextScrollTop = computeAnchoredScrollTop({ anchorMin, rangeStart, newPxPerMin: newPx, pad, cursorY });
    const afterMin = computeZoomAnchor({ scrollTop: nextScrollTop, cursorY, pad, oldPxPerMin: newPx, rangeStart });

    expect(Math.abs(afterMin - anchorMin)).toBeLessThan(0.01);
  });

  it('zooms smoothly and clamps within [ZOOM_MIN, ZOOM_MAX]', () => {
    expect(computeNextZoom(1, -100)).toBeGreaterThan(1);
    expect(computeNextZoom(1, 100)).toBeLessThan(1);
    expect(computeNextZoom(2.9, -2000)).toBe(ZOOM_MAX);
    expect(computeNextZoom(0.8, 2000)).toBe(ZOOM_MIN);
  });

  it('detects intentional horizontal swipes and ignores vertical scroll', () => {
    expect(detectHorizontalSwipe(40, 5)).toBe(1);
    expect(detectHorizontalSwipe(-32, 4)).toBe(-1);
    expect(detectHorizontalSwipe(10, 2)).toBe(0);
    expect(detectHorizontalSwipe(25, 30)).toBe(0);
  });
});

describe('createSwipeTracker', () => {
  const run = (track, deltas, from = 0, gap = 16) => deltas.map((d, i) => track(d, 0, from + i * gap)).filter(Boolean);

  it('turns one page per swipe, however long the inertia lasts', () => {
    const inertia = Array.from({ length: 90 }, (_, i) => 120 * 0.96 ** i);
    expect(run(createSwipeTracker(), inertia)).toEqual([1]);
  });

  it('reads the next swipe after a pause or a new push', () => {
    const track = createSwipeTracker();
    expect(run(track, [30, 40, 20])).toEqual([1]);
    expect(run(track, [-30, -40, -20], 1000)).toEqual([-1]);
    // Fading out, then pushed again without a pause.
    const next = createSwipeTracker();
    expect(run(next, [...Array.from({ length: 30 }, (_, i) => 100 * 0.88 ** i), 40, 60, 40])).toEqual([1, 1]);
  });

  it('leaves vertical scrolling and tiny drifts alone', () => {
    const track = createSwipeTracker();
    expect(track(60, 80, 0)).toBe(0);
    expect(run(createSwipeTracker(), [5, 6, 5, 4])).toEqual([]);
  });
});
