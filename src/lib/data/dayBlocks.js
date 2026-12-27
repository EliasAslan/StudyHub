/**
 * What a day looks like in a time grid: lessons in the back, everything else in
 * front, side by side only where entries really overlap. Pure; used by the
 * desktop timeline and the phone's week grid.
 */
import { toMinutes, formatMinutes, lessonsOnDate, freeDayFor } from './planning.js';
import { lessonLabel } from './schedule.js';
import { sessionCategory, sessionName } from './appointments.js';

/** The entries of one day, before they are placed. */
export function dayModel(key, state) {
  return {
    key,
    exams: (state.exams || []).filter((e) => e.date === key),
    due: (state.homework || []).filter((h) => !h.done && h.dueDate === key),
    lessons: lessonsOnDate(state, key),
    freeDay: freeDayFor(state.settings, key),
  };
}

/**
 * Give overlapping blocks lanes. Blocks that touch through a chain of overlaps
 * form a group and share its width; one busy hour never narrows the whole day.
 */
export function assignLanes(blocks) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const out = [];
  let group = [];
  let lanes = [];
  let groupEnd = -1;
  const flush = () => {
    for (const b of group) out.push({ ...b, lanes: lanes.length });
    group = [];
    lanes = [];
  };
  for (const b of sorted) {
    if (group.length && b.start >= groupEnd) flush();
    if (!group.length) groupEnd = b.end;
    let lane = lanes.findIndex((end) => end <= b.start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = b.end;
    groupEnd = Math.max(groupEnd, b.end);
    group.push({ ...b, lane });
  }
  flush();
  return out;
}

export function dayBlocks(day, state, categories = {}) {
  const lessons = [];
  if (categories.lessons !== false) {
    for (const l of day.lessons || []) {
      const start = toMinutes(l.start);
      const end = toMinutes(l.end);
      if (start == null || end == null || end <= start) continue;
      lessons.push({
        kind: 'lesson',
        id: `l-${l.id}`,
        start,
        end,
        title: lessonLabel(state, l),
        sub: [l.room, l.teacher].filter(Boolean).join(' · '),
        item: l,
        lane: 0,
        lanes: 1,
      });
    }
  }

  const front = [];
  if (categories.exams !== false) {
    for (const ex of day.exams || []) {
      const start = toMinutes(ex.time);
      if (start == null) continue;
      front.push({
        kind: 'exam',
        id: `e-${ex.id}`,
        rawId: ex.id,
        start,
        end: start + (Number(ex.durationMinutes) || 60),
        title: ex.title,
        sub: ex.room || '',
        item: ex,
      });
    }
  }
  if (categories.external !== false) {
    for (const [i, ext] of (state.externalBusy?.[day.key] || []).entries()) {
      front.push({
        kind: 'external',
        id: `ext-${day.key}-${ext.id || i}`,
        rawId: ext.id || `ext-${i}`,
        start: ext.start,
        end: ext.end,
        title: ext.title || 'Belegt',
        sub: ext.source || 'Google',
        item: ext,
      });
    }
  }
  for (const se of state.sessions || []) {
    if (se.date !== day.key || !se.start || se.status === 'skipped' || categories[sessionCategory(se)] === false) continue;
    const start = toMinutes(se.start);
    if (start == null) continue;
    const minutes = Number(se.minutes) || 30;
    front.push({
      kind: 'session',
      id: `s-${se.id}`,
      rawId: se.id,
      start,
      end: start + minutes,
      title: sessionName(se),
      sub: formatMinutes(minutes),
      item: se,
    });
  }

  return [
    ...lessons,
    ...assignLanes(front).map((b) => ({ ...b, onLesson: lessons.some((l) => l.start < b.end && l.end > b.start) })),
  ];
}
