/**
 * Crisp, zero-flicker wheel classification & infinite-tape scroll physics
 * shared by Week (horizontal day tape) and Month (vertical week-row tape).
 *
 * Key design choices:
 * - Distinguishes discrete mouse wheels (across Windows 100%-200% DPI scaling,
 *   deltaMode === 1, or single-tick notches >= 48px) from continuous trackpads.
 * - Discrete mouse wheels advance by an exact grid unit (1 day / 1 week row)
 *   per notch with a smooth, interruptible time-based easeOutCubic glide
 *   (stacking seamlessly when you spin the wheel quickly).
 * - Continuous trackpads track 1:1 with zero artificial lag, then ease gently
 *   to the nearest grid line on lift.
 * - Recycling waits for Svelte's `tick()` BEFORE resetting the transform so the
 *   DOM swap and transform reset land in the exact same paint frame (zero flicker).
 */

export function easeOutCubic(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Detect whether a wheel event came from a discrete notched mouse wheel
 * rather than a continuous trackpad.
 *
 * Handles:
 * - Firefox / line-mode mice (`deltaMode === 1`)
 * - Page-mode mice (`deltaMode === 2`)
 * - Windows Chrome/Edge pixel-mode mice at any DPI scaling (100% -> 100/120,
 *   125% -> 80/96, 150% -> 66.67/80, 175% -> 57.14, 200% -> 50/60)
 *   where the other axis is 0 (mouse wheels are strictly 1-axis) and |delta| >= 48.
 */
export function isDiscreteMouseWheel(event, primaryDelta) {
  if (!event) return false;
  if (event.deltaMode === 1 || event.deltaMode === 2) return true;
  const absPrimary = Math.abs(primaryDelta);
  if (absPrimary < 48) return false;
  const dx = Math.abs(event.deltaX || 0);
  const dy = Math.abs(event.deltaY || 0);
  // Real mouse wheels (including Shift+wheel or horizontal tilt wheel) produce
  // motion strictly along one axis (the perpendicular axis is 0).
  const singleAxis = dx === 0 || dy === 0;
  return singleAxis;
}

/**
 * Normalize raw wheel delta into logical pixels.
 */
export function normalizeWheelDelta(event, rawDelta) {
  if (!rawDelta) return 0;
  if (event?.deltaMode === 1) return rawDelta * 32;
  if (event?.deltaMode === 2) return rawDelta * 320;
  return rawDelta;
}

/**
 * Create an interruptible, zero-flicker infinite-tape scroller.
 *
 * @param {object} opts
 * @param {() => number} opts.getStepSize  Cached pixel size of 1 grid unit (colW or rowH)
 * @param {(steps: number) => Promise<void> | void} opts.onShift
 *        Called when the tape crosses one or more full grid units (+1 = forward, -1 = backward).
 *        Should update state and await Svelte `tick()` before resolving.
 * @param {(px: number) => void} opts.applyTransform  Applies `translate3d` to DOM
 * @param {(ms?: number) => void} [opts.onTickHaptic] Optional subtle haptic on grid crossing
 */
export function createTapeScroller({ getStepSize, onShift, applyTransform, onTickHaptic = null }) {
  let current = 0; // current visual offset in px (-stepSize .. +stepSize)
  let anim = null; // { from, to, startTime, duration }
  let rafId = 0;
  let settleTimer = 0;
  let recycling = false;
  let destroyed = false;

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function stopRaf() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function startGlideTo(target, duration = 210) {
    anim = {
      from: current,
      to: target,
      startTime: now(),
      duration: Math.max(90, duration),
    };
    if (!rafId) rafId = requestAnimationFrame(stepFrame);
  }

  async function recycleIfNeeded() {
    if (recycling || destroyed) return;
    const step = getStepSize();
    if (!step || step <= 0) return;

    // Count full grid units crossed (positive steps = scrolled forward -> negative offset)
    let steps = 0;
    if (current <= -step + 0.5) {
      steps = Math.floor((-current + 0.5) / step);
    } else if (current >= step - 0.5) {
      steps = -Math.floor((current + 0.5) / step);
    }
    if (steps === 0) {
      applyTransform(current);
      return;
    }

    recycling = true;
    try {
      const shiftPx = steps * step;
      // Wait for Svelte to render the shifted dates BEFORE resetting transform -> ZERO 1-frame flicker!
      await onShift(steps);
      if (destroyed) return;
      current += shiftPx;
      if (anim) {
        anim.from += shiftPx;
        anim.to += shiftPx;
      }
      onTickHaptic?.(5);
      applyTransform(current);
    } finally {
      recycling = false;
    }

    // If another full step accumulated while awaiting tick(), process it immediately
    const postStep = getStepSize();
    if (!destroyed && postStep > 0 && (current <= -postStep + 0.5 || current >= postStep - 0.5)) {
      recycleIfNeeded();
    }
  }

  function stepFrame(ts) {
    rafId = 0;
    if (destroyed || !anim) return;
    const t = Math.min(1, (ts - anim.startTime) / anim.duration);
    const eased = easeOutCubic(t);
    current = anim.from + (anim.to - anim.from) * eased;

    if (t >= 1) {
      current = anim.to;
      anim = null;
      recycleIfNeeded();
      return;
    }

    recycleIfNeeded();
    rafId = requestAnimationFrame(stepFrame);
  }

  return {
    /**
     * Advance by `notchCount` discrete grid units (e.g. +1 = next day/week, -1 = prev).
     * Stacks smoothly if user spins the mouse wheel multiple notches in a row!
     */
    scrollDiscrete(notchCount) {
      if (!notchCount || destroyed) return;
      clearTimeout(settleTimer);
      const step = getStepSize();
      if (!step || step <= 0) return;
      // Base target on current active glide target (if gliding) or nearest grid line
      const baseTarget = anim ? anim.to : Math.round(current / step) * step;
      const nextTarget = baseTarget - notchCount * step;
      // Slightly faster glide when spinning multiple notches quickly so it feels snappy
      const remainingSteps = Math.abs(nextTarget - current) / step;
      const duration = remainingSteps > 1.8 ? 165 : 210;
      startGlideTo(nextTarget, duration);
    },

    /**
     * Track continuous 1:1 finger movement (trackpad or touch drag).
     * `deltaPx` > 0 means scrolling forward (content moves in negative direction).
     */
    scrollContinuous(deltaPx, { autoSettle = true, settleDelayMs = 110 } = {}) {
      if (!deltaPx || destroyed) return;
      // Immediately interrupt any active snap/glide
      anim = null;
      stopRaf();
      clearTimeout(settleTimer);

      current -= deltaPx;
      recycleIfNeeded();

      if (autoSettle) {
        settleTimer = setTimeout(() => this.settle(), settleDelayMs);
      }
    },

    /** Gently glide from current offset to the nearest grid line (0 or ±step). */
    settle() {
      clearTimeout(settleTimer);
      if (destroyed) return;
      const step = getStepSize();
      if (!step || step <= 0) return;
      const nearest = Math.round(current / step) * step;
      if (Math.abs(nearest - current) < 0.5) {
        current = nearest;
        recycleIfNeeded();
        return;
      }
      if (nearest !== 0) onTickHaptic?.(6);
      startGlideTo(nearest, 200);
    },

    /** Hard reset (e.g. when switching views or jumping to Today). */
    reset() {
      clearTimeout(settleTimer);
      anim = null;
      stopRaf();
      current = 0;
      applyTransform(0);
    },

    destroy() {
      destroyed = true;
      clearTimeout(settleTimer);
      anim = null;
      stopRaf();
    },
  };
}
