/**
 * Pure reminder parsing, formatting, recurrence, and unified 4-category alert
 * scheduling. Zero DOM dependencies so both the main web/mobile app, the
 * desktop companion, and Node unit tests share one single source of truth.
 */

import { todayKey, addDays, formatDate, isValidDateKey } from './dates.js';
import { toMinutes, fromMinutes, lessonsOnDate, sessionsOnDate } from './planning.js';
import { lessonLabel } from './schedule.js';
import { STATUS } from '../services/pomodoro.js';

export const CATEGORY_META = Object.freeze({
  call: { id: 'call', label: 'Anruf', icon: 'phone' },
  personal: { id: 'personal', label: 'Erinnerung', icon: 'bell' },
  study: { id: 'study', label: 'Studium', icon: 'exams' },
});

export const SNOOZE_OPTIONS = Object.freeze([
  { minutes: 10, label: '+10 Min', short: '10m' },
  { minutes: 30, label: '+30 Min', short: '30m' },
  { minutes: 60, label: '1 Std', short: '1h' },
]);

const WEEKDAYS = [
  ['mo', 'montag', 1],
  ['di', 'dienstag', 2],
  ['mi', 'mittwoch', 3],
  ['do', 'donnerstag', 4],
  ['fr', 'freitag', 5],
  ['sa', 'samstag', 6],
  ['so', 'sonntag', 7],
];

const CALL_RE = /\b(anrufen|rückruf|rueckruf|telefon|telefonieren|call|phone|zurückrufen|zurueckrufen|kunde|kundin|nummer|kontaktieren)\b/i;
const STUDY_RE = /\b(lernen|prüfung|pruefung|test|üben|ueben|modul|hausaufgabe|abgabe|referat|vortrag|schule|vorlesung)\b/i;

/** Infer a clean semantic icon/category from natural German or English text. */
export function inferReminderCategory(text) {
  const value = String(text || '');
  if (CALL_RE.test(value)) return 'call';
  if (STUDY_RE.test(value)) return 'study';
  return 'personal';
}

export function formatClockTime(tsOrDate) {
  const d = tsOrDate instanceof Date ? tsOrDate : new Date(tsOrDate);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function isoDow(key) {
  const [y, m, d] = key.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 ? 7 : day;
}

function nextWeekday(today, dow) {
  const diff = (dow - isoDow(today) + 7) % 7 || 7;
  return addDays(today, diff);
}

function explicitDate(text, today) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?$/.exec(text);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
  let key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (!isValidDateKey(key)) return null;
  if (!m[3] && key < today) {
    year += 1;
    key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return isValidDateKey(key) ? key : null;
}

function combineDateTime(dateStr, hours, minutes) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, hours, minutes, 0, 0).getTime();
}

/**
 * Parse natural German/Swiss reminder capture:
 * - "Herr Keller anrufen 19:30"
 * - "Rückruf in 20 min"
 * - "Morgen 08:30 Unterlagen mitnehmen"
 * - "Heute Abend Show-Technik checken"
 */
export function parseReminderInput(input, now = new Date()) {
  const rawInput = String(input || '').trim();
  const category = inferReminderCategory(rawInput);
  const today = todayKey(now);
  const words = rawInput.split(/\s+/).filter(Boolean);
  const lower = () => words.map((w) => w.toLowerCase().replace(/[,;]$/, ''));
  const matched = [];
  const take = (start, count) => {
    matched.push(words.slice(start, start + count).join(' '));
    words.splice(start, count);
  };

  let dateStr = null;
  let hours = null;
  let minutes = null;
  let dueAt = null;
  let explicitTime = false;

  // 1. Relative offsets: "in 15 min", "in 20m", "in 1 std", "in 2 stunden", "in 1h"
  for (let i = 0; i < words.length; i++) {
    const w = lower();
    if (w[i] === 'in') {
      const compact = /^(\d{1,3})(min|m|h|std|stunden|stunde|minuten|minute)$/.exec(w[i + 1] || '');
      if (compact) {
        const n = Number(compact[1]);
        const isHours = /^(h|std|stunde)/.test(compact[2]);
        dueAt = now.getTime() + (isHours ? n * 60 : n) * 60_000;
        explicitTime = true;
        take(i, 2);
        break;
      }
      if (/^\d{1,3}$/.test(w[i + 1] || '') && /^(min|m|minuten|minute|h|std|stunden|stunde)$/.test(w[i + 2] || '')) {
        const n = Number(w[i + 1]);
        const isHours = /^(h|std|stunde)/.test(w[i + 2]);
        dueAt = now.getTime() + (isHours ? n * 60 : n) * 60_000;
        explicitTime = true;
        take(i, 3);
        break;
      }
    }
  }

  // 2. Named time-of-day phrases if no relative offset matched
  if (!dueAt) {
    for (let i = 0; i < words.length; i++) {
      const w = lower();
      if (w[i] === 'heute' && w[i + 1] === 'abend') {
        dateStr = today;
        hours = 19;
        minutes = 0;
        explicitTime = true;
        take(i, 2);
        break;
      }
      if (w[i] === 'morgen' && (w[i + 1] === 'früh' || w[i + 1] === 'frueh' || w[i + 1] === 'morgen')) {
        dateStr = addDays(today, 1);
        hours = 8;
        minutes = 30;
        explicitTime = true;
        take(i, 2);
        break;
      }
      if (w[i] === 'morgen' && w[i + 1] === 'abend') {
        dateStr = addDays(today, 1);
        hours = 19;
        minutes = 0;
        explicitTime = true;
        take(i, 2);
        break;
      }
    }
  }

  // 3. Explicit clock times ("19:30", "um 19:30", "19.30", "um 19 uhr") and dates
  if (!dueAt) {
    for (let i = 0; i < words.length; i++) {
      const w = lower()[i];

      // "um 19 uhr" or "19 uhr"
      if (hours === null && /^\d{1,2}$/.test(w) && lower()[i + 1] === 'uhr') {
        const h = Number(w);
        if (h >= 0 && h <= 23) {
          hours = h;
          minutes = 0;
          explicitTime = true;
          const prev = lower()[i - 1];
          const start = prev === 'um' ? i - 1 : i;
          take(start, i - start + 2);
          i = start - 1;
          continue;
        }
      }

      // "19:30" or "19:30h" or "19:30uhr" (allow "19.30" only when not a valid DD.MM. date or preceded by "um")
      const colonTime = /^([01]?\d|2[0-3]):([0-5]\d)(?:h|uhr)?$/.exec(w);
      if (hours === null && colonTime) {
        hours = Number(colonTime[1]);
        minutes = Number(colonTime[2]);
        explicitTime = true;
        const prev = lower()[i - 1];
        const start = prev === 'um' ? i - 1 : i;
        const nextIsUhr = lower()[i + 1] === 'uhr' ? 1 : 0;
        take(start, i - start + 1 + nextIsUhr);
        i = start - 1;
        continue;
      }

      // Single-word dates: heute, morgen, übermorgen, weekday, DD.MM.
      if (!dateStr) {
        let d = null;
        if (w === 'heute') d = today;
        else if (w === 'morgen') d = addDays(today, 1);
        else if (w === 'übermorgen' || w === 'uebermorgen') d = addDays(today, 2);
        else {
          const wd = WEEKDAYS.find(([short, long]) => w === short || w === long || w === `${short}.`);
          if (wd) d = nextWeekday(today, wd[2]);
          else d = explicitDate(w, today);
        }
        if (d) {
          dateStr = d;
          const prev = lower()[i - 1];
          const start = prev === 'am' || prev === 'bis' ? i - 1 : i;
          take(start, i - start + 1);
          i = start - 1;
          continue;
        }
      }
    }

    if (hours !== null) {
      const targetDate = dateStr || today;
      let candidate = combineDateTime(targetDate, hours, minutes);
      // If user typed only a clock time (e.g. "08:30") that already passed today, schedule for tomorrow.
      if (!dateStr && candidate <= now.getTime()) {
        candidate = combineDateTime(addDays(today, 1), hours, minutes);
      }
      dueAt = candidate;
    } else if (dateStr) {
      // Date without time: default to 09:00 on future days, or next full hour today.
      const defaultH = dateStr === today ? Math.min(22, now.getHours() + 1) : 9;
      dueAt = combineDateTime(dateStr, defaultH, 0);
      explicitTime = true;
    }
  }

  const title = words.join(' ').replace(/\s+/g, ' ').trim();
  const timeLabel = dueAt ? formatClockTime(dueAt) : '';
  const dateLabel = dueAt ? formatReminderWhen(dueAt, now) : '';
  return { title, dueAt, timeLabel, dateLabel, category, explicitTime, matched };
}

/** Effective trigger timestamp for a reminder (snoozedUntil overrides dueAt). */
export function nextReminderDue(reminder) {
  if (!reminder) return 0;
  return reminder.snoozedUntil && reminder.snoozedUntil > 0 ? reminder.snoozedUntil : reminder.dueAt;
}

/** Advance a daily or weekly recurring reminder strictly into the future. */
export function advanceRecurringReminder(reminder, nowMs = Date.now()) {
  if (!reminder || !reminder.repeat || reminder.repeat === 'none') return null;
  const stepDays = reminder.repeat === 'weekly' ? 7 : 1;
  const base = new Date(reminder.dueAt || nowMs);
  const next = new Date(base.getTime());
  do {
    next.setDate(next.getDate() + stepDays);
  } while (next.getTime() <= nowMs);
  return next.getTime();
}

/** Concise Swiss-German relative/absolute timestamp: "Jetzt", "In 12 Min", "Heute · 19:30", "Morgen · 09:00". */
export function formatReminderWhen(ts, now = new Date()) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.round((ts - now.getTime()) / 60_000);
  const clock = formatClockTime(d);
  if (diffMin <= 0 && diffMin >= -1) return 'Jetzt';
  if (diffMin < -1) {
    const ago = Math.abs(diffMin);
    if (ago < 60) return `Vor ${ago} Min`;
    const key = todayKey(d);
    if (key === todayKey(now)) return `Überfällig · ${clock}`;
    return `Überfällig · ${formatDate(key, 'short')}`;
  }
  if (diffMin > 0 && diffMin <= 59) return `In ${diffMin} Min`;
  const key = todayKey(d);
  const today = todayKey(now);
  if (key === today) return `Heute · ${clock}`;
  if (key === addDays(today, 1)) return `Morgen · ${clock}`;
  return `${formatDate(key, 'short')} · ${clock}`;
}

/** Smart one-tap time presets for quick reminder creation. */
export function quickTimePresets(now = new Date()) {
  const ms = now.getTime();
  const today = todayKey(now);
  const presets = [
    { id: '15m', label: '+15 Min', dueAt: ms + 15 * 60_000 },
    { id: '30m', label: '+30 Min', dueAt: ms + 30 * 60_000 },
    { id: '1h', label: '+1 Std', dueAt: ms + 60 * 60_000 },
  ];
  const minOfDay = now.getHours() * 60 + now.getMinutes();
  if (minOfDay < 18 * 60 + 45) {
    presets.push({ id: 'eve', label: 'Heute 19:00', dueAt: combineDateTime(today, 19, 0) });
  } else if (minOfDay < 20 * 60 + 45) {
    presets.push({ id: 'late', label: 'Heute 21:00', dueAt: combineDateTime(today, 21, 0) });
  }
  presets.push({ id: 'tmrw', label: 'Morgen 09:00', dueAt: combineDateTime(addDays(today, 1), 9, 0) });
  return presets;
}

function linkTitle(state, link) {
  if (!link) return '';
  const list = link.kind === 'homework' ? state?.homework : link.kind === 'exam' ? state?.exams : state?.sessions;
  const item = (list || []).find((x) => x.id === link.id);
  return item?.title || (link.kind === 'session' ? 'Lernzeit' : '');
}

/**
 * Evaluate ALL four confirmed alert sources into a clean prioritized list:
 *   1. Custom personal reminders (calls, messages, tasks)
 *   2. Focus timer round / break completion
 *   3. Upcoming classes (5 min), planned study sessions (5 min), and exams (30 min before / evening prior 18:00)
 *   4. Due-today or overdue homework nudges (once per day from 08:30)
 */
export function evaluateAlerts(
  state,
  {
    now = new Date(),
    timer = null,
    prefs = {},
    acknowledged = [],
    snoozedMap = {},
  } = {},
) {
  const out = [];
  const ack = new Set(acknowledged);
  const nowMs = now.getTime();
  const today = todayKey(now);
  const minute = now.getHours() * 60 + now.getMinutes();

  const isSuppressed = (key) => {
    if (ack.has(key)) return true;
    const until = snoozedMap[key];
    return typeof until === 'number' && until > nowMs;
  };

  // 1. Custom personal reminders
  if (prefs.notifyReminders !== false) {
    const dueCustom = (state?.reminders || [])
      .filter((r) => !r.done && nextReminderDue(r) <= nowMs)
      .sort((a, b) => nextReminderDue(a) - nextReminderDue(b));

    for (const r of dueCustom) {
      const triggerAt = nextReminderDue(r);
      const key = `reminder:${r.id}:${triggerAt}`;
      if (isSuppressed(key)) continue;
      const meta = CATEGORY_META[r.category] || CATEGORY_META.personal;
      out.push({
        key,
        source: 'reminder',
        category: r.category,
        icon: meta.icon,
        kicker: `${meta.label} · ${formatClockTime(triggerAt)}`,
        title: r.title || 'Erinnerung',
        body: r.note || (r.repeat !== 'none' ? (r.repeat === 'daily' ? 'Tägliche Erinnerung' : 'Wöchentliche Erinnerung') : 'Fällige Erinnerung'),
        timeLabel: formatClockTime(triggerAt),
        tone: r.category === 'call' ? 'call' : 'accent',
        reminderId: r.id,
        linkRoute: null,
        autoHideMs: 14000,
        priority: 1,
      });
    }
  }

  // 2. Focus timer completion
  if (prefs.notifyTimer !== false && timer) {
    if (timer.status === STATUS.workDone || timer.status === STATUS.breakDone) {
      const key = `timer:${timer.status}:${timer.endsAt || timer.updatedAt || timer.completedRounds || 0}`;
      if (!isSuppressed(key)) {
        const linked = linkTitle(state, timer.link);
        const isWork = timer.status === STATUS.workDone;
        out.push({
          key,
          source: 'timer',
          category: 'study',
          icon: 'focus',
          kicker: `Fokus-Timer · ${formatClockTime(now)}`,
          title: isWork ? 'Fokusrunde geschafft' : 'Pause vorbei',
          body: isWork ? (linked ? `${linked} — bereit für eine Pause?` : 'Zeit für eine kurze Pause.') : 'Bereit für die nächste Fokusrunde?',
          timeLabel: formatClockTime(now),
          tone: 'ok',
          linkRoute: '/focus',
          autoHideMs: 12000,
          priority: 2,
        });
      }
    }
  }

  // 3. Upcoming classes, planned study sessions & exams
  if (prefs.notifySchedule !== false) {
    // Planned study sessions (0..5 min before start)
    for (const s of sessionsOnDate(state, today)) {
      if (s.status !== 'planned' || !s.start) continue;
      const start = toMinutes(s.start);
      const diff = start - minute;
      const key = `session:${s.id}:${s.date}:${s.start}`;
      if (diff <= 5 && diff >= 0 && !isSuppressed(key)) {
        out.push({
          key,
          source: 'session',
          category: 'study',
          icon: 'plan',
          kicker: `Lernzeit · ${s.start}`,
          title: diff === 0 ? 'Lernzeit beginnt jetzt' : `Lernzeit in ${diff} Min`,
          body: `${s.title || 'Geplante Lernzeit'}${s.minutes ? ` (${s.minutes} Min)` : ''}`,
          timeLabel: s.start,
          tone: 'accent',
          linkRoute: '/calendar',
          autoHideMs: 10000,
          priority: 3,
        });
      }
    }

    // Upcoming lessons (1..5 min before start)
    for (const l of lessonsOnDate(state, today)) {
      if (!l.start) continue;
      const start = toMinutes(l.start);
      const diff = start - minute;
      const key = `lesson:${l.id}:${today}:${l.start}`;
      if (diff <= 5 && diff >= 0 && !isSuppressed(key)) {
        const label = lessonLabel(state, l);
        out.push({
          key,
          source: 'lesson',
          category: 'study',
          icon: 'calendar',
          kicker: `Stundenplan · ${l.start}`,
          title: diff === 0 ? `${label} beginnt` : `${label} in ${diff} Min`,
          body: l.room ? `Zimmer ${l.room} · bis ${l.end}` : `Unterricht bis ${l.end}`,
          timeLabel: l.start,
          tone: 'schedule',
          linkRoute: '/calendar',
          autoHideMs: 9000,
          priority: 3,
        });
      }
    }

    // Exams today (within 30 min) and tomorrow (from 18:00)
    const tomorrowKey = addDays(today, 1);
    for (const e of state?.exams || []) {
      if (e.date === today && e.time) {
        const start = toMinutes(e.time);
        const diff = start - minute;
        const key = `exam-today:${e.id}:${e.date}:${e.time}`;
        if (diff <= 30 && diff >= 0 && !isSuppressed(key)) {
          out.push({
            key,
            source: 'exam',
            category: 'study',
            icon: 'exams',
            kicker: `Prüfung · ${e.time}`,
            title: diff === 0 ? `Prüfung jetzt: ${e.title}` : `Prüfung in ${diff} Min`,
            body: e.title || 'Prüfung',
            timeLabel: e.time,
            tone: 'warn',
            linkRoute: '/exams',
            autoHideMs: 12000,
            priority: 2,
          });
        }
      }
      if (minute >= 18 * 60 && e.date === tomorrowKey) {
        const key = `exam:${e.id}:${e.date}`;
        if (!isSuppressed(key)) {
          out.push({
            key,
            source: 'exam',
            category: 'study',
            icon: 'exams',
            kicker: `Prüfung morgen${e.time ? ` · ${e.time}` : ''}`,
            title: e.title || 'Prüfung morgen',
            body: e.time ? `Beginnt morgen um ${e.time}` : 'Steht morgen im Kalender',
            timeLabel: e.time || 'Morgen',
            tone: 'warn',
            linkRoute: '/exams',
            autoHideMs: 10000,
            priority: 3,
          });
        }
      }
    }
  }

  // 4. Due-today or overdue homework nudge (calm single daily summary from 08:30)
  if (prefs.notifyHomework !== false && minute >= 8 * 60 + 30) {
    const urgent = (state?.homework || [])
      .filter((h) => !h.done && h.dueDate && h.dueDate <= today)
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : (b.important ? 1 : 0) - (a.important ? 1 : 0)));
    if (urgent.length) {
      const key = `hw-nudge:${today}`;
      if (!isSuppressed(key)) {
        const overdueCount = urgent.filter((h) => h.dueDate < today).length;
        const todayCount = urgent.length - overdueCount;
        const heading =
          overdueCount > 0 && todayCount > 0
            ? `${overdueCount} überfällig · ${todayCount} heute fällig`
            : overdueCount > 0
              ? overdueCount === 1 ? '1 Aufgabe überfällig' : `${overdueCount} Aufgaben überfällig`
              : todayCount === 1 ? '1 Aufgabe heute fällig' : `${todayCount} Aufgaben heute fällig`;
        const preview = urgent.slice(0, 2).map((h) => h.title).join(', ') + (urgent.length > 2 ? ` +${urgent.length - 2}` : '');
        out.push({
          key,
          source: 'homework',
          category: 'study',
          icon: 'homework',
          kicker: `Aufgaben · ${formatClockTime(now)}`,
          title: heading,
          body: preview,
          timeLabel: 'Heute',
          tone: overdueCount > 0 ? 'warn' : 'accent',
          linkRoute: '/homework',
          autoHideMs: 9000,
          priority: 4,
        });
      }
    }
  }

  return out.sort((a, b) => a.priority - b.priority);
}
