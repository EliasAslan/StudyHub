/**
 * Live Dynamic Island alert queue store shared by the web/mobile app and
 * optionally mirrored by the desktop companion. Evaluates all four alert
 * categories (personal reminders, timer completions, classes/sessions/exams,
 * due/overdue homework), manages acknowledgements & snoozes, plays a subtle
 * optional Web Audio chime, and provides a realistic on-demand test trigger.
 */

import { writable, derived, get } from 'svelte/store';
import { appState, completeReminder, reopenReminder, snoozeReminder } from './app.js';
import { now as clockNow } from './clock.js';
import { evaluateAlerts, formatClockTime } from '../data/reminders.js';
import { subscribePomodoro } from '../services/pomodoroEngine.js';
import { todayKey } from '../data/dates.js';
import { toast } from './toast.js';

const ACK_KEY = 'studyhub_alerts_ack_v1';

function readAck() {
  if (typeof localStorage === 'undefined') return { date: todayKey(), keys: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(ACK_KEY) || 'null');
    const today = todayKey();
    if (raw && raw.date === today && Array.isArray(raw.keys)) return raw;
    return { date: today, keys: [] };
  } catch {
    return { date: todayKey(), keys: [] };
  }
}

function writeAck(value) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ACK_KEY, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

const ackStore = writable(readAck());
const snoozedStore = writable({});
const dismissedBubbleKeys = writable(new Set());
const testAlertsStore = writable([]);
const timerStore = writable(null);
const liveTick = writable(Date.now());

/** Track which alert keys have already played a chime / OS notification in this session. */
const announcedKeys = new Set();

let initialized = false;
let stopPomodoro = null;
let quickTick = null;

/** Play a soft, pleasant two-note sine chime (no external audio assets). */
export function playAlertChime() {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [659.25, 880]; // E5 -> A5 calm interval
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.0001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.3);
    });
    setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {
    /* autoplay policy or unsupported audio context */
  }
}

function mirrorBrowserNotification(alert) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return; // in-app Dynamic Island handles visible tabs
  try {
    new window.Notification(alert.title, {
      body: alert.body || '',
      tag: alert.key,
    });
  } catch {
    /* ignore */
  }
}

/** Initialize alert watcher once (idempotent). */
export function initAlertEngine({ mirrorWeb = true } = {}) {
  if (initialized) return () => {};
  initialized = true;
  stopPomodoro = subscribePomodoro(({ state }) => timerStore.set(state));
  liveTick.set(Date.now());
  quickTick = setInterval(() => liveTick.set(Date.now()), 15_000);

  const unsub = liveAlerts.subscribe((list) => {
    const settings = get(appState).settings || {};
    for (const alert of list) {
      if (announcedKeys.has(alert.key)) continue;
      announcedKeys.add(alert.key);
      if (settings.notifySound) playAlertChime();
      if (mirrorWeb && !alert.isTest) mirrorBrowserNotification(alert);
    }
  });

  return () => {
    initialized = false;
    unsub();
    stopPomodoro?.();
    clearInterval(quickTick);
  };
}

/** All currently active alerts (used by Reminders Drawer & Inbox badge). */
export const allActiveAlerts = derived(
  [appState, clockNow, liveTick, timerStore, ackStore, snoozedStore, testAlertsStore],
  ([$state, $clock, $tick, $timer, $ack, $snoozed, $tests]) => {
    const nowMs = Math.max($clock, $tick);
    const today = todayKey(new Date(nowMs));
    const keys = $ack.date === today ? $ack.keys : [];
    const s = $state.settings || {};
    const computed = evaluateAlerts($state, {
      now: new Date(nowMs),
      timer: $timer,
      prefs: {
        notifyReminders: s.notifyReminders !== false,
        notifySchedule: s.notifySchedule !== false,
        notifyHomework: s.notifyHomework !== false,
        notifyTimer: s.notifyTimer !== false,
      },
      acknowledged: keys,
      snoozedMap: $snoozed,
    });
    return [...$tests, ...computed];
  },
);

/** Alerts currently eligible to display in the top Dynamic Island bubble. */
export const liveAlerts = derived([allActiveAlerts, dismissedBubbleKeys], ([$all, $dismissed]) =>
  $all.filter((a) => !$dismissed.has(a.key)),
);

/** Drawer open state (accessible globally from Shell, Bubble, Palette). */
export const remindersDrawerOpen = writable(false);

export function openRemindersDrawer() {
  remindersDrawerOpen.set(true);
}

export function closeRemindersDrawer() {
  remindersDrawerOpen.set(false);
}

export function toggleRemindersDrawer() {
  remindersDrawerOpen.update((v) => !v);
}

function recordAck(key) {
  const today = todayKey();
  ackStore.update((prev) => {
    const base = prev.date === today ? prev.keys : [];
    if (base.includes(key)) return prev;
    const next = { date: today, keys: [...base.slice(-99), key] };
    writeAck(next);
    return next;
  });
}

/** Mark an alert done: completes custom reminders (with Undo) or acknowledges schedule/timer alerts. */
export function resolveAlertDone(alert) {
  if (!alert) return;
  if (alert.isTest) {
    testAlertsStore.update((list) => list.filter((a) => a.key !== alert.key));
    return;
  }
  if (alert.reminderId) {
    const before = (get(appState).reminders || []).find((r) => r.id === alert.reminderId);
    completeReminder(alert.reminderId);
    if (before && before.repeat === 'none') {
      toast('Erinnerung erledigt', {
        action: { label: 'Rückgängig', fn: () => reopenReminder(before.id) },
      });
    }
    return;
  }
  recordAck(alert.key);
}

/** Snooze an alert for N minutes (persisted for custom reminders, session-timed for schedule/homework). */
export function snoozeAlert(alert, minutes = 10) {
  if (!alert) return;
  const mins = Math.max(1, Number(minutes) || 10);
  const until = Date.now() + mins * 60_000;
  if (alert.isTest) {
    testAlertsStore.update((list) => list.filter((a) => a.key !== alert.key));
    toast(`Vorschau geschlummert (${mins} Min)`);
    return;
  }
  if (alert.reminderId) {
    snoozeReminder(alert.reminderId, mins);
    toast(`Erinnere wieder um ${formatClockTime(until)}`);
    return;
  }
  snoozedStore.update((map) => ({ ...map, [alert.key]: until }));
  toast(`Schlummert bis ${formatClockTime(until)}`);
}

/** Temporarily fold an alert out of the top bubble without completing a custom reminder. */
export function dismissAlertBubble(alert) {
  if (!alert) return;
  if (alert.isTest) {
    testAlertsStore.update((list) => list.filter((a) => a.key !== alert.key));
    return;
  }
  if (alert.reminderId) {
    dismissedBubbleKeys.update((set) => {
      const next = new Set(set);
      next.add(alert.key);
      return next;
    });
  } else {
    recordAck(alert.key);
  }
}

/** Trigger a realistic Dynamic Island call-reminder preview on demand. */
export function triggerTestAlert(custom = {}) {
  const now = new Date();
  const key = `test:${Date.now()}`;
  const sample = {
    key,
    isTest: true,
    source: 'reminder',
    category: 'call',
    icon: 'phone',
    kicker: `Anruf · ${formatClockTime(now)}`,
    title: custom.title || 'Herr Keller anrufen',
    body: custom.body || 'Rückruf wegen Show-Technik & Ablauf',
    timeLabel: formatClockTime(now),
    tone: 'call',
    autoHideMs: 14000,
    priority: 0,
  };
  testAlertsStore.update((list) => [sample, ...list.slice(0, 2)]);
  if (get(appState).settings?.notifySound) playAlertChime();
  return sample;
}
