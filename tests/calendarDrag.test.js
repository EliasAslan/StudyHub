import { describe, it, expect } from 'vitest';
import {
  computeResizeSlot,
  computeCreateSlot,
  computeMoveSlot,
  autoScrollDelta,
} from '../src/lib/components/calendar/calendarDrag.js';

describe('calendarDrag pure math', () => {
  it('resizes bottom edge in 15-minute steps with minimum 15m and range clamp', () => {
    expect(
      computeResizeSlot({ edge: 'bottom', origStart: 600, origEnd: 660, pointerMin: 698, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 600, minutes: 105 });
    expect(
      computeResizeSlot({ edge: 'bottom', origStart: 600, origEnd: 660, pointerMin: 500, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 600, minutes: 15 });
    expect(
      computeResizeSlot({ edge: 'bottom', origStart: 1140, origEnd: 1185, pointerMin: 1300, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 1140, minutes: 60 });
  });

  it('resizes top edge anchoring end time and adjusting start + minutes', () => {
    expect(
      computeResizeSlot({ edge: 'top', origStart: 600, origEnd: 690, pointerMin: 568, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 570, minutes: 120 });
    expect(
      computeResizeSlot({ edge: 'top', origStart: 600, origEnd: 690, pointerMin: 720, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 675, minutes: 15 });
    expect(
      computeResizeSlot({ edge: 'top', origStart: 510, origEnd: 600, pointerMin: 400, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 480, minutes: 120 });
  });

  it('creates slots both downward and upward', () => {
    expect(
      computeCreateSlot({ anchorMin: 600, pointerMin: 678, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 600, end: 690, minutes: 90 });
    expect(
      computeCreateSlot({ anchorMin: 600, pointerMin: 530, rangeStart: 480, rangeEnd: 1200 }),
    ).toEqual({ start: 525, end: 615, minutes: 90 });
  });

  it('moves slots respecting grab offset, scroll delta, and range limits', () => {
    expect(
      computeMoveSlot({ pointerY: 230, grabOffset: 20, colTop: 100, pad: 10, pxPerMin: 1, duration: 60, rangeStart: 480, rangeEnd: 1200 }),
    ).toBe(585);
    expect(
      computeMoveSlot({ pointerY: 50, grabOffset: 20, colTop: 100, pad: 10, pxPerMin: 1, duration: 60, rangeStart: 480, rangeEnd: 1200 }),
    ).toBe(480);
  });

  it('computes proportional auto-scroll velocity at viewport edges', () => {
    expect(autoScrollDelta(200, 100, 500, 40, 12)).toBe(0);
    expect(autoScrollDelta(100, 100, 500, 40, 12)).toBe(-12);
    expect(autoScrollDelta(500, 100, 500, 40, 12)).toBe(12);
    expect(autoScrollDelta(120, 100, 500, 40, 12)).toBe(-6);
  });
});
