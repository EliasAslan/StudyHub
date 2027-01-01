/**
 * Touch-only horizontal swipe between sibling tabs/views (e.g. Heute tabs,
 * Aufgaben <-> Prüfungen). Never fights vertical scrolling, system edge-back
 * gestures, row swipes (.hw-wrap), or horizontally scrollable strips.
 */
import { hapticTap } from '../services/vfx.js';

const EDGE = 28; // keep screen edges free for system back gesture
const THRESHOLD = 56; // px for a deliberate drag
const FLICK_MIN = 32; // px for a quick flick
const FLICK_MS = 220;

/** Pure decision helper: -1 = swipe right (go prev), +1 = swipe left (go next), 0 = ignore. */
export function tabSwipeDirection(dx, dy, elapsedMs = 300) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax <= ay * 1.35) return 0;
  const committed = ax >= THRESHOLD || (ax >= FLICK_MIN && elapsedMs <= FLICK_MS);
  if (!committed) return 0;
  return dx < 0 ? 1 : -1;
}

function insideExcludedTarget(target, root) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('.hw-wrap, input, textarea, select, [contenteditable="true"]')) return true;
  let el = target;
  while (el && el !== root && el !== document.body) {
    if (el.scrollWidth > el.clientWidth + 6) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function tabSwipe(node, options = {}) {
  let opts = options;
  let start = null;

  function onDown(event) {
    if (!opts.enabled || event.pointerType !== 'touch' || !event.isPrimary) return;
    const w = window.innerWidth;
    if (event.clientX < EDGE || event.clientX > w - EDGE) return;
    if (insideExcludedTarget(event.target, node)) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId, t: Date.now() };
  }

  function onUp(event) {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const dt = Date.now() - start.t;
    start = null;

    const dir = tabSwipeDirection(dx, dy, dt);
    if (dir === 1 && typeof opts.onNext === 'function') {
      if (opts.onNext() !== false) hapticTap(8);
    } else if (dir === -1 && typeof opts.onPrev === 'function') {
      if (opts.onPrev() !== false) hapticTap(8);
    }
  }

  function onCancel() {
    start = null;
  }

  node.addEventListener('pointerdown', onDown, { passive: true });
  node.addEventListener('pointerup', onUp, { passive: true });
  node.addEventListener('pointercancel', onCancel, { passive: true });

  return {
    update(next) {
      opts = next || {};
    },
    destroy() {
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onCancel);
    },
  };
}
