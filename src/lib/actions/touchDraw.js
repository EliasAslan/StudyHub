/**
 * Drawing a new entry with a finger in a time grid.
 *
 * - Hold an empty place, then drag: the entry grows with the finger.
 * - Drag an entry that is already marked (an element with [data-draw]): its end
 *   follows the finger at once.
 *
 * A quick movement still scrolls the page, and a second finger still zooms.
 * Uses touch events, because only their preventDefault stops the scrolling
 * after the finger is already down.
 *
 * Options:
 *   place(target, x, y)  what lies under the finger: {key, el} for a column, or null
 *   minuteAt(el, y)      the time at a height in that column
 *   range                {start, end} of the grid in minutes
 *   slot                 the marked entry {key, start, end}, or null
 *   change(slot)         while drawing
 *   done(slot, {x, y})   the finger was lifted
 */
import { computeCreateSlot } from '../components/calendar/calendarDrag.js';

const HOLD_MS = 320;
const SLOP = 8;
const SNAP = 15;
/** Near these edges of the window the page scrolls along (the dock covers the bottom). */
const EDGE_TOP = 90;
const EDGE_BOTTOM = 140;

/** The element that scrolls `node`; it may be the node itself. */
export function scrollParent(node) {
  let el = node;
  while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
  return el || document.scrollingElement;
}

export function touchDraw(node, options) {
  let opts = options;
  let press = null; // a finger is down: {x, y, place}
  let draw = null; // {key, el, anchor, end, grabMinute, moved, slot, x, y}
  let timer = 0;
  let frame = 0;

  function reset() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    press = null;
    draw = null;
  }

  function update() {
    const minute = opts.minuteAt(draw.el, draw.y);
    let { start, end } = draw.slot;
    if (draw.grabMinute != null) {
      const wanted = Math.round((draw.end + minute - draw.grabMinute) / SNAP) * SNAP;
      end = Math.max(start + SNAP, Math.min(opts.range.end, wanted));
    } else {
      ({ start, end } = computeCreateSlot({ anchorMin: draw.anchor, pointerMin: minute, rangeStart: opts.range.start, rangeEnd: opts.range.end, snap: SNAP }));
    }
    if (start === draw.slot.start && end === draw.slot.end) return;
    draw.slot = { key: draw.key, start, end };
    opts.change(draw.slot);
  }

  function edgeScroll() {
    if (!draw) return;
    const bottom = window.innerHeight - EDGE_BOTTOM;
    const step = draw.y > bottom ? Math.min(10, (draw.y - bottom) / 8) : draw.y < EDGE_TOP ? Math.max(-10, (draw.y - EDGE_TOP) / 8) : 0;
    if (draw.moved && step) {
      draw.scroller.scrollTop += step;
      update();
    }
    frame = requestAnimationFrame(edgeScroll);
  }

  function begin(state) {
    draw = { ...state, moved: false, scroller: scrollParent(node) };
    frame = requestAnimationFrame(edgeScroll);
  }

  function hold() {
    if (!press) return;
    const { place, x, y } = press;
    const raw = Math.floor(opts.minuteAt(place.el, y) / SNAP) * SNAP;
    const start = Math.max(opts.range.start, Math.min(opts.range.end - SNAP, raw));
    const slot = { key: place.key, start, end: Math.min(opts.range.end, start + 60) };
    begin({ ...place, anchor: start, grabMinute: null, slot, x, y });
    draw.held = true;
    navigator.vibrate?.(12);
    opts.change(slot);
  }

  function onStart(event) {
    if (event.touches.length !== 1) {
      if (draw?.held) opts.change(null);
      reset();
      return;
    }
    const { clientX: x, clientY: y } = event.touches[0];
    const place = opts.place(event.target, x, y);
    if (!place) return;
    press = { x, y, place };
    if (event.target.closest('[data-draw]') && opts.slot) {
      begin({ ...place, end: opts.slot.end, grabMinute: opts.minuteAt(place.el, y), slot: { ...opts.slot }, x, y });
    } else {
      timer = setTimeout(hold, HOLD_MS);
    }
  }

  function onMove(event) {
    if (!press || event.touches.length !== 1) return;
    const { clientX: x, clientY: y } = event.touches[0];
    const far = Math.hypot(x - press.x, y - press.y) > SLOP;
    if (!draw) {
      if (far) reset(); // scrolling or turning the page
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (far) draw.moved = true;
    draw.x = x;
    draw.y = y;
    if (draw.moved) update();
  }

  function onEnd(event) {
    const last = draw;
    reset();
    if (!last || !(last.moved || last.held)) return; // a plain tap: the click does the rest
    if (event.cancelable) event.preventDefault();
    opts.done(last.slot, { x: last.x, y: last.y });
  }

  function onCancel() {
    if (draw?.held) opts.change(null);
    reset();
  }

  /** The drawn stroke must not count as a tap or as turning the page as well. */
  function onPointerUp(event) {
    if (draw && (draw.moved || draw.held)) event.stopPropagation();
  }
  const onMenu = (event) => {
    if (press || draw) event.preventDefault();
  };

  node.addEventListener('touchstart', onStart, { passive: true });
  node.addEventListener('touchmove', onMove, { passive: false });
  node.addEventListener('touchend', onEnd, { passive: false });
  node.addEventListener('touchcancel', onCancel);
  node.addEventListener('pointerup', onPointerUp, true);
  node.addEventListener('contextmenu', onMenu);
  return {
    update(next) {
      opts = next;
    },
    destroy() {
      reset();
      node.removeEventListener('touchstart', onStart);
      node.removeEventListener('touchmove', onMove);
      node.removeEventListener('touchend', onEnd);
      node.removeEventListener('touchcancel', onCancel);
      node.removeEventListener('pointerup', onPointerUp, true);
      node.removeEventListener('contextmenu', onMenu);
    },
  };
}
