/**
 * Mirror diff: Study Hub is the source, the external calendar a copy.
 * Pure. `mapping` is {uid: {remoteId, hash}} from earlier pushes.
 */

/** Content hash of what the remote event shows (FNV-1a, hex). */
export function eventHash(ev) {
  const text = [ev.summary, ev.description, ev.date, ev.allDay ? 'D' : `${ev.startMin}-${ev.endMin}`].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * What to do: create new events, update changed ones, remove events that
 * left the range or were deleted in Study Hub. Unchanged ones are skipped.
 */
export function planPush(events, mapping = {}) {
  const create = [];
  const update = [];
  const keep = [];
  const seen = new Set();
  for (const ev of events) {
    seen.add(ev.uid);
    const hash = eventHash(ev);
    const known = mapping[ev.uid];
    if (!known?.remoteId) create.push({ ev, hash });
    else if (known.hash !== hash) update.push({ ev, hash, remoteId: known.remoteId });
    else keep.push(ev.uid);
  }
  const remove = Object.entries(mapping)
    .filter(([uid, m]) => !seen.has(uid) && m?.remoteId)
    .map(([uid, m]) => ({ uid, remoteId: m.remoteId }));
  return { create, update, remove, keep };
}

/**
 * Google event ids: 5–1024 chars of base32hex (a–v, 0–9). A stable id per
 * uid lets a re-push find its own event even without the local mapping.
 */
export function googleEventId(uid) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < uid.length; i++) {
    const c = uid.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `sh${a.toString(32)}${b.toString(32)}${uid.length.toString(32)}`.toLowerCase();
}

/**
 * Merge timed events from providers into per-date blocks for the planner.
 * Each block keeps the event's fields (title, id, provider …) so a click can
 * open and edit the original; `startIso`/`endIso` are the whole event.
 */
export function busyByDate(ranges, dateKeyOf) {
  const out = {};
  for (const r of ranges || []) {
    const start = new Date(r.start);
    const end = new Date(r.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) continue;
    const { start: startIso, end: endIso, ...rest } = r;
    // Split at midnight so each day gets its own block.
    let cursor = new Date(start);
    while (cursor < end) {
      const dayEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
      const segEnd = end < dayEnd ? end : dayEnd;
      const key = dateKeyOf(cursor);
      const s = cursor.getHours() * 60 + cursor.getMinutes();
      const e = segEnd.getTime() === dayEnd.getTime() ? 24 * 60 : segEnd.getHours() * 60 + segEnd.getMinutes();
      if (e > s) (out[key] ||= []).push({ ...rest, start: s, end: e, source: r.source || '', startIso, endIso });
      cursor = segEnd;
    }
  }
  return out;
}

/** All-day events per date (`date` inclusive, `endDate` exclusive). */
export function allDayByDate(events, addDaysFn) {
  const out = {};
  for (const ev of events || []) {
    if (!ev?.date) continue;
    const last = ev.endDate && ev.endDate > ev.date ? ev.endDate : addDaysFn(ev.date, 1);
    let key = ev.date;
    for (let i = 0; key < last && i < 62; i++, key = addDaysFn(key, 1)) (out[key] ||= []).push(ev);
  }
  return out;
}

/** Local date key and minutes of a remote start/end, as Study Hub stores them. */
export function remoteTimes({ start, end, allDay, date }, dateKeyOf) {
  if (allDay) return { date: date || String(start).slice(0, 10), startMin: null, endMin: null, allDay: true };
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime())) return null;
  const startMin = s.getHours() * 60 + s.getMinutes();
  let endMin = Number.isNaN(e.getTime()) ? startMin + 30 : e.getHours() * 60 + e.getMinutes();
  if (!Number.isNaN(e.getTime()) && dateKeyOf(e) !== dateKeyOf(s)) endMin = 24 * 60 - 1;
  return { date: dateKeyOf(s), startMin, endMin: Math.max(endMin, startMin + 5), allDay: false };
}

/** What Study Hub pushed for an event, to notice later edits in the other calendar. */
export function pushedShape(ev) {
  return { summary: ev.summary, date: ev.date, startMin: ev.allDay ? null : ev.startMin, endMin: ev.allDay ? null : ev.endMin, allDay: !!ev.allDay };
}

const PREFIX = { session: 'Lernen: ', exam: 'Prüfung: ', homework: 'Fällig: ' };

export function parseUid(uid) {
  const m = /^(session|exam|homework)-(.+)@studyhub$/.exec(uid || '');
  return m ? { kind: m[1], id: m[2] } : null;
}

function hhmm(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Turn a remote change of a mirrored event into a patch for the Study Hub item. */
export function patchFromRemote(kind, remote, pushed) {
  const patch = {};
  const title = (remote.summary || '').trim();
  if (title && title !== pushed?.summary) {
    const p = PREFIX[kind];
    const clean = title.startsWith(p) ? title.slice(p.length).trim() : title;
    if (clean) patch.title = clean;
  }
  const moved = !pushed || remote.date !== pushed.date || remote.allDay !== pushed.allDay || remote.startMin !== pushed.startMin || remote.endMin !== pushed.endMin;
  if (moved) {
    if (kind === 'session') {
      patch.date = remote.date;
      patch.start = remote.allDay ? '' : hhmm(remote.startMin);
      if (!remote.allDay) patch.minutes = Math.max(5, remote.endMin - remote.startMin);
    } else if (kind === 'exam') {
      patch.date = remote.date;
      patch.time = remote.allDay ? '' : hhmm(remote.startMin);
      if (!remote.allDay) patch.durationMinutes = Math.max(5, remote.endMin - remote.startMin);
    } else if (kind === 'homework') {
      if (remote.date !== pushed?.date) patch.dueDate = remote.date;
    }
  }
  return patch;
}

/**
 * Changes made in the external calendar to events Study Hub mirrored there.
 * `remote` maps remoteId → {cancelled, summary, date, startMin, endMin, allDay};
 * a remoteId missing from it is unknown (left alone). A Study Hub edit that
 * is not pushed yet wins over the remote change.
 */
export function planPull(events, mapping = {}, remote = {}) {
  const local = new Map((events || []).map((ev) => [ev.uid, ev]));
  const deletes = [];
  const updates = [];
  for (const [uid, m] of Object.entries(mapping)) {
    const r = m?.remoteId ? remote[m.remoteId] : undefined;
    const ref = parseUid(uid);
    const ev = local.get(uid);
    if (!r || !ref || !ev) continue;
    if (eventHash(ev) !== m.hash) continue; // local edit pending: Study Hub wins
    if (r.cancelled) {
      deletes.push({ uid, ...ref });
      continue;
    }
    // Older mappings lack `pushed`; an unchanged hash means it matches Study Hub.
    const patch = patchFromRemote(ref.kind, r, m.pushed || pushedShape(ev));
    if (Object.keys(patch).length) updates.push({ uid, ...ref, patch });
  }
  return { deletes, updates };
}
