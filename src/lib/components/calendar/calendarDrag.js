/**
 * Pure math and geometry snapshot helpers for calendar direct manipulation:
 * - 15-minute snapping
 * - Top & bottom edge resizing
 * - Upward & downward drag-to-create
 * - Edge auto-scroll velocity calculation
 * - One-shot column rect snapshotting (zero layout thrashing in pointermove)
 */

export const DEFAULT_SNAP = 15;

export function snapMinute(value, snap = DEFAULT_SNAP) {
  return Math.round(value / snap) * snap;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Resize an existing timed block from either its 'top' or 'bottom' edge.
 * Top edge anchors `origEnd` and shifts `start`; bottom edge anchors `origStart`.
 */
export function computeResizeSlot({
  edge = 'bottom',
  origStart,
  origEnd,
  pointerMin,
  rangeStart,
  rangeEnd,
  snap = DEFAULT_SNAP,
}) {
  if (edge === 'top') {
    const snapped = snapMinute(pointerMin, snap);
    const start = clamp(snapped, rangeStart, origEnd - snap);
    return { start, minutes: Math.max(snap, origEnd - start) };
  }
  const snapped = snapMinute(pointerMin, snap);
  const end = clamp(snapped, origStart + snap, rangeEnd);
  return { start: origStart, minutes: Math.max(snap, end - origStart) };
}

/**
 * Drag-to-create on an empty column. Supports dragging downward or upward
 * from `anchorMin`, snapped to `snap`-minute boundaries.
 */
export function computeCreateSlot({
  anchorMin,
  pointerMin,
  rangeStart,
  rangeEnd,
  snap = DEFAULT_SNAP,
}) {
  if (pointerMin < anchorMin) {
    const start = clamp(Math.floor(pointerMin / snap) * snap, rangeStart, anchorMin);
    const end = clamp(anchorMin + snap, start + snap, rangeEnd);
    return { start, end, minutes: Math.max(snap, end - start) };
  }
  const start = clamp(anchorMin, rangeStart, rangeEnd - snap);
  const end = clamp(Math.ceil(pointerMin / snap) * snap, start + snap, rangeEnd);
  return { start, end, minutes: Math.max(snap, end - start) };
}

/**
 * Compute snapped start minute when moving a timed block vertically.
 * Respects `grabOffset` so the block never jumps to center under the cursor.
 */
export function computeMoveSlot({
  pointerY,
  grabOffset,
  colTop,
  scrollDelta = 0,
  pad,
  pxPerMin,
  duration,
  rangeStart,
  rangeEnd,
  snap = DEFAULT_SNAP,
}) {
  const raw = rangeStart + (pointerY - grabOffset - colTop + scrollDelta - pad) / pxPerMin;
  const maxStart = Math.max(rangeStart, rangeEnd - duration);
  return clamp(snapMinute(raw, snap), rangeStart, maxStart);
}

/**
 * Proportional edge auto-scroll speed (px/frame) when pointer nears top/bottom
 * edge of the scrollable calendar grid viewport.
 */
export function autoScrollDelta(clientY, viewportTop, viewportBottom, edgeZone = 44, maxStep = 14) {
  if (clientY < viewportTop + edgeZone) {
    const ratio = clamp((viewportTop + edgeZone - clientY) / edgeZone, 0, 1);
    return -Math.round(ratio * maxStep);
  }
  if (clientY > viewportBottom - edgeZone) {
    const ratio = clamp((clientY - (viewportBottom - edgeZone)) / edgeZone, 0, 1);
    return Math.round(ratio * maxStep);
  }
  return 0;
}

/**
 * Snapshot visible column rects ONCE on pointerdown so pointermove never calls
 * querySelectorAll() or getBoundingClientRect(). Both calendars use it: the
 * classic planner marks its days with data-day, the workspace timeline with
 * data-day-key (and leaves out the hidden columns beside its visible week).
 */
export function snapshotColumns(bodyEl, { selector = '[data-day]', key = 'day' } = {}) {
  if (!bodyEl) return [];
  const cols = bodyEl.querySelectorAll(selector);
  const out = [];
  for (const col of cols) {
    const r = col.getBoundingClientRect();
    out.push({ key: col.dataset[key], left: r.left, right: r.right, top: r.top });
  }
  return out;
}

/** Find the column key matching clientX from a pre-captured snapshot. */
export function findColumnInSnapshot(columns, clientX) {
  for (const col of columns) {
    if (clientX >= col.left && clientX <= col.right) return col;
  }
  if (!columns.length) return null;
  if (clientX < columns[0].left) return columns[0];
  return columns[columns.length - 1];
}
