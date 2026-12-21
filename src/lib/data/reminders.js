/**
 * Calendar reminders like Google Calendar shows them: minutes before the
 * start (whole-day events: before midnight of the day, so 900 is "the day
 * before at 09:00"). Pure helpers for labels and the editor.
 */

export const MAX_MINUTES = 40320; // Google's limit: 4 weeks

export const UNITS = [
  { value: 'minutes', label: 'Minuten', factor: 1 },
  { value: 'hours', label: 'Stunden', factor: 60 },
  { value: 'days', label: 'Tage', factor: 1440 },
  { value: 'weeks', label: 'Wochen', factor: 10080 },
];

export const METHODS = [
  { value: 'popup', label: 'Benachrichtigung' },
  { value: 'email', label: 'E-Mail' },
];

function hhmm(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function clamp(m) {
  return Math.max(0, Math.min(MAX_MINUTES, Math.round(Number(m) || 0)));
}

/** "1 Stunde vorher", "Am Vortag um 09:00" … */
export function reminderLabel(minutes, allDay = false) {
  const m = clamp(minutes);
  if (allDay) {
    const { days, time } = allDayParts(m);
    if (days === 0) return `Am selben Tag um ${time}`;
    if (days === 1) return `Am Vortag um ${time}`;
    if (days % 7 === 0) return `${days / 7} ${days === 7 ? 'Woche' : 'Wochen'} vorher um ${time}`;
    return `${days} Tage vorher um ${time}`;
  }
  if (m === 0) return 'Zu Beginn';
  const { amount, unit } = timedParts(m);
  const names = {
    minutes: ['Minute', 'Minuten'],
    hours: ['Stunde', 'Stunden'],
    days: ['Tag', 'Tage'],
    weeks: ['Woche', 'Wochen'],
  }[unit];
  return `${amount} ${amount === 1 ? names[0] : names[1]} vorher`;
}

/** Largest unit that divides the minutes evenly. */
export function timedParts(minutes) {
  const m = clamp(minutes);
  for (const u of [...UNITS].reverse()) {
    if (m && m % u.factor === 0) return { amount: m / u.factor, unit: u.value };
  }
  return { amount: m, unit: 'minutes' };
}

export function fromTimedParts(amount, unit) {
  const f = UNITS.find((u) => u.value === unit)?.factor || 1;
  return clamp(Math.max(0, Number(amount) || 0) * f);
}

/** Whole-day reminder as days before and a time of day. */
export function allDayParts(minutes) {
  const m = clamp(minutes);
  const days = Math.ceil(m / 1440);
  return { days, time: hhmm(days * 1440 - m) };
}

export function fromAllDayParts(days, time) {
  const [h, mi] = String(time || '09:00').split(':').map(Number);
  const tod = (Number(h) || 0) * 60 + (Number(mi) || 0);
  return clamp(Math.max(0, Number(days) || 0) * 1440 - tod);
}

/** Quick choices, like Google's dropdown. */
export const TIMED_PRESETS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
export const ALLDAY_PRESETS = [900, 360, 2340, 9540];

/**
 * Options for the reminder of mirrored Study Hub entries per kind:
 * 'default' (the calendar's own), 'none', or minutes.
 */
export function mirrorReminderOptions(kindKey) {
  const base = [
    { value: 'default', label: 'Wie im Kalender eingestellt' },
    { value: 'none', label: 'Keine Erinnerung' },
  ];
  if (kindKey === 'homework') return [...base, ...ALLDAY_PRESETS.map((m) => ({ value: m, label: reminderLabel(m, true) }))];
  const list = kindKey === 'exams' ? [30, 60, 120, 1440, 2880, 10080] : [0, 5, 10, 15, 30, 60];
  return [...base, ...list.map((m) => ({ value: m, label: reminderLabel(m) }))];
}

/** Short text of an event's reminders for the dialog and tooltips. */
export function remindersText(reminders, defaults = [], allDay = false) {
  const list = reminders?.useDefault ? defaults : reminders?.overrides || [];
  if (!list.length) return 'Keine Erinnerung';
  return list.map((r) => `${reminderLabel(r.minutes, allDay)}${r.method === 'email' ? ' (E-Mail)' : ''}`).join(', ');
}
