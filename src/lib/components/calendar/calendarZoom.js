/**
 * Pure math for focal-point anchored continuous vertical zoom and
 * inertia-safe horizontal trackpad navigation.
 */

export const ZOOM_MIN = 0.75;
export const ZOOM_MAX = 3;

export function clampZoom(value, min = ZOOM_MIN, max = ZOOM_MAX) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(min, Math.min(max, n));
}

/** Minute located directly under `cursorY` inside the grid scroll viewport. */
export function computeZoomAnchor({ scrollTop, cursorY, pad, oldPxPerMin, rangeStart }) {
  if (!oldPxPerMin || oldPxPerMin <= 0) return rangeStart;
  return rangeStart + (scrollTop + cursorY - pad) / oldPxPerMin;
}

/** Exponential zoom delta so mouse ticks and trackpad pinch feel symmetric. */
export function computeNextZoom(currentZoom, deltaY, { min = ZOOM_MIN, max = ZOOM_MAX, sensitivity = 0.0025 } = {}) {
  const factor = Math.exp(-deltaY * sensitivity);
  return Math.round(clampZoom(currentZoom * factor, min, max) * 1000) / 1000;
}

/** Scroll offset that pins `anchorMin` at the exact same `cursorY` after zoom. */
export function computeAnchoredScrollTop({ anchorMin, rangeStart, newPxPerMin, pad, cursorY }) {
  return Math.max(0, (anchorMin - rangeStart) * newPxPerMin + pad - cursorY);
}

/**
 * Detect intentional horizontal trackpad swipe to shift periods (-1 / +1).
 * Returns 0 when gesture is mostly vertical or below threshold.
 */
export function detectHorizontalSwipe(deltaX, deltaY, threshold = 18) {
  if (Math.abs(deltaX) < threshold) return 0;
  if (Math.abs(deltaX) <= Math.abs(deltaY) * 1.35) return 0;
  return deltaX > 0 ? 1 : -1;
}
