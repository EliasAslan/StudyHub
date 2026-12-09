/**
 * The companion's interaction model: one pure function, `step`, that takes
 * the current state and an event and returns the next state plus what the
 * shell must do (wait for the hover delay, take the focus). Companion.svelte
 * feeds it events from the mouse, keyboard, focus, timers and the Windows
 * shell; tests/companionInteraction.test.js walks through every rule.
 *
 * States
 *   notch     the idle default at the top edge; nothing else is shown
 *   pill      one line about now; opened by resting the pointer on the notch
 *   expanded  today at a glance with controls; opened by a click
 *   panel     the full window, a normal app window with a taskbar button
 *
 * Rules (the ones that matter for everyday use)
 *   - Resting on the notch for the hover delay opens the pill. Passing over it
 *     on the way somewhere else does not (the delay is cancelled on leave),
 *     and neither does dragging a window across it (the shell reports a held
 *     mouse button as "not inside").
 *   - A click on the notch or the pill opens the expanded view.
 *   - The expanded view's header (its designated collapse area), the
 *     "Verkleinern" button and Esc return to the pill.
 *   - A click anywhere else goes to that app as usual (nothing invisible
 *     catches it); our window loses the focus and the expanded view folds to
 *     the pill. The panel is a normal window and stays.
 *   - Inactivity folds back to the notch: the pill after the idle time
 *     (default 3 s), the expanded view after 2.5 × that (at least 6 s),
 *     counted only while the pointer is away. Typing, an open menu or dialog
 *     and a text selection hold it open. Any interaction restarts the wait.
 *   - A fullscreen app in front hides everything but the panel. Waking from
 *     sleep or a display change returns to the notch.
 *   - A finished round or a reminder "peeks": the pill shows by itself,
 *     without the focus, a little longer than the idle time.
 *   - For a short moment after the expanded view opened, clicks in it are
 *     ignored, so a double click on the notch does not also press a button
 *     in the view that opened under the pointer. The panel has no such pause.
 */

export const SETTLE_MS = 240;
const PEEK_MIN_MS = 6000;
const EXPANDED_MIN_MS = 6000;
const ALERT_DEFAULT_MS = 14000;

export function initialState() {
  return { mode: 'notch', hover: false, away: false, peek: false, hidden: false, alertMs: ALERT_DEFAULT_MS, changedAt: 0 };
}

/** How long the current state waits before folding back, or null if it does not. */
export function idleDelay(state, { idleMs = 3000 } = {}) {
  if (state.hidden) return null;
  if (state.away && state.mode !== 'alert') return null;
  if (state.mode === 'pill') return state.peek ? Math.max(idleMs * 2, PEEK_MIN_MS) : idleMs;
  if (state.mode === 'alert') return Math.max(4000, Number(state.alertMs) || ALERT_DEFAULT_MS);
  if (state.mode === 'expanded') return Math.max(Math.round(idleMs * 2.5), EXPANDED_MIN_MS);
  return null;
}

/** Should the idle timer run right now? Only while the pointer is away. */
export function idleRunning(state, options) {
  return !state.hover && idleDelay(state, options) !== null;
}

function to(state, mode, now, extra = {}) {
  if (state.mode === mode) return { ...state, ...extra };
  return { ...state, mode, peek: false, changedAt: now, ...extra };
}

/**
 * @param state   from initialState() or a previous step
 * @param event   { type, ... } — see the switch below
 * @param env     { now, busy, hoverDelayMs, alertInFullscreen }
 * @returns { state, effects } — effects: { dwell?: ms, focus?: bool, cancelDwell?: bool }
 */
export function step(state, event, env = {}) {
  const now = env.now ?? Date.now();
  const effects = {};
  // Only the expanded view opens under the pointer; the panel is a window of its own.
  const settling = state.mode === 'expanded' && now - state.changedAt < SETTLE_MS;
  let next = state;

  switch (event.type) {
    case 'hover': {
      const inside = !!event.inside;
      if ((state.away && state.mode !== 'alert') || state.hidden || state.mode === 'panel') {
        next = { ...state, hover: inside };
        break;
      }
      next = { ...state, hover: inside, peek: inside ? false : state.peek };
      if (inside && state.mode === 'notch') effects.dwell = env.hoverDelayMs ?? 150;
      if (!inside) effects.cancelDwell = true;
      break;
    }
    case 'dwell':
      if (state.mode === 'notch' && state.hover && !state.away && !state.hidden) next = to(state, 'pill', now);
      break;

    case 'click': {
      if ((state.away && state.mode !== 'alert') || state.hidden) break;
      const target = event.target;
      // The notch, pill and alert body open on purpose.
      if (target === 'notch' || target === 'pill' || target === 'alert') {
        if (state.mode === 'notch' || state.mode === 'pill' || state.mode === 'alert') {
          next = to(state, 'expanded', now);
          effects.focus = true;
        }
        break;
      }
      if (settling) break;
      if (target === 'collapse' && (state.mode === 'expanded' || state.mode === 'panel')) next = to(state, 'pill', now);
      else if (target === 'panel' && state.mode === 'expanded') {
        next = to(state, 'panel', now);
        effects.focus = true;
      } else if (target === 'overview' && state.mode === 'panel') {
        next = to(state, 'expanded', now);
        effects.focus = true;
      }
      break;
    }

    case 'key':
      if (event.key !== 'Escape' || env.busy) break;
      if (state.mode === 'expanded' || state.mode === 'panel') next = to(state, 'pill', now);
      else if (state.mode === 'pill' || state.mode === 'alert') next = to(state, 'notch', now);
      break;

    case 'blur':
      // Another app took the focus (a click beside, Alt-Tab, the Start menu).
      if (state.mode === 'expanded' && !env.busy) next = to(state, 'pill', now);
      break;

    case 'idle':
      if (state.hover || idleDelay(state, env) === null) break;
      if (env.busy) {
        effects.rearm = true;
        break;
      }
      next = to(state, 'notch', now);
      break;

    case 'activity':
      // Nothing changes; the caller restarts the wait.
      effects.rearm = true;
      break;

    case 'fullscreen':
      if (event.on) {
        next = state.mode === 'panel' ? { ...state, away: true } : to(state, 'notch', now, { away: true, hover: false });
        effects.cancelDwell = true;
      } else next = { ...state, away: false };
      break;

    case 'resume':
      // Back from sleep, or the displays changed: start quietly from the notch.
      next = state.mode === 'panel' ? { ...state, hover: false } : to(state, 'notch', now, { hover: false });
      effects.cancelDwell = true;
      break;

    case 'peek':
      if (state.mode === 'notch' && !state.away && !state.hidden && env.peekEnabled !== false) next = to(state, 'pill', now, { peek: true });
      break;

    case 'alert': {
      const allowOverFullscreen = !!(event.critical && env.alertInFullscreen);
      if (state.hidden || (state.away && !allowOverFullscreen)) break;
      if (state.mode === 'expanded' || state.mode === 'panel') break;
      next = to(state, 'alert', now, { alertMs: Math.max(4000, Number(event.autoHideMs) || ALERT_DEFAULT_MS) });
      effects.cancelDwell = true;
      break;
    }

    case 'alert-clear':
      if (state.mode === 'alert') next = to(state, state.hover ? 'pill' : 'notch', now);
      break;

    case 'reveal': {
      // From the tray or a second start: show it, wherever it was.
      const mode = event.target === 'panel' || event.target === 'settings' || event.target === 'update' ? 'panel' : 'expanded';
      next = to(state, mode, now, { hidden: false, away: false });
      effects.focus = true;
      break;
    }

    case 'hide':
      next = to(state, 'notch', now, { hidden: true, hover: false });
      effects.cancelDwell = true;
      break;

    case 'show':
      next = { ...state, hidden: false };
      break;

    default:
      break;
  }
  return { state: next, effects };
}
