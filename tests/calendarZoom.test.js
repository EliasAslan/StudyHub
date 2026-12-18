import { describe, it, expect } from 'vitest';
import {
  computeZoomAnchor,
  computeNextZoom,
  computeAnchoredScrollTop,
  detectHorizontalSwipe,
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
