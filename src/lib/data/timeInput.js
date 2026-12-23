/**
 * Times typed by hand, always 24 hours: "8", "830", "8.30", "8:30", "08:30"
 * and "14 Uhr" all work. The browser's own time field follows the language of
 * the browser, so an English one asked Swiss students for AM and PM.
 */

const pad = (n) => String(n).padStart(2, '0');

/** 'HH:MM', '' for an empty field, or null when it is not a time. */
export function parseTimeInput(text) {
  const value = String(text ?? '').trim().toLowerCase().replace(/\s*(uhr|h)\s*$/, '');
  if (!value) return '';
  const m = /^(\d{1,2})(?:\s*[:.,h ]\s*(\d{1,2}))?$/.exec(value) || /^(\d{1,2})(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

/** One step up or down on the grid of `step` minutes; stays within the day. */
export function stepTime(value, direction, step = 15) {
  const time = parseTimeInput(value);
  const base = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : 8 * 60;
  if (!time) return `${pad(Math.floor(base / 60))}:${pad(base % 60)}`;
  const grid = direction > 0 ? Math.floor(base / step) * step + step : Math.ceil(base / step) * step - step;
  const next = Math.max(0, Math.min(24 * 60 - step, grid));
  return `${pad(Math.floor(next / 60))}:${pad(next % 60)}`;
}
