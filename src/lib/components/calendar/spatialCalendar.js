/**
 * Pure, DOM-free math for the Spatial Calendar:
 * - Four interconnected scales: year -> month -> week -> day
 * - 12-month year activity model respecting category visibility filters
 * - Explicit wheel/gesture classification (never hijacks normal vertical scroll)
 * - Shared-geometry clip/slide transition math (zero text/border scaling)
 */

import { sessionCategory } from '../../data/appointments.js';
import { monthGrid, todayKey, parseDateKey, addDays, dateKey } from '../../data/dates.js';

export const SPATIAL_SCALES = ['year', 'month', 'week', 'day'];

/** Readable default hour height in Week and Day views (within 56-64px spec). */
export const DEFAULT_HOUR_HEIGHT = 60;
/** At the lower end the whole day nearly fits, at the upper end 15 minutes hold a title. */
export const MIN_HOUR_HEIGHT = 40;
export const MAX_HOUR_HEIGHT = 160;

/** Any stored or computed value as a usable hour height. */
export function clampHourHeight(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_HOUR_HEIGHT;
  return Math.max(MIN_HOUR_HEIGHT, Math.min(MAX_HOUR_HEIGHT, n));
}

/** Hour height after one zoom step; equal to `current` once the limit is reached. */
export function nextHourHeight(current, factor) {
  return clampHourHeight(Math.round(current * factor * 100) / 100);
}

/**
 * Zoom factor of one Ctrl/Cmd + wheel event. A notched wheel sends few large
 * steps, a trackpad pinch many small ones, so each gets its own scale.
 */
export function wheelZoomFactor(deltaPx, discrete = false) {
  if (!deltaPx) return 1;
  if (discrete) return deltaPx < 0 ? 1.15 : 1 / 1.15;
  return Math.exp(-Math.max(-40, Math.min(40, deltaPx)) * 0.008);
}

/**
 * Step between scales: direction > 0 zooms in (month -> week -> day), < 0 out.
 * The year is an overview of its own, reached by its button or the key Y: no
 * pinch falls out of the month into it, but zooming in from it works.
 */
export function stepScale(current, direction) {
  const idx = SPATIAL_SCALES.indexOf(current);
  if (idx < 0 || !direction) return null;
  const nextIdx = idx + (direction > 0 ? 1 : -1);
  if (nextIdx < 1 || nextIdx >= SPATIAL_SCALES.length) return null;
  return SPATIAL_SCALES[nextIdx];
}

/**
 * Shift an anchor YYYY-MM-DD date by `delta` periods for the given scale.
 */
export function shiftAnchorByScale(anchorKey, scale, delta) {
  if (!delta) return anchorKey;
  const d = parseDateKey(anchorKey) || new Date();
  if (scale === 'day') return addDays(dateKey(d), delta);
  if (scale === 'week') return addDays(dateKey(d), delta * 7);
  if (scale === 'month') {
    const target = new Date(d.getFullYear(), d.getMonth() + delta, 1);
    const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d.getDate(), maxDay));
    return dateKey(target);
  }
  if (scale === 'year') {
    const target = new Date(d.getFullYear() + delta, d.getMonth(), 1);
    const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d.getDate(), maxDay));
    return dateKey(target);
  }
  return anchorKey;
}

/**
 * Classify a wheel event according to the Spatial Calendar scrolling model:
 * - Ctrl/Cmd + wheel (and trackpad pinch) -> zoom
 * - Shift + wheel -> horizontal period navigation
 * - Horizontal trackpad swipe -> horizontal period navigation
 * - Normal vertical scroll -> native timeline scroll (never hijacked)
 */
export function classifyWheelGesture(
  { deltaX = 0, deltaY = 0, ctrlKey = false, metaKey = false, shiftKey = false },
  { canScrollX = false, swipeThreshold = 22 } = {},
) {
  if (ctrlKey || metaKey) {
    if (deltaY === 0) return { kind: 'ignore' };
    return { kind: 'zoom', delta: deltaY, direction: deltaY < 0 ? 1 : -1 };
  }
  if (shiftKey) {
    const primary = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY;
    if (Math.abs(primary) < 4) return { kind: 'ignore' };
    return { kind: 'navigate', direction: primary > 0 ? 1 : -1 };
  }
  if (!canScrollX && Math.abs(deltaX) >= swipeThreshold && Math.abs(deltaX) > Math.abs(deltaY) * 1.35) {
    return { kind: 'navigate', direction: deltaX > 0 ? 1 : -1 };
  }
  return { kind: 'scroll' };
}

/**
 * Apple progressive rubber-banding for soft boundaries.
 * Real objects slow down progressively instead of hitting a hard frozen wall.
 */
export function rubberband(offset, dimension = 240, constant = 0.55) {
  if (!offset || dimension <= 0) return 0;
  const sign = offset < 0 ? -1 : 1;
  const abs = Math.abs(offset);
  return sign * ((abs * dimension * constant) / (dimension + constant * abs));
}

/**
 * Map continuous touchpad pinch / Ctrl+wheel delta into a smooth live CSS scale
 * around 1.0. Positive `intent` (> 0) zooms IN, negative zooms OUT.
 * Applies soft rubber-band resistance at scale boundaries (year / day).
 */
export function computeInteractiveZoomScale(intent, { canZoomIn = true, canZoomOut = true } = {}) {
  if (!intent) return 1;
  const zoomingIn = intent > 0;
  const blocked = (zoomingIn && !canZoomIn) || (!zoomingIn && !canZoomOut);
  const effective = blocked ? rubberband(intent, 90, 0.35) : rubberband(intent, 360, 0.72);
  // Map effective units to natural exponential scale (~0.78..1.32)
  const scale = Math.exp(effective * 0.00185);
  return Math.max(0.76, Math.min(1.34, Math.round(scale * 1000) / 1000));
}

/**
 * Decide whether a continuous zoom gesture should commit to the next scale
 * (`1` = zoom in, `-1` = zoom out) or spring back (`0`).
 */
export function shouldCommitZoom(intent, { commitThreshold = 145, settleThreshold = 72, settling = false } = {}) {
  const threshold = settling ? settleThreshold : commitThreshold;
  if (Math.abs(intent) < threshold) return 0;
  return intent > 0 ? 1 : -1;
}

/**
 * Map continuous horizontal touchpad swipe `accumX` (deltaX sum) into a live
 * visual translateX offset (negative = content moves left toward next period).
 */
export function computeInteractiveSwipeOffset(accumX, maxVisual = 108) {
  if (!accumX) return 0;
  // Negate deltaX so swiping fingers right-to-left (deltaX > 0) pulls content left
  return Math.round(rubberband(-accumX, maxVisual * 2.1, 0.65) * 10) / 10;
}

/**
 * Decide whether a horizontal touchpad swipe should commit to next (+1) or
 * previous (-1) period, or spring back (0).
 */
export function shouldCommitSwipe(accumX, { commitThreshold = 98, settleThreshold = 46, settling = false } = {}) {
  const threshold = settling ? settleThreshold : commitThreshold;
  if (Math.abs(accumX) < threshold) return 0;
  return accumX > 0 ? 1 : -1;
}

/**
 * Where a month being dragged settles: 1 next, -1 previous, 0 back. `offset` is
 * how far it has moved (negative = towards the next month), `velocity` in px/ms.
 */
export function pagerTarget(offset, width, velocity = 0) {
  if (!offset || width <= 0) return 0;
  const flick = Math.abs(velocity) > 0.45 && Math.abs(offset) > 24;
  // Pushed back at the end: it stays, however far it was.
  if (flick && Math.sign(velocity) !== Math.sign(offset)) return 0;
  if (!flick && Math.abs(offset) < width * 0.28) return 0;
  return offset < 0 ? 1 : -1;
}

/**
 * Row index (0..5) of `targetKey` inside the 6x7 month grid for (year, monthIndex).
 */
export function weekRowIndexInMonth(year, monthIndex, targetKey) {
  const grid = monthGrid(year, monthIndex);
  for (let wi = 0; wi < grid.length; wi++) {
    if (grid[wi].includes(targetKey)) return wi;
  }
  return 0;
}

/**
 * Compute pixel clip-path insets relative to `stageRect` for a target rect.
 * Keeps typography and hairline borders at native 1:1 scale (no DOM stretching).
 */
export function computeClipInset(stageRect, targetRect) {
  if (!stageRect || !targetRect || stageRect.width <= 0 || stageRect.height <= 0) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const top = Math.max(0, Math.round(targetRect.top - stageRect.top));
  const left = Math.max(0, Math.round(targetRect.left - stageRect.left));
  const right = Math.max(0, Math.round(stageRect.right - targetRect.right));
  const bottom = Math.max(0, Math.round(stageRect.bottom - targetRect.bottom));
  return { top, right, bottom, left };
}

/** Format clip inset as CSS `inset(top right bottom left round radius)`. */
export function formatClipInset({ top, right, bottom, left }, radiusPx = 0) {
  return radiusPx > 0
    ? `inset(${top}px ${right}px ${bottom}px ${left}px round ${radiusPx}px)`
    : `inset(${top}px ${right}px ${bottom}px ${left}px)`;
}

/**
 * Estimate a week row's vertical clip inset inside a Month stage when exact DOM
 * measurement is unavailable (e.g. zooming out Week -> Month).
 */
export function estimateWeekRowInset(stageHeight, rowIndex, totalRows = 6, headerHeight = 32) {
  const bodyH = Math.max(120, stageHeight - headerHeight);
  const rowH = bodyH / Math.max(1, totalRows);
  const top = Math.round(headerHeight + rowIndex * rowH);
  const bottom = Math.max(0, Math.round(stageHeight - (top + rowH)));
  return { top, right: 0, bottom, left: 0 };
}

/**
 * Estimate a day column's horizontal clip inset inside a Week stage when zooming
 * out Day -> Week.
 */
export function estimateDayColumnInset(stageWidth, dayIndex, dayCount = 7, gutterWidth = 56) {
  const colsW = Math.max(140, stageWidth - gutterWidth);
  const colW = colsW / Math.max(1, dayCount);
  const left = Math.round(gutterWidth + dayIndex * colW);
  const right = Math.max(0, Math.round(stageWidth - (left + colW)));
  return { top: 0, right, bottom: 0, left };
}

/**
 * Build a 12-month overview model for the Year view, respecting category
 * visibility filters. Pure and fast (single pass over state arrays).
 */
export function yearModel(year, state, categories = {}, now = new Date()) {
  const showExams = categories.exams !== false;
  const showHomework = categories.homework !== false;
  const showExternal = categories.external !== false;

  const today = todayKey(now);
  const yearPrefix = `${year}-`;
  const counts = new Map();

  const bump = (key, field) => {
    if (!key || !key.startsWith(yearPrefix)) return;
    let rec = counts.get(key);
    if (!rec) {
      rec = { exams: 0, homework: 0, sessions: 0, external: 0 };
      counts.set(key, rec);
    }
    rec[field] += 1;
  };

  if (showExams) {
    for (const e of state?.exams || []) {
      if (e.date) bump(e.date, 'exams');
    }
  }
  if (showHomework) {
    for (const h of state?.homework || []) {
      if (h.dueDate && !h.done) bump(h.dueDate, 'homework');
    }
  }
  for (const s of state?.sessions || []) {
    if (s.date && s.status !== 'skipped' && categories[sessionCategory(s)] !== false) bump(s.date, 'sessions');
  }
  if (showExternal) {
    for (const [k, list] of Object.entries(state?.externalBusy || {})) {
      if (list?.length) bump(k, 'external');
    }
    for (const [k, list] of Object.entries(state?.externalAllDay || {})) {
      if (list?.length) bump(k, 'external');
    }
  }

  const monthFmt = new Intl.DateTimeFormat('de-CH', { month: 'long' });

  return Array.from({ length: 12 }, (_, monthIndex) => {
    const grid = monthGrid(year, monthIndex);
    const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    let examCount = 0;
    let homeworkCount = 0;
    let sessionCount = 0;

    const weeks = grid.map((wk) =>
      wk.map((key) => {
        const inMonth = key.startsWith(monthPrefix);
        const rec = inMonth ? counts.get(key) : null;
        const total = rec ? rec.exams + rec.homework + rec.sessions + rec.external : 0;
        if (rec) {
          examCount += rec.exams;
          homeworkCount += rec.homework;
          sessionCount += rec.sessions;
        }
        return {
          key,
          dayNum: Number(key.slice(8)),
          inMonth,
          isToday: key === today,
          total,
          hasExam: !!rec?.exams,
          hasHomework: !!rec?.homework,
          hasSession: !!rec?.sessions,
          intensity: total === 0 ? 0 : total === 1 ? 1 : total <= 3 ? 2 : 3,
        };
      }),
    );

    return {
      year,
      monthIndex,
      label: monthFmt.format(new Date(year, monthIndex, 1)),
      isCurrentMonth: today.startsWith(monthPrefix),
      weeks,
      examCount,
      homeworkCount,
      sessionCount,
      totalCount: examCount + homeworkCount + sessionCount,
    };
  });
}
