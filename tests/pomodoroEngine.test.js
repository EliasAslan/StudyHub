import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const MIN = 60_000;

/** A fresh engine per test: it keeps module state (timer, guard, ticker). */
async function engine() {
  vi.resetModules();
  return import('../src/lib/services/pomodoroEngine.js');
}

describe('pomodoro engine timing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T10:00:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ends the round on time even when the ticker is throttled', async () => {
    const e = await engine();
    e.initPomodoro();
    const reasons = [];
    e.subscribePomodoro(({ reason }) => reasons.push(reason));
    e.startPomodoro({ minutes: 1 });
    // A hidden window: the interval barely runs, the end timer still fires.
    vi.advanceTimersByTime(MIN + 100);
    expect(e.getPomodoro().status).toBe(e.STATUS.workDone);
    expect(reasons).toContain('workDone');
    e.resetPomodoro();
  });

  it('pauses at the moment the computer slept when the guard is on', async () => {
    const e = await engine();
    e.setSleepGuard(150_000);
    e.initPomodoro();
    e.startPomodoro({ minutes: 25 });
    vi.advanceTimersByTime(5 * MIN);
    const reasons = [];
    e.subscribePomodoro(({ reason }) => reasons.push(reason));
    // Sleep: the clock jumps 2 h and no timer ran meanwhile.
    vi.setSystemTime(Date.now() + 120 * MIN);
    vi.advanceTimersByTime(1000);
    const state = e.getPomodoro();
    expect(reasons).toContain('sleep-pause');
    expect(state.status).toBe(e.STATUS.paused);
    expect(Math.round(state.accumulatedMs / MIN)).toBe(5);
    e.resetPomodoro();
  });

  it('counts the time on the website (no guard)', async () => {
    const e = await engine();
    e.initPomodoro();
    e.startPomodoro({ minutes: 25 });
    vi.advanceTimersByTime(5 * MIN);
    vi.setSystemTime(Date.now() + 30 * MIN);
    vi.advanceTimersByTime(1000);
    expect(e.getPomodoro().status).toBe(e.STATUS.workDone);
    e.resetPomodoro();
  });

  it('lets a round that ended before the sleep end normally', async () => {
    const e = await engine();
    e.setSleepGuard(150_000);
    e.initPomodoro();
    e.startPomodoro({ minutes: 1 });
    vi.advanceTimersByTime(MIN + 100);
    expect(e.getPomodoro().status).toBe(e.STATUS.workDone);
    e.resetPomodoro();
  });
});
