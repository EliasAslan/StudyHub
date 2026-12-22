import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  easeOutCubic,
  isDiscreteMouseWheel,
  normalizeWheelDelta,
  createTapeScroller,
} from '../src/lib/components/calendar/wheelPhysics.js';

describe('wheelPhysics input classification', () => {
  it('detects discrete mouse wheels across Windows DPI scalings and Firefox deltaMode=1', () => {
    // 100% DPI Chrome/Edge
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: 100, deltaMode: 0 }, 100)).toBe(true);
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: -120, deltaMode: 0 }, -120)).toBe(true);
    // 125% / 150% / 175% / 200% DPI Windows scaling
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: 80, deltaMode: 0 }, 80)).toBe(true);
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: 66.6667, deltaMode: 0 }, 66.6667)).toBe(true);
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: -57.14, deltaMode: 0 }, -57.14)).toBe(true);
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: 50, deltaMode: 0 }, 50)).toBe(true);
    // Horizontal tilt wheel / Shift+wheel
    expect(isDiscreteMouseWheel({ deltaX: 100, deltaY: 0, deltaMode: 0 }, 100)).toBe(true);
    // Firefox line-mode mouse wheel
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 3)).toBe(true);
  });

  it('keeps continuous trackpad gestures as non-discrete 1:1 input', () => {
    expect(isDiscreteMouseWheel({ deltaX: 0, deltaY: 12, deltaMode: 0 }, 12)).toBe(false);
    expect(isDiscreteMouseWheel({ deltaX: 18, deltaY: 2, deltaMode: 0 }, 18)).toBe(false);
    // Fast diagonal trackpad flick has both axes non-zero
    expect(isDiscreteMouseWheel({ deltaX: 55, deltaY: 4, deltaMode: 0 }, 55)).toBe(false);
  });

  it('normalizes deltaMode=1 and deltaMode=2 cleanly', () => {
    expect(normalizeWheelDelta({ deltaMode: 0 }, 24)).toBe(24);
    expect(normalizeWheelDelta({ deltaMode: 1 }, 3)).toBe(96);
    expect(normalizeWheelDelta({ deltaMode: 2 }, 1)).toBe(320);
  });

  it('easeOutCubic starts at 0, ends at 1, and decelerates monotonically', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.8);
  });
});

describe('createTapeScroller zero-flicker recycling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    let rafTime = 0;
    vi.stubGlobal('requestAnimationFrame', (cb) =>
      setTimeout(() => {
        rafTime += 16;
        cb(rafTime);
      }, 16),
    );
    vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
    vi.stubGlobal('performance', { now: () => rafTime });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('glides exactly 1 grid unit per discrete mouse notch and stacks rapid spins', async () => {
    let totalShifted = 0;
    const transforms = [];
    const scroller = createTapeScroller({
      getStepSize: () => 100,
      onShift: async (steps) => {
        totalShifted += steps;
      },
      applyTransform: (px) => transforms.push(Math.round(px * 10) / 10),
    });

    // Spin 3 notches forward rapidly
    scroller.scrollDiscrete(1);
    scroller.scrollDiscrete(1);
    scroller.scrollDiscrete(1);

    await vi.advanceTimersByTimeAsync(400);
    expect(totalShifted).toBe(3);
    expect(transforms[transforms.length - 1]).toBe(0);
    scroller.destroy();
  });

  it('tracks continuous trackpad 1:1 and snaps smoothly to nearest grid line on settle', async () => {
    let totalShifted = 0;
    let lastPx = 0;
    const scroller = createTapeScroller({
      getStepSize: () => 100,
      onShift: async (steps) => {
        totalShifted += steps;
      },
      applyTransform: (px) => {
        lastPx = px;
      },
    });

    // Drag 65px forward (past 50% of 100px step)
    scroller.scrollContinuous(30, { autoSettle: true, settleDelayMs: 100 });
    scroller.scrollContinuous(35, { autoSettle: true, settleDelayMs: 100 });
    expect(lastPx).toBe(-65);
    expect(totalShifted).toBe(0);

    // Wait for settle delay + glide animation -> should snap cleanly to +1 step
    await vi.advanceTimersByTimeAsync(400);
    expect(totalShifted).toBe(1);
    expect(Math.abs(lastPx)).toBeLessThan(0.5);
    scroller.destroy();
  });
});
