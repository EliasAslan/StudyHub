import { writable } from 'svelte/store';

export const toasts = writable([]);
let seq = 0;
let paused = false;

/** @type {Map<number, { timer: ReturnType<typeof setTimeout> | null, remaining: number, startedAt: number }>} */
const timers = new Map();

function startTimer(id, duration) {
  const entry = { timer: null, remaining: duration, startedAt: Date.now() };
  if (!paused && duration > 0) {
    entry.timer = setTimeout(() => dismissToast(id), duration);
  }
  timers.set(id, entry);
}

/**
 * Pause auto-dismiss timers while hovering or focusing the toast stack.
 */
export function pauseToasts() {
  if (paused) return;
  paused = true;
  const now = Date.now();
  for (const entry of timers.values()) {
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
      entry.remaining = Math.max(800, entry.remaining - (now - entry.startedAt));
    }
  }
}

/**
 * Resume auto-dismiss timers with their remaining duration.
 */
export function resumeToasts() {
  if (!paused) return;
  paused = false;
  const now = Date.now();
  for (const [id, entry] of timers.entries()) {
    if (!entry.timer && entry.remaining > 0) {
      entry.startedAt = now;
      entry.timer = setTimeout(() => dismissToast(id), entry.remaining);
    }
  }
}

/**
 * @param {string} message
 * @param {{action?: {label:string, fn:Function}, duration?: number}} opts
 */
export function toast(message, opts = {}) {
  const id = ++seq;
  const duration = opts.duration ?? (opts.action ? 6500 : 3800);
  const entry = {
    id,
    message,
    action: opts.action || null,
    duration,
  };
  toasts.update((list) => [...list, entry]);
  if (duration > 0) {
    startTimer(id, duration);
  }
  return id;
}

export function dismissToast(id) {
  const entry = timers.get(id);
  if (entry?.timer) clearTimeout(entry.timer);
  timers.delete(id);
  toasts.update((list) => list.filter((t) => t.id !== id));
}
