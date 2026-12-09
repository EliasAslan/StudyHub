/**
 * Pomodoro engine — one global ticker, persistence, quiet notifications.
 * The UI subscribes here; it never runs its own timer.
 * 
 * Enhanced: session history, statistics, break activities.
 */

import { loadTimerState, saveTimerState, clearTimerState, loadPomodoroPrefs, savePomodoroPrefs, TIMER_KEY, POMODORO_PREFS_KEY } from './store.js';
import {
  POMODORO_DEFAULTS,
  PHASE,
  STATUS,
  createWorkTimer,
  normalizeTimerState,
  tickPomodoro,
  pauseTimerState,
  resumeTimerState,
  startBreakState,
  startNextWork,
  activeElapsedMs,
  remainingMs,
  recommendedBreakType,
  phaseLabel,
  roundLabel,
  normalizeCycle,
  normalizeLink,
  focusedMinutes,
} from './pomodoro.js';
import {
  addPomodoroSession,
  loadPomodoroHistoryState,
  savePomodoroHistoryState,
} from './store.js';

let current = null;
let prefs = null;
let intervalId = null;
let endTimer = null;
let lastTickAt = 0;
let sleepGapMs = 0;
let audioCtx = null;
let initialized = false;
let autoTimer = null;
let autoPending = null;
let focusLogHandler = null;
let quiet = false;

/**
 * Quiet mode for the widget bridge: no sound, no notifications, no history
 * or focus logging and no auto-continue (the app does those).
 */
export function setQuietMode(value) {
  quiet = !!value;
}
let notifier = null;

/**
 * A host with its own notifications (the desktop companion) shows them here
 * instead of the browser's Notification API, which needs no permission.
 */
export function setNotifier(fn) {
  notifier = typeof fn === 'function' ? fn : null;
}
const subscribers = new Set();
const AUTO_DELAY_MS = 5000;

/** Current lengths and rhythm from the prefs. */
function cycle() {
  return normalizeCycle(ensurePrefs());
}

/**
 * The app registers this to add focused minutes to the linked homework,
 * exam or planned session. Kept as a hook so the engine stays store-free.
 */
export function setFocusLogHandler(fn) {
  focusLogHandler = typeof fn === 'function' ? fn : null;
}

function logFocus(state, minutes) {
  if (quiet) return;
  if (!state?.link || !focusLogHandler || !(minutes > 0)) return;
  try {
    focusLogHandler({ link: state.link, minutes, at: Date.now() });
  } catch (e) {
    console.error('Focus log failed:', e);
  }
}

function clearAuto() {
  if (autoTimer) clearTimeout(autoTimer);
  autoTimer = null;
  autoPending = null;
}

/** After a phase ends, continue by itself in 5 s when the prefs ask for it. */
function scheduleAuto(event) {
  clearAuto();
  if (quiet) return;
  const p = ensurePrefs();
  let action = null;
  if (event === 'workDone' && p.autoStartBreak) action = 'break';
  if (event === 'breakDone' && p.autoStartWork) action = 'work';
  if (!action) return;
  autoPending = { action, at: Date.now() + AUTO_DELAY_MS };
  autoTimer = setTimeout(() => {
    const pending = autoPending;
    clearAuto();
    if (!pending || !current) return;
    if (pending.action === 'break') chooseBreak(recommendedBreakType(current, cycle()));
    else startNextRound();
  }, AUTO_DELAY_MS);
}

/** What will happen by itself, if anything: {action: 'break'|'work', at}. */
export function getAutoContinue() {
  return autoPending ? { ...autoPending } : null;
}

export function cancelAutoContinue() {
  if (!autoPending) return false;
  clearAuto();
  emit('auto-cancel');
  return true;
}

function ensurePrefs() {
  if (!prefs) prefs = loadPomodoroPrefs();
  return prefs;
}

function emit(reason = 'change') {
  const detail = { state: current, prefs: ensurePrefs(), reason, auto: getAutoContinue() };
  for (const fn of [...subscribers]) {
    try {
      fn(detail);
    } catch (e) {
      console.error('Pomodoro subscriber failed:', e);
    }
  }
}

function persist() {
  try {
    if (current) saveTimerState(current);
    else clearTimerState();
  } catch (e) {
    console.error('Failed to persist Pomodoro state:', e);
  }
}

/**
 * The desktop companion asks for this: a pause in ticking longer than
 * `ms` means the computer slept, and a running timer is paused at the
 * moment it fell asleep instead of counting the sleep as focus. Off (0) on
 * the website, where a locked phone or a background tab still counts.
 */
export function setSleepGuard(ms) {
  sleepGapMs = Math.max(0, Number(ms) || 0);
}

function stopTicking() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (endTimer) {
    clearTimeout(endTimer);
    endTimer = null;
  }
}

function startTicking() {
  stopTicking();
  if (!current || current.status !== STATUS.running) return;
  lastTickAt = Date.now();
  intervalId = setInterval(tickNow, 1000);
  // The phase end on its own timer: a hidden window ticks as little as once
  // a minute, and the end (sound, notification, auto-continue) must not wait
  // for the next tick.
  endTimer = setTimeout(tickNow, remainingMs(current, lastTickAt) + 30);
}

function tickNow() {
  if (!current) {
    stopTicking();
    return;
  }
  const now = Date.now();
  const sleptSince = lastTickAt;
  lastTickAt = now;
  if (
    sleepGapMs &&
    sleptSince &&
    current.status === STATUS.running &&
    now - sleptSince > sleepGapMs &&
    remainingMs(current, sleptSince) > 0
  ) {
    current = { ...pauseTimerState(current, sleptSince), updatedAt: now };
    persist();
    stopTicking();
    clearAuto();
    emit('sleep-pause');
    return;
  }
  const { state, event } = tickPomodoro(current, now);
  if (state !== current) {
    current = state;
    persist();
    if (event) {
      stopTicking();
      if (event === 'workDone' || event === 'breakDone') {
        saveSessionFromCurrent();
      }
      if (event === 'workDone') logFocus(current, Math.round(current.durationMs / 60_000));
      announce(event);
      scheduleAuto(event);
      emit(event);
      return;
    }
  }
  emit('tick');
}

function saveSessionFromCurrent() {
  if (!current || quiet) return;
  const durationMs = Math.max(0, Number(current.accumulatedMs) || Number(current.durationMs) || 0);
  const session = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    startedAt: current.startedAt || Date.now(),
    endedAt: Date.now(),
    durationMs,
    phase: current.phase,
    status: current.status,
    completedRounds: current.completedRounds || 0,
    minutes: current.minutes || POMODORO_DEFAULTS.workMinutes,
    link: current.link || null,
  };
  const next = addPomodoroSession(loadPomodoroHistoryState(), session);
  savePomodoroHistoryState(next);
}

function notificationStatus() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

async function requestNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (window.Notification.permission !== 'default') return window.Notification.permission;
  try {
    const result = await window.Notification.requestPermission();
    updatePomodoroPrefs({ notificationsAsked: true });
    return result;
  } catch {
    return 'denied';
  }
}

function showNotification(title, body) {
  if (notifier) {
    try {
      notifier(title, body);
    } catch {}
    return;
  }
  if (notificationStatus() !== 'granted') return;
  try {
    const n = new window.Notification(title, {
      body,
      tag: 'studyhub-pomodoro',
      silent: !!ensurePrefs().sound,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {}
      n.close();
    };
  } catch {}
}

function ensureAudio() {
  if (typeof window === 'undefined') return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

async function playChime(kind = 'workDone') {
  if (!ensurePrefs().sound) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') await ctx.resume();
    const start = ctx.currentTime + 0.02;
    const notes =
      kind === 'breakDone'
        ? [
            [783.99, 0, 0.16],
            [1046.5, 0.18, 0.22],
          ]
        : [
            [880, 0, 0.18],
            [1174.66, 0.2, 0.28],
          ];
    for (const [freq, offset, duration] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + offset);
      osc.stop(start + offset + duration + 0.03);
    }
  } catch {}
}

function announce(event) {
  if (quiet) return;
  if (event === 'workDone') {
    showNotification('Fokuszeit vorbei', 'Bereit für eine Pause?');
  } else if (event === 'breakDone') {
    showNotification('Pause vorbei', 'Bereit für die nächste Runde?');
  }
  void playChime(event);
  try {
    navigator.vibrate?.([180, 80, 180]);
  } catch {}
}

function handleWake() {
  if (!current) return;
  tickNow();
  if (current && current.status === STATUS.running) startTicking();
}

export function initPomodoro() {
  if (initialized) return current;
  initialized = true;
  ensurePrefs();
  current = normalizeTimerState(loadTimerState(), Date.now());
  if (current) {
    tickNow();
    if (current.status === STATUS.running) startTicking();
  }
  if (typeof window !== 'undefined' && !quiet) {
    const unlockAudio = () => {
      if (current?.status === STATUS.running && ensurePrefs().sound) ensureAudio();
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true, passive: true });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') handleWake();
    });
  }
  if (typeof window !== 'undefined') window.addEventListener('focus', handleWake);
  // Another tab or the widget bridge (same browser) changed the timer.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === TIMER_KEY) adoptPomodoroState(loadTimerState());
      else if (event.key === POMODORO_PREFS_KEY) {
        prefs = loadPomodoroPrefs();
        emit('prefs');
      }
    });
  }
  emit('init');
  return current;
}

export function getPomodoro() {
  return current;
}

export function startPomodoro(options = {}) {
  const existing = getPomodoro();
  if (existing?.phase === PHASE.work && (existing.status === STATUS.running || existing.status === STATUS.paused)) {
    return { ok: false, reason: 'running' };
  }
  clearAuto();
  const c = cycle();
  current = createWorkTimer({
    minutes: options.minutes ?? c.workMinutes,
    completedRounds: existing?.completedRounds || 0,
    cycle: c,
    link: options.link === undefined ? existing?.link || null : options.link,
  });
  persist();
  ensureAudio();
  if (!quiet && !notifier && notificationStatus() === 'default' && !ensurePrefs().notificationsAsked) {
    requestNotificationPermission().catch(() => {});
  }
  startTicking();
  emit('start');
  return { ok: true, state: current };
}

export function pausePomodoro() {
  if (!current || current.status !== STATUS.running) return false;
  current = pauseTimerState(current, Date.now());
  persist();
  stopTicking();
  emit('pause');
  return true;
}

export function resumePomodoro() {
  if (!current || current.status !== STATUS.paused) return false;
  current = resumeTimerState(current, Date.now());
  persist();
  ensureAudio();
  startTicking();
  emit('resume');
  return true;
}

export function chooseBreak(type) {
  if (!current) return false;
  if (current.status !== STATUS.workDone && current.status !== STATUS.breakDone) return false;
  clearAuto();
  current = startBreakState(current, type, Date.now(), cycle());
  persist();
  ensureAudio();
  startTicking();
  emit('break');
  return true;
}

export function skipBreak() {
  if (!current || current.phase === PHASE.work) return false;
  if (current.status !== STATUS.running && current.status !== STATUS.paused) return false;
  const now = Date.now();
  current = {
    ...current,
    status: STATUS.breakDone,
    accumulatedMs: Math.min(current.durationMs, activeElapsedMs(current, now)),
    runStartedAt: null,
    updatedAt: now,
  };
  persist();
  stopTicking();
  saveSessionFromCurrent();
  emit('break-skip');
  return true;
}

export function startNextRound() {
  if (!current) return { ok: false, reason: 'idle' };
  if (current.status !== STATUS.workDone && current.status !== STATUS.breakDone) return { ok: false, reason: 'busy' };
  clearAuto();
  current = startNextWork(current, Date.now(), cycle());
  persist();
  ensureAudio();
  startTicking();
  emit('next');
  return { ok: true, state: current };
}

/** Bind the running timer to a homework, exam or planned session (or null). */
export function setPomodoroLink(link) {
  if (!current) return false;
  current = { ...current, link: normalizeLink(link), updatedAt: Date.now() };
  persist();
  emit('link');
  return true;
}

export function dismissPomodoro() {
  if (!current) return false;
  clearAuto();
  if (current.phase === PHASE.work && (current.status === STATUS.running || current.status === STATUS.paused)) {
    logFocus(current, focusedMinutes(current, Date.now()));
  }
  current = null;
  persist();
  stopTicking();
  emit('dismiss');
  return true;
}

export function resetPomodoro() {
  clearAuto();
  current = null;
  persist();
  stopTicking();
  emit('reset');
}

export function subscribePomodoro(fn) {
  subscribers.add(fn);
  try {
    fn({ state: current, prefs: ensurePrefs(), reason: 'subscribe' });
  } catch {}
  return () => subscribers.delete(fn);
}

export function getPomodoroPrefs() {
  return { ...ensurePrefs() };
}

export function updatePomodoroPrefs(patch = {}) {
  prefs = { ...ensurePrefs(), ...patch };
  savePomodoroPrefs(prefs);
  emit('prefs');
  return { ...prefs };
}

export function sendTestNotification() {
  showNotification('Benachrichtigungen aktiv', 'Du wirst benachrichtigt, wenn eine Fokusrunde oder Pause endet.');
  playChime();
  return notificationStatus();
}

/**
 * Replace the timer with a state from another place (the widget through the
 * cloud). Only a newer state wins; returns true when it was taken.
 */
export function adoptPomodoroState(remote) {
  const next = remote ? normalizeTimerState(remote, Date.now()) : null;
  const localAt = Number(current?.updatedAt) || 0;
  const remoteAt = Number(remote?.updatedAt) || 0;
  if (remote && remoteAt <= localAt) return false;
  if (!remote && !current) return false;
  clearAuto();
  current = next;
  persist();
  if (current?.status === STATUS.running) startTicking();
  else stopTicking();
  emit('remote');
  return true;
}

export { notificationStatus, requestNotificationPermission, recommendedBreakType, POMODORO_DEFAULTS, PHASE, STATUS, remainingMs };
