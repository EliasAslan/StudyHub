import { describe, it, expect } from 'vitest';
import { initialState, step, idleDelay, idleRunning, SETTLE_MS } from '../desktop/companion/src/interaction.js';

/** Run events in order; returns the last result. `t` advances the clock. */
function run(events, { start = initialState(), env = {} } = {}) {
  let state = start;
  let now = 1_000_000;
  let last = { state, effects: {} };
  for (const e of events) {
    if (e.wait) {
      now += e.wait;
      continue;
    }
    last = step(state, e, { now, hoverDelayMs: 150, idleMs: 3000, ...env });
    state = last.state;
  }
  return last;
}

const hoverIn = { type: 'hover', inside: true };
const hoverOut = { type: 'hover', inside: false };
const dwell = { type: 'dwell' };

describe('notch → pill: resting, not passing', () => {
  it('asks for the hover delay when the pointer reaches the notch, opens on dwell', () => {
    const entered = run([hoverIn]);
    expect(entered.effects.dwell).toBe(150);
    expect(entered.state.mode).toBe('notch');
    expect(run([hoverIn, dwell]).state.mode).toBe('pill');
  });

  it('does not open when the pointer left before the delay (passing over it)', () => {
    const r = run([hoverIn, hoverOut]);
    expect(r.effects.cancelDwell).toBe(true);
    expect(run([hoverIn, hoverOut, dwell]).state.mode).toBe('notch');
  });

  it('rapid in and out never opens or flickers', () => {
    const events = [];
    for (let i = 0; i < 10; i++) events.push(hoverIn, { wait: 40 }, hoverOut, { wait: 40 });
    events.push(dwell);
    expect(run(events).state.mode).toBe('notch');
  });

  it('the hover delay follows the setting', () => {
    expect(step(initialState(), hoverIn, { hoverDelayMs: 350 }).effects.dwell).toBe(350);
  });
});

describe('clicks', () => {
  it('a click on the notch or the pill opens the expanded view and takes the focus', () => {
    const fromNotch = run([{ type: 'click', target: 'notch' }]);
    expect(fromNotch.state.mode).toBe('expanded');
    expect(fromNotch.effects.focus).toBe(true);
    expect(run([hoverIn, dwell, { type: 'click', target: 'pill' }]).state.mode).toBe('expanded');
  });

  it('the pill opens on a click even right after it appeared', () => {
    expect(run([hoverIn, dwell, { wait: 20 }, { type: 'click', target: 'pill' }]).state.mode).toBe('expanded');
  });

  it('a double click on the notch does not also collapse or open the panel', () => {
    const r = run([{ type: 'click', target: 'notch' }, { wait: 80 }, { type: 'click', target: 'collapse' }, { type: 'click', target: 'panel' }]);
    expect(r.state.mode).toBe('expanded');
  });

  it('the collapse area returns the expanded view to the pill once settled', () => {
    const r = run([{ type: 'click', target: 'notch' }, { wait: SETTLE_MS + 1 }, { type: 'click', target: 'collapse' }]);
    expect(r.state.mode).toBe('pill');
  });

  it('the panel reacts at once: its buttons are not under the pointer that opened it', () => {
    const r = run([{ type: 'click', target: 'notch' }, { wait: 500 }, { type: 'click', target: 'panel' }, { wait: 50 }, { type: 'click', target: 'collapse' }]);
    expect(r.state.mode).toBe('pill');
  });

  it('expanded opens the panel; the panel goes back to the expanded view or the pill', () => {
    const toPanel = run([{ type: 'click', target: 'notch' }, { wait: 500 }, { type: 'click', target: 'panel' }]);
    expect(toPanel.state.mode).toBe('panel');
    expect(toPanel.effects.focus).toBe(true);
    const back = run([{ type: 'click', target: 'overview' }, { wait: 0 }], { start: { ...toPanel.state, changedAt: 0 } });
    expect(back.state.mode).toBe('expanded');
    expect(run([{ type: 'click', target: 'collapse' }], { start: { ...toPanel.state, changedAt: 0 } }).state.mode).toBe('pill');
  });
});

describe('leaving: blur, Esc and inactivity', () => {
  const expanded = { ...initialState(), mode: 'expanded', changedAt: 0 };
  const pill = { ...initialState(), mode: 'pill', changedAt: 0 };

  it('another app taking the focus folds the expanded view to the pill', () => {
    expect(run([{ type: 'blur' }], { start: expanded }).state.mode).toBe('pill');
  });

  it('but not while a dialog or menu is open', () => {
    expect(run([{ type: 'blur' }], { start: expanded, env: { busy: true } }).state.mode).toBe('expanded');
  });

  it('the panel is a normal window: losing the focus keeps it', () => {
    expect(run([{ type: 'blur' }], { start: { ...expanded, mode: 'panel' } }).state.mode).toBe('panel');
  });

  it('Esc steps back one level, but not while typing in a menu', () => {
    expect(run([{ type: 'key', key: 'Escape' }], { start: expanded }).state.mode).toBe('pill');
    expect(run([{ type: 'key', key: 'Escape' }], { start: pill }).state.mode).toBe('notch');
    expect(run([{ type: 'key', key: 'Escape' }], { start: expanded, env: { busy: true } }).state.mode).toBe('expanded');
  });

  it('waits only while the pointer is away', () => {
    expect(idleRunning(pill)).toBe(true);
    expect(idleRunning({ ...pill, hover: true })).toBe(false);
    expect(run([{ type: 'idle' }], { start: { ...pill, hover: true } }).state.mode).toBe('pill');
  });

  it('the pill waits the idle time, the expanded view 2.5 times as long, at least 6 s', () => {
    expect(idleDelay(pill, { idleMs: 3000 })).toBe(3000);
    expect(idleDelay(expanded, { idleMs: 3000 })).toBe(7500);
    expect(idleDelay(expanded, { idleMs: 2000 })).toBe(6000);
    expect(idleDelay({ ...expanded, mode: 'notch' })).toBeNull();
    expect(idleDelay({ ...expanded, mode: 'panel' })).toBeNull();
  });

  it('inactivity folds to the notch; typing or a selection holds it and asks to wait again', () => {
    expect(run([{ type: 'idle' }], { start: expanded }).state.mode).toBe('notch');
    const busy = run([{ type: 'idle' }], { start: expanded, env: { busy: true } });
    expect(busy.state.mode).toBe('expanded');
    expect(busy.effects.rearm).toBe(true);
  });

  it('interaction restarts the wait without changing the state', () => {
    const r = run([{ type: 'activity' }], { start: pill });
    expect(r.state).toEqual(pill);
    expect(r.effects.rearm).toBe(true);
  });

  it('the whole everyday cycle: hover, click, leave, wait, hover again', () => {
    const r = run([
      hoverIn,
      dwell, // pill
      { wait: 300 },
      { type: 'click', target: 'pill' }, // expanded
      { wait: 2000 },
      hoverOut,
      { type: 'blur' }, // clicked another app: pill
      { wait: 3000 },
      { type: 'idle' }, // notch
    ]);
    expect(r.state.mode).toBe('notch');
    expect(run([hoverIn, dwell], { start: r.state }).state.mode).toBe('pill');
  });
});

describe('Windows: fullscreen, sleep, tray', () => {
  it('a fullscreen app hides the stage and ignores the mouse until it leaves', () => {
    const away = run([hoverIn, dwell, { type: 'fullscreen', on: true }]);
    expect(away.state).toMatchObject({ mode: 'notch', away: true, hover: false });
    expect(run([hoverIn, dwell, { type: 'click', target: 'notch' }], { start: away.state }).state.mode).toBe('notch');
    expect(idleDelay({ ...away.state, mode: 'pill' })).toBeNull();
    const back = run([{ type: 'fullscreen', on: false }, hoverIn, dwell], { start: away.state });
    expect(back.state.mode).toBe('pill');
  });

  it('the panel stays over a fullscreen app (it was opened on purpose)', () => {
    const r = run([{ type: 'fullscreen', on: true }], { start: { ...initialState(), mode: 'panel' } });
    expect(r.state.mode).toBe('panel');
  });

  it('waking from sleep or a display change starts from the notch', () => {
    const r = run([{ type: 'resume' }], { start: { ...initialState(), mode: 'expanded', hover: true } });
    expect(r.state).toMatchObject({ mode: 'notch', hover: false });
  });

  it('the tray reveals the expanded view or the panel with the focus, even when hidden', () => {
    const hidden = run([{ type: 'hide' }]).state;
    expect(hidden.hidden).toBe(true);
    expect(run([hoverIn, dwell], { start: hidden }).state.mode).toBe('notch');
    const shown = run([{ type: 'reveal', target: 'expanded' }], { start: hidden });
    expect(shown.state).toMatchObject({ mode: 'expanded', hidden: false });
    expect(shown.effects.focus).toBe(true);
    expect(run([{ type: 'reveal', target: 'settings' }]).state.mode).toBe('panel');
    expect(run([{ type: 'reveal', target: 'update' }]).state.mode).toBe('panel');
  });
});

describe('peek: a finished round or a reminder', () => {
  it('shows the pill without the focus and waits longer than the idle time', () => {
    const r = run([{ type: 'peek' }]);
    expect(r.state).toMatchObject({ mode: 'pill', peek: true });
    expect(r.effects.focus).toBeUndefined();
    expect(idleDelay(r.state, { idleMs: 3000 })).toBe(6000);
  });

  it('touching it makes it an ordinary pill; it never interrupts an open view', () => {
    const r = run([{ type: 'peek' }, hoverIn]);
    expect(r.state.peek).toBe(false);
    expect(run([{ type: 'peek' }], { start: { ...initialState(), mode: 'expanded' } }).state.mode).toBe('expanded');
    expect(run([{ type: 'peek' }], { env: { peekEnabled: false } }).state.mode).toBe('notch');
  });
});

describe('alert: Dynamic Island notification bubble', () => {
  it('expands into the alert bubble from notch/pill without stealing focus and freezes on hover', () => {
    const opened = run([{ type: 'alert', autoHideMs: 14000 }]);
    expect(opened.state).toMatchObject({ mode: 'alert', alertMs: 14000 });
    expect(opened.effects.focus).toBeUndefined();
    expect(idleDelay(opened.state)).toBe(14000);
    expect(idleRunning(opened.state)).toBe(true);

    const hovered = run([hoverIn], { start: opened.state });
    expect(hovered.state.mode).toBe('alert');
    expect(idleRunning(hovered.state)).toBe(false);
  });

  it('clicking the alert body expands the full overview; alert-clear or Esc returns to notch', () => {
    const opened = run([{ type: 'alert' }]).state;
    expect(run([{ type: 'click', target: 'alert' }], { start: opened }).state.mode).toBe('expanded');
    expect(run([{ type: 'alert-clear' }], { start: opened }).state.mode).toBe('notch');
    expect(run([{ type: 'key', key: 'Escape' }], { start: opened }).state.mode).toBe('notch');
  });

  it('can optionally surface critical reminders over fullscreen apps when alertInFullscreen is enabled', () => {
    const away = run([{ type: 'fullscreen', on: true }]).state;
    expect(run([{ type: 'alert', critical: true }], { start: away, env: { alertInFullscreen: false } }).state.mode).toBe('notch');
    expect(run([{ type: 'alert', critical: true }], { start: away, env: { alertInFullscreen: true } }).state.mode).toBe('alert');
  });
});

