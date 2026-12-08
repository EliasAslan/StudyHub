/**
 * Calendar events for other apps: study sessions, exams, due homework and
 * (optionally) lessons. `buildEvents` returns plain structured events used
 * by both the .ics export and the Google/Outlook mirror. UIDs are stable per
 * item so a second import or push updates instead of duplicating.
 */

import { addDays, todayKey, parseDateKey } from '../data/dates.js';
import { toMinutes } from '../data/planning.js';
import { lessonLabel } from '../data/schedule.js';
import { lessonsForDate } from '../data/timetable.js';

const PRODID = '-//Study Hub//Kalender//DE';

/** Escape text per RFC 5545 §3.3.11. */
export function icsEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');
}

/** Fold lines longer than 75 characters (RFC 5545 §3.1). */
export function foldLine(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  let rest = line.slice(75);
  while (rest.length) {
    parts.push(' ' + rest.slice(0, 74));
    rest = rest.slice(74);
  }
  return parts.join('\r\n');
}

function compactDate(key) {
  return key.replace(/-/g, '');
}

function hhmm(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}`;
}

/** Local floating time: 20261207T140000 (the device's local time). */
function localDateTime(key, minutes) {
  return `${compactDate(key)}T${hhmm(minutes)}00`;
}

function utcStamp(ms = Date.now()) {
  return new Date(Number(ms) || Date.now()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** The real instant of a local date + minutes, for APIs that want UTC. */
export function toInstant(key, minutes) {
  const d = parseDateKey(key);
  d.setHours(0, minutes, 0, 0);
  return d;
}

/**
 * Structured events in [from, to] (date keys, inclusive).
 * Each: {uid, kind, summary, description, date, startMin, endMin, allDay, updatedAt, categories}.
 */
export function buildEvents(state, { from = todayKey(), to = addDays(todayKey(), 60), include = {} } = {}) {
  const want = { sessions: true, exams: true, homework: true, lessons: false, ...include };
  const inRange = (key) => !!key && key >= from && key <= to;
  const modules = new Map((state?.modules || []).map((m) => [m.id, m]));
  const moduleName = (id) => {
    const m = modules.get(id);
    return m ? m.code || m.title : '';
  };
  const timed = (base, date, start, minutes) => ({
    ...base,
    date,
    startMin: start,
    endMin: Math.min(24 * 60 - 1, start + minutes),
    allDay: false,
  });
  const allDay = (base, date) => ({ ...base, date, startMin: null, endMin: null, allDay: true });
  const events = [];

  if (want.sessions) {
    for (const s of state?.sessions || []) {
      if (!inRange(s.date) || s.status === 'skipped') continue;
      const base = {
        uid: `session-${s.id}@studyhub`,
        kind: 'session',
        summary: `Lernen: ${s.title || 'Lernzeit'}`,
        description: moduleName(s.moduleId),
        updatedAt: s.updatedAt,
        categories: 'Study Hub',
      };
      const start = toMinutes(s.start);
      events.push(start == null ? allDay(base, s.date) : timed(base, s.date, start, Number(s.minutes) || 30));
    }
  }
  if (want.exams) {
    for (const e of state?.exams || []) {
      if (!inRange(e.date)) continue;
      const base = {
        uid: `exam-${e.id}@studyhub`,
        kind: 'exam',
        summary: `Prüfung: ${e.title}`,
        description: moduleName(e.moduleId),
        updatedAt: e.updatedAt,
        categories: 'Prüfung',
      };
      const start = toMinutes(e.time);
      events.push(start == null ? allDay(base, e.date) : timed(base, e.date, start, Number(e.durationMinutes) || 60));
    }
  }
  if (want.homework) {
    for (const h of state?.homework || []) {
      if (h.done || !inRange(h.dueDate)) continue;
      events.push(
        allDay(
          {
            uid: `homework-${h.id}@studyhub`,
            kind: 'homework',
            summary: `Fällig: ${h.title}`,
            description: moduleName(h.moduleId),
            updatedAt: h.updatedAt,
            categories: 'Hausaufgabe',
          },
          h.dueDate,
        ),
      );
    }
  }
  if (want.lessons) {
    // One event per date (free days respected) instead of an RRULE.
    for (let key = from; key <= to; key = addDays(key, 1)) {
      const dow = parseDateKey(key).getDay() || 7;
      if ((state?.settings?.freeDays || []).some((r) => key >= r.from && key <= r.to)) continue;
      for (const l of lessonsForDate(state, key)) {
        if (Number(l.dayOfWeek) !== dow) continue;
        const s = toMinutes(l.start);
        const e = toMinutes(l.end);
        if (s == null || e == null || e <= s) continue;
        events.push(
          timed(
            {
              uid: `lesson-${l.id}-${compactDate(key)}@studyhub`,
              kind: 'lesson',
              summary: lessonLabel(state, l),
              description: [l.teacher, l.room].filter(Boolean).join(' · '),
              updatedAt: l.updatedAt,
              categories: 'Unterricht',
            },
            key,
            s,
            e - s,
          ),
        );
      }
    }
  }
  return events;
}

function eventLines(ev) {
  const lines = ['BEGIN:VEVENT', `UID:${ev.uid}`, `DTSTAMP:${utcStamp(ev.updatedAt)}`];
  if (ev.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(ev.date)}`, `DTEND;VALUE=DATE:${compactDate(addDays(ev.date, 1))}`);
  } else {
    lines.push(`DTSTART:${localDateTime(ev.date, ev.startMin)}`, `DTEND:${localDateTime(ev.date, ev.endMin)}`);
  }
  lines.push(`SUMMARY:${icsEscape(ev.summary)}`);
  if (ev.description) lines.push(`DESCRIPTION:${icsEscape(ev.description)}`);
  if (ev.categories) lines.push(`CATEGORIES:${icsEscape(ev.categories)}`);
  lines.push('END:VEVENT');
  return lines;
}

export function buildIcs(state, options = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${PRODID}`, 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Study Hub'];
  for (const ev of buildEvents(state, options)) lines.push(...eventLines(ev));
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function downloadIcs(state, options = {}) {
  const text = buildIcs(state, options);
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `studyhub-${options.from || todayKey()}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return text;
}
