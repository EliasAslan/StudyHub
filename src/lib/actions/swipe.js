/**
 * Horizontal swipe on a list row (touch only). The row follows the finger 1:1
 * via direct GPU transform on the moving child (never an inherited CSS variable
 * on the wrapper, which would recalculate styles for every descendant per frame).
 * Includes rubber-band resistance on sides without an action and velocity-aware
 * commit on quick flicks.
 */

const EDGE = 28; // px kept free for the system back gesture
const DECIDE = 10; // px before the direction is known
const RATIO = 0.32; // share of the row width that commits
const FLICK_VEL = 0.45; // px/ms for a deliberate flick

function rubberband(overshoot, dim = 160, constant = 0.24) {
  return (overshoot * dim * constant) / (dim + constant * Math.abs(overshoot));
}

export function swipeOutcome(dx, width, opts, velocity = 0) {
  const side = dx > 0 ? 'right' : 'left';
  if (!opts?.[side]) return null;
  const dist = Math.abs(dx);
  if (dist >= Math.max(72, width * RATIO)) return side;
  // A brisk flick past 40px also commits (Apple momentum feel).
  if (dist >= 40 && Math.abs(velocity) >= FLICK_VEL && Math.sign(velocity) === Math.sign(dx)) return side;
  return null;
}

export function swipe(node, options = {}) {
  let opts = options;
  let start = null;
  let mode = null; // 'x' | 'y'
  let dx = 0;
  let lastX = 0;
  let lastT = 0;
  let vel = 0;

  function targetRow() {
    return node.querySelector('.hw-row') || node.firstElementChild || node;
  }

  function reset() {
    const row = targetRow();
    row.style.transform = '';
    delete node.dataset.swipe;
    delete node.dataset.swipeReady;
    node.classList.remove('swiping');
    start = null;
    mode = null;
    dx = 0;
    vel = 0;
  }

  function down(event) {
    if (!opts.enabled || event.pointerType !== 'touch' || !event.isPrimary) return;
    const w = window.innerWidth;
    if (event.clientX < EDGE || event.clientX > w - EDGE) return;
    const now = performance.now();
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    lastX = event.clientX;
    lastT = now;
    vel = 0;
    mode = null;
  }

  function move(event) {
    if (!start || event.pointerId !== start.id) return;
    const mx = event.clientX - start.x;
    const my = event.clientY - start.y;
    if (!mode) {
      if (Math.abs(mx) < DECIDE && Math.abs(my) < DECIDE) return;
      mode = Math.abs(mx) > Math.abs(my) * 1.2 ? 'x' : 'y';
      if (mode === 'y') {
        start = null;
        return;
      }
      node.classList.add('swiping');
      try {
        node.setPointerCapture(event.pointerId);
      } catch {}
    }

    const now = performance.now();
    const dt = now - lastT;
    if (dt > 0) {
      const inst = (event.clientX - lastX) / dt;
      vel = vel * 0.4 + inst * 0.6;
      lastX = event.clientX;
      lastT = now;
    }

    const side = mx > 0 ? 'right' : 'left';
    dx = opts[side] ? mx : rubberband(mx, node.offsetWidth || 320);
    targetRow().style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
    node.dataset.swipe = side;
    node.dataset.swipeLabel = opts[side]?.label || '';
    const ready = swipeOutcome(dx, node.offsetWidth, opts, vel);
    if (ready) node.dataset.swipeReady = '';
    else delete node.dataset.swipeReady;
  }

  function up(event) {
    if (!start || event.pointerId !== start.id) return;
    const outcome = mode === 'x' ? swipeOutcome(dx, node.offsetWidth, opts, vel) : null;
    reset();
    if (outcome) {
      const stop = (e) => {
        e.stopPropagation();
        e.preventDefault();
      };
      node.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => node.removeEventListener('click', stop, { capture: true }), 350);
      opts[outcome].run();
    }
  }

  node.addEventListener('pointerdown', down, { passive: true });
  node.addEventListener('pointermove', move, { passive: true });
  node.addEventListener('pointerup', up, { passive: true });
  node.addEventListener('pointercancel', reset, { passive: true });

  return {
    update(next) {
      opts = next || {};
    },
    destroy() {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', reset);
    },
  };
}
