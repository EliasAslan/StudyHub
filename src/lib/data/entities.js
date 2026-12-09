/**
 * Entity defaults and idempotent normalizers.
 * Pure and DOM-free so Node tests can import them.
 */

import { normalizeRecurrence } from './recurrence.js';

export const SCHEMA_VERSION = 1;

export const NOTE_TYPES = ['note', 'mistake', 'question', 'summary'];
export const LINK_KINDS = ['teams', 'onenote', 'website', 'youtube', 'custom'];
export const REMINDER_CATEGORIES = ['personal', 'call', 'study'];
export const REMINDER_REPEATS = ['none', 'daily', 'weekly'];

export const LINK_KIND_COLORS = {
  teams: '#6264a7',
  onenote: '#7719aa',
  website: '#2563eb',
  youtube: '#ff0000',
  custom: '#4f46e5',
};

/** macOS-like palette for programme, module and link colours. */
export const COLOR_PRESETS = [
  { value: '#2c2c2e', label: 'Graphit' },
  { value: '#0066d6', label: 'Blau' },
  { value: '#4f46e5', label: 'Indigo' },
  { value: '#8a3ec9', label: 'Lila' },
  { value: '#c22e72', label: 'Pink' },
  { value: '#d12f26', label: 'Rot' },
  { value: '#c05300', label: 'Orange' },
  { value: '#1d7f3e', label: 'Grün' },
  { value: '#0f766e', label: 'Teal' },
];

export function defaultLinkColor(kind = 'custom') {
  return LINK_KIND_COLORS[kind] || LINK_KIND_COLORS.custom;
}
export const CHECKLIST_KINDS = ['custom', 'studied'];
export const STUDIED_ID = 'studied';

export const DEFAULT_PROGRAMS = [
  { id: 'program-emvs', name: 'EMVs', code: 'EMVs', accent: '#4f46e5', order: 0 },
  { id: 'program-bm', name: 'BM', code: 'BM', accent: '#0f766e', order: 1 },
];

export function defaultSettings() {
  return {
    theme: 'light',
    accent: 'blue',
    focusOnly: false,
    navCollapsed: false,
    email: '',
    emailReminders: false,
    remindersDay: 5,
    remindersContent: 'todo',
    lastExportAt: null,
    changeCount: 0,
    widgetAutoSave: false,
    currentProgramId: 'program-emvs',
    // Planning window for free time in the week planner (local times).
    dayStartsAt: '08:00',
    dayEndsAt: '20:00',
    // Holidays and other days without lessons: [{id, from, to, label}].
    freeDays: [],
    // Live Dynamic Island & in-app notification preferences.
    notifyReminders: true,
    notifySchedule: true,
    notifyHomework: true,
    notifyTimer: true,
    notifySound: false,
    updatedAt: 0,
  };
}

export function defaultState() {
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    programs: DEFAULT_PROGRAMS.map((p) => ({ ...p, createdAt: now, updatedAt: now })),
    modules: [],
    topics: [],
    notes: [],
    homework: [],
    exams: [],
    links: [],
    lessons: [],
    sessions: [],
    reminders: [],
    checklistItems: [
      { id: STUDIED_ID, text: 'studiert heute', kind: 'studied', order: 0, createdAt: now, updatedAt: now },
    ],
    checklist: { date: null, checked: {} },
    tombstones: [],
    settings: defaultSettings(),
  };
}

function num(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function bool(value, fallback = false) {
  return typeof value === 'boolean' ? value : fallback;
}

function arr(value) {
  return Array.isArray(value) ? value : [];
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function cleanTime(value, fallback = '') {
  return typeof value === 'string' && TIME_RE.test(value) ? value : fallback;
}

function intOrNull(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export const SESSION_STATUSES = ['planned', 'done', 'skipped'];
export const MAX_SUBTASKS = 20;

/** Subtasks live inside their homework: [{id, text, done}]. */
export function normalizeSubtasks(list) {
  return arr(list)
    .filter((s) => s && typeof s === 'object' && typeof s.text === 'string' && s.text.trim())
    .slice(0, MAX_SUBTASKS)
    .map((s, i) => ({
      id: typeof s.id === 'string' && s.id ? s.id : `st-${i}-${s.text.length}`,
      text: s.text.slice(0, 200),
      done: s.done === true,
    }));
}

/** Holidays and other free days: [{id, from, to, label}], from <= to. */
export function normalizeFreeDays(list) {
  return arr(list)
    .filter((d) => d && DATE_RE.test(d.from) && DATE_RE.test(d.to || d.from))
    .map((d, i) => {
      const to = d.to && DATE_RE.test(d.to) ? d.to : d.from;
      return {
        id: typeof d.id === 'string' && d.id ? d.id : `free-${i}-${d.from}`,
        from: d.from <= to ? d.from : to,
        to: d.from <= to ? to : d.from,
        label: str(d.label).slice(0, 80),
      };
    })
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

export function ensureProgram(p, now = Date.now()) {
  if (!p) return p;
  p.name = str(p.name);
  p.code = str(p.code, p.name);
  p.accent = str(p.accent, '#4f46e5');
  p.order = num(p.order, 0);
  p.createdAt = num(p.createdAt, now);
  p.updatedAt = num(p.updatedAt, p.createdAt);
  return p;
}

export function ensureModule(m, now = Date.now()) {
  if (!m) return m;
  m.programId = m.programId || 'program-emvs';
  m.code = str(m.code);
  m.title = str(m.title);
  m.accent = str(m.accent, '#4f46e5');
  m.order = num(m.order, 0);
  m.attachments = arr(m.attachments);
  m.overviewNoteId =
    typeof m.overviewNoteId === 'string' && m.overviewNoteId ? m.overviewNoteId : null;
  m.createdAt = num(m.createdAt, now);
  m.updatedAt = num(m.updatedAt, m.createdAt);
  return m;
}

export function ensureTopic(t, now = Date.now()) {
  if (!t) return t;
  t.moduleId = t.moduleId || null;
  t.name = str(t.name);
  t.order = num(t.order, 0);
  t.createdAt = num(t.createdAt, now);
  t.updatedAt = num(t.updatedAt, t.createdAt);
  return t;
}

export function ensureNote(n, now = Date.now()) {
  if (!n) return n;
  n.moduleId = n.moduleId || null;
  n.topicId = n.topicId || null;
  n.title = str(n.title);
  n.body = str(n.body);
  n.type = NOTE_TYPES.includes(n.type) ? n.type : 'note';
  n.attachments = arr(n.attachments);
  n.createdAt = num(n.createdAt, now);
  n.updatedAt = num(n.updatedAt, n.createdAt);
  return n;
}

export function ensureHomework(h, now = Date.now()) {
  if (!h) return h;
  h.moduleId = h.moduleId || null;
  h.topicId = h.topicId || null;
  h.title = str(h.title);
  h.dueDate = str(h.dueDate) || null;
  h.done = bool(h.done);
  h.doneAt = h.done ? num(h.doneAt, now) : null;
  h.recurrence = normalizeRecurrence(h.recurrence, h.id);
  h.important = bool(h.important);
  h.estimateMinutes = intOrNull(h.estimateMinutes, 5, 1200);
  h.subtasks = normalizeSubtasks(h.subtasks);
  h.createdAt = num(h.createdAt, now);
  h.updatedAt = num(h.updatedAt, h.createdAt);
  return h;
}

export function ensureExam(e, now = Date.now()) {
  if (!e) return e;
  e.moduleId = e.moduleId || null;
  e.topicIds = arr(e.topicIds).filter((id) => typeof id === 'string');
  e.title = str(e.title);
  e.date = str(e.date);
  e.notes = str(e.notes);
  e.grade = typeof e.grade === 'number' && Number.isFinite(e.grade) ? e.grade : null;
  e.gradeNote = str(e.gradeNote);
  e.time = cleanTime(e.time);
  e.durationMinutes = intOrNull(e.durationMinutes, 5, 600);
  e.createdAt = num(e.createdAt, now);
  e.updatedAt = num(e.updatedAt, e.createdAt);
  return e;
}

const SAFE_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** Only allow http(s) and mailto URLs so imported or synced links cannot execute javascript: or data:. */
export function safeExternalUrl(raw) {
  const value = str(raw).trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return SAFE_LINK_PROTOCOLS.has(parsed.protocol) ? value : '';
  } catch {
    return '';
  }
}

export function ensureLink(l, now = Date.now()) {
  if (!l) return l;
  l.moduleId = l.moduleId || null;
  l.label = str(l.label);
  l.url = safeExternalUrl(l.url);
  l.kind = LINK_KINDS.includes(l.kind) ? l.kind : 'custom';
  l.color = str(l.color) || defaultLinkColor(l.kind);
  l.order = num(l.order, 0);
  l.createdAt = num(l.createdAt, now);
  l.updatedAt = num(l.updatedAt, l.createdAt);
  return l;
}

export function ensureLesson(l, now = Date.now()) {
  if (!l) return l;
  l.dayOfWeek = Math.min(7, Math.max(1, num(l.dayOfWeek, 1)));
  l.start = str(l.start, '08:00');
  l.end = str(l.end, '09:00');
  l.moduleId = l.moduleId || null;
  l.label = str(l.label);
  l.room = str(l.room);
  l.createdAt = num(l.createdAt, now);
  l.updatedAt = num(l.updatedAt, l.createdAt);
  return l;
}

/**
 * A planned study session: when you work on something, separate from when
 * it is due. `start` may be empty (planned for the day, not placed yet).
 */
export function ensureSession(s, now = Date.now()) {
  if (!s) return s;
  s.title = str(s.title).slice(0, 200);
  s.homeworkId = typeof s.homeworkId === 'string' && s.homeworkId ? s.homeworkId : null;
  s.examId = typeof s.examId === 'string' && s.examId ? s.examId : null;
  s.moduleId = typeof s.moduleId === 'string' && s.moduleId ? s.moduleId : null;
  s.date = typeof s.date === 'string' && DATE_RE.test(s.date) ? s.date : null;
  s.start = cleanTime(s.start);
  s.minutes = intOrNull(s.minutes, 5, 600) ?? 45;
  s.status = SESSION_STATUSES.includes(s.status) ? s.status : 'planned';
  s.focusedMinutes = intOrNull(s.focusedMinutes, 0, 6000) ?? 0;
  s.external = s.external && typeof s.external === 'object' && !Array.isArray(s.external) ? s.external : {};
  s.createdAt = num(s.createdAt, now);
  s.updatedAt = num(s.updatedAt, s.createdAt);
  return s;
}

export function ensureChecklistItem(c, now = Date.now()) {
  if (!c) return c;
  c.text = str(c.text);
  c.kind = CHECKLIST_KINDS.includes(c.kind) ? c.kind : 'custom';
  c.order = num(c.order, 0);
  c.createdAt = num(c.createdAt, now);
  c.updatedAt = num(c.updatedAt, c.createdAt);
  return c;
}

/** Custom timed reminder (calls, errands, study follow-ups). */
export function ensureReminder(r, now = Date.now()) {
  if (!r) return r;
  r.title = str(r.title).slice(0, 180);
  r.note = str(r.note).slice(0, 240);
  const due = Number(r.dueAt);
  r.dueAt = Number.isFinite(due) && due > 0 ? Math.round(due) : now + 30 * 60_000;
  const snoozed = r.snoozedUntil === null || r.snoozedUntil === undefined ? null : Number(r.snoozedUntil);
  r.snoozedUntil = Number.isFinite(snoozed) && snoozed > 0 ? Math.round(snoozed) : null;
  r.category = REMINDER_CATEGORIES.includes(r.category) ? r.category : 'personal';
  r.repeat = REMINDER_REPEATS.includes(r.repeat) ? r.repeat : 'none';
  r.done = bool(r.done);
  r.doneAt = r.done ? num(r.doneAt, now) : null;
  r.createdAt = num(r.createdAt, now);
  r.updatedAt = num(r.updatedAt, r.createdAt);
  return r;
}

export function ensureSettings(s = {}) {
  const next = { ...defaultSettings(), ...(s && typeof s === 'object' ? s : {}) };
  next.dayStartsAt = cleanTime(next.dayStartsAt, '08:00');
  next.dayEndsAt = cleanTime(next.dayEndsAt, '20:00');
  if (next.dayEndsAt <= next.dayStartsAt) next.dayEndsAt = '20:00';
  next.freeDays = normalizeFreeDays(next.freeDays);
  return next;
}

/** Normalize a whole state object in place and return it. Idempotent. */
export function normalizeState(input = {}) {
  const now = Date.now();
  const state = {
    ...defaultState(),
    ...input,
    programs: arr(input.programs),
    modules: arr(input.modules),
    topics: arr(input.topics),
    notes: arr(input.notes),
    homework: arr(input.homework),
    exams: arr(input.exams),
    links: arr(input.links),
    lessons: arr(input.lessons),
    sessions: arr(input.sessions),
    reminders: arr(input.reminders),
    checklistItems: arr(input.checklistItems),
    tombstones: arr(input.tombstones),
    settings: ensureSettings(input.settings),
  };

  if (!state.programs.length) {
    state.programs = DEFAULT_PROGRAMS.map((p) => ({ ...p, createdAt: now, updatedAt: now }));
  }
  if (!state.checklistItems.some((c) => c.id === STUDIED_ID)) {
    state.checklistItems.unshift({
      id: STUDIED_ID,
      text: 'studiert heute',
      kind: 'studied',
      order: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  state.programs.forEach((p) => ensureProgram(p, now));
  state.modules.forEach((m) => ensureModule(m, now));
  const programIds = new Set(state.programs.map((program) => program.id));
  const fallbackProgram =
    state.programs.find((program) => program.id === state.settings.currentProgramId) || state.programs[0];
  for (const module of state.modules) {
    if (!programIds.has(module.programId)) module.programId = fallbackProgram.id;
  }
  state.topics.forEach((t) => ensureTopic(t, now));
  state.notes.forEach((n) => ensureNote(n, now));
  state.homework.forEach((h) => ensureHomework(h, now));
  state.exams.forEach((e) => ensureExam(e, now));
  state.links.forEach((l) => ensureLink(l, now));
  state.lessons.forEach((l) => ensureLesson(l, now));
  state.sessions = state.sessions.filter((s) => s && typeof s.id === 'string');
  state.sessions.forEach((s) => ensureSession(s, now));
  state.reminders = state.reminders.filter((r) => r && typeof r.id === 'string');
  state.reminders.forEach((r) => ensureReminder(r, now));
  state.checklistItems.forEach((c) => ensureChecklistItem(c, now));

  const checklist = input.checklist && typeof input.checklist === 'object' ? input.checklist : {};
  state.checklist = {
    date: typeof checklist.date === 'string' ? checklist.date : null,
    checked: checklist.checked && typeof checklist.checked === 'object' ? { ...checklist.checked } : {},
  };

  // Drop overview references whose note was deleted or moved to another module.
  const notesById = new Map(state.notes.map((n) => [n.id, n]));
  for (const m of state.modules) {
    if (!m.overviewNoteId) continue;
    const note = notesById.get(m.overviewNoteId);
    if (!note || note.moduleId !== m.id) m.overviewNoteId = null;
  }

  const ninetyDays = 90 * 86400000;
  state.tombstones = state.tombstones.filter(
    (t) => t && typeof t.deletedAt === 'number' && now - t.deletedAt < ninetyDays,
  );

  return state;
}
