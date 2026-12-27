/**
 * Reactive app store. Views mutate through the exported mutators; nothing
 * writes localStorage directly. Persistence is debounced, then sync is told.
 */

import { accentCss, CUSTOM_ACCENT_ID, isCustomAccent } from '../data/accentColor.js';
import { moduleColorMap } from '../data/moduleColors.js';
import { writable, derived, get } from 'svelte/store';
import * as store from '../services/store.js';
import { deleteAttachmentsForOwner, clearAllAttachments } from '../services/attachments.js';
import { pickStartHere, openHomework as openHomeworkList, doneHomework as doneHomeworkList } from '../data/startHere.js';
import { checklistForDay } from '../data/checklist.js';
import { upcomingDeadlines } from '../data/deadlines.js';
import { todayKey, isValidDateKey } from '../data/dates.js';
import { normalizeRecurrence, nextInstanceToAdd } from '../data/recurrence.js';
import { rewriteWikiTargets, norm as normNote } from '../data/wikiLinks.js';
import { saveRestorePoint } from '../services/restorePoints.js';
import { scheduleMirror, writeMirror } from '../services/mirror.js';
import { ensureSession, ensureExam, normalizeSubtasks, cleanTime, MAX_SUBTASKS } from '../data/entities.js';
import { LOOK_IDS, DEFAULT_LOOK } from '../data/looks.js';
import { now as clockNow } from './clock.js';
import { normalizeTimetables, timetablesOf, nearestTimetable } from '../data/timetables.js';

let saveTimer = null;
let syncHandler = null;
let saveHandler = null;
const pendingAttachmentDeletes = new Map();

function scheduleAttachmentDelete(ownerId, delayMs = 10000) {
  if (!ownerId) return;
  cancelPendingAttachmentDelete(ownerId);
  const timer = setTimeout(() => {
    pendingAttachmentDeletes.delete(ownerId);
    deleteAttachmentsForOwner(ownerId).catch(() => {});
  }, delayMs);
  pendingAttachmentDeletes.set(ownerId, timer);
}

function cancelPendingAttachmentDelete(ownerId) {
  const timer = pendingAttachmentDeletes.get(ownerId);
  if (timer) {
    clearTimeout(timer);
    pendingAttachmentDeletes.delete(ownerId);
  }
}

export function setSyncHandler(fn) {
  syncHandler = fn;
}
export function setSaveHandler(fn) {
  saveHandler = fn;
}

const initial = store.load();
export const appState = writable(initial);
export const storageError = writable(store.getStorageError());
export function getStore() {
  return store;
}

/** Read the current app state once (non-reactive). */
/**
 * Another tab (or the widget bridge in this browser) saved the data: take it
 * over instead of overwriting it with this tab's older copy on the next save.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== store.STORAGE_KEY || !event.newValue) return;
    clearTimeout(saveTimer);
    const next = store.load();
    if (next) appState.set({ ...next });
  });
}

export function getState() {
  return get(appState);
}

/** Force the debounced save to run now (page hide, manual save). */
export function flush() {
  persist(get(appState), true);
}

function persist(state, immediate = false) {
  clearTimeout(saveTimer);
  const run = () => {
    const ok = store.save(state);
    if (!ok) {
      storageError.set(store.getStorageError());
      // localStorage refused the write (full or blocked): keep a copy anyway.
      writeMirror(state);
    } else {
      scheduleMirror(state);
    }
    if (ok && saveHandler) {
      try {
        saveHandler(state);
      } catch (e) {
        console.error('Save handler failed:', e);
      }
    }
  };
  if (immediate) run();
  else saveTimer = setTimeout(run, 250);
}

/** Apply a mutator, bump the change counter, notify UI + sync. */
function commit(mutator, { immediate = false, mark = true } = {}) {
  const state = get(appState);
  const result = mutator(state);
  if (mark) store.markChanged(state);
  appState.set({ ...state });
  persist(state, immediate);
  if (syncHandler && mark) {
    try {
      syncHandler(state);
    } catch (e) {
      console.error('Sync handler failed:', e);
    }
  }
  return result;
}

/** Replace state from sync/import without counting as a user change. */
export function replaceState(next, { saveNow = true } = {}) {
  appState.set({ ...next });
  if (saveNow) persist(next, true);
}

/* ------------------------------------------------------------------ */
/* Programs / modules / topics                                         */
/* ------------------------------------------------------------------ */

export function createModule(data) {
  return commit((s) => {
    const programs = s.programs || [];
    const requestedProgramId = data.programId;
    const currentProgramId = s.settings.currentProgramId;
    const programId = programs.some((program) => program.id === requestedProgramId)
      ? requestedProgramId
      : programs.some((program) => program.id === currentProgramId)
        ? currentProgramId
        : programs[0]?.id;
    return store.addEntity(s, 'modules', {
      programId,
      code: String(data.code || '').trim(),
      title: String(data.title || '').trim(),
      accent: data.accent || '#4f46e5',
      order: (s.modules || []).length,
      attachments: [],
      overviewNoteId: null,
    });
  });
}

export function updateModule(id, patch) {
  return commit((s) => store.updateEntity(s, 'modules', id, patch));
}

export function updateProgram(id, patch) {
  return commit((s) => store.updateEntity(s, 'programs', id, patch));
}

export function deleteModule(id) {
  const state = get(appState);
  const noteIds = (state.notes || []).filter((n) => n.moduleId === id).map((n) => n.id);
  scheduleAttachmentDelete(id);
  noteIds.forEach((noteId) => scheduleAttachmentDelete(noteId));
  return commit((s) => store.deleteWithTombstone(s, 'modules', id), { immediate: true });
}

/** Create (or return) the module's single overview note. */
export function createOverviewNote(moduleId) {
  return commit((s) => {
    const mod = (s.modules || []).find((m) => m.id === moduleId);
    if (!mod) return null;
    const existing = (s.notes || []).find((n) => n.id === mod.overviewNoteId);
    if (existing) return existing;
    const note = store.addEntity(s, 'notes', {
      moduleId,
      topicId: null,
      title: `${mod.code || mod.title || 'Modul'} Überblick`,
      body: '',
      type: 'summary',
      attachments: [],
    });
    mod.overviewNoteId = note.id;
    mod.updatedAt = Date.now();
    return note;
  });
}

export function createTopic(moduleId, name) {
  const value = String(name || '').trim();
  if (!value) return null;
  return commit((s) =>
    store.addEntity(s, 'topics', {
      moduleId,
      name: value,
      order: (s.topics || []).filter((t) => t.moduleId === moduleId).length,
    }),
  );
}

export function deleteTopic(id) {
  return commit((s) => store.deleteWithTombstone(s, 'topics', id));
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

export function createNote(data = {}) {
  return commit((s) =>
    store.addEntity(s, 'notes', {
      moduleId: data.moduleId || null,
      topicId: data.topicId || null,
      title: String(data.title || '').trim(),
      body: String(data.body || ''),
      type: data.type || 'note',
      attachments: [],
    }),
  );
}

export function updateNote(id, patch) {
  return commit((s) => store.updateEntity(s, 'notes', id, patch));
}

export function deleteNote(id) {
  scheduleAttachmentDelete(id);
  return commit((s) => store.deleteWithTombstone(s, 'notes', id), { immediate: true });
}

/**
 * Rename a note and rewrite every [[Old]] / [[Old|alias]] reference.
 * One commit; returns {note, updatedLinks:[{id, before, after}]}.
 */
export function renameNote(id, newTitle) {
  const title = String(newTitle || '').trim();
  return commit((s) => {
    const note = (s.notes || []).find((n) => n.id === id);
    if (!note || !title) return { note: note || null, updatedLinks: [] };
    const oldTitle = note.title;
    if (!oldTitle || normNote(oldTitle) === normNote(title)) return { note, updatedLinks: [] };
    const updatedLinks = [];
    for (const n of s.notes || []) {
      const before = n.body || '';
      const after = rewriteWikiTargets(before, oldTitle, title);
      if (after !== before) {
        updatedLinks.push({ id: n.id, before, after });
        n.body = after;
        n.updatedAt = Date.now();
      }
    }
    note.title = title;
    note.updatedAt = Date.now();
    return { note, updatedLinks };
  });
}

/**
 * Apply body patches in one commit. Accepts a Map, a plain object
 * {id: body}, or an array [{id, body}]. Used to link unlinked
 * mentions and to undo rename rewrites.
 */
export function applyNoteBodies(patch) {
  let entries;
  if (patch instanceof Map) entries = [...patch.entries()];
  else if (Array.isArray(patch)) entries = patch.map((p) => [p.id, p.body ?? p.after]);
  else if (patch && typeof patch === 'object') entries = Object.entries(patch);
  else return null;
  const wanted = new Map(entries.map(([k, v]) => [k, String(v ?? '')]));
  return commit((s) => {
    const touched = [];
    for (const n of s.notes || []) {
      if (!wanted.has(n.id)) continue;
      n.body = wanted.get(n.id);
      n.updatedAt = Date.now();
      touched.push(n);
    }
    return touched;
  });
}

/* ------------------------------------------------------------------ */
/* Homework                                                            */
/* ------------------------------------------------------------------ */

/** Materialize at most one next instance for a completed recurring item. */
function scheduleNextOccurrence(state, hw) {
  const next = nextInstanceToAdd(state, hw);
  return next ? store.addEntity(state, 'homework', next) : null;
}

export function createHomework(data = {}) {
  return commit((s) => {
    const entity = store.addEntity(s, 'homework', {
      moduleId: data.moduleId || null,
      topicId: data.topicId || null,
      title: String(data.title || '').trim(),
      dueDate: isValidDateKey(data.dueDate) ? data.dueDate : null,
      done: false,
      doneAt: null,
      recurrence: null,
      important: data.important === true,
      estimateMinutes: Number(data.estimateMinutes) > 0 ? Math.round(Number(data.estimateMinutes)) : null,
      subtasks: normalizeSubtasks(data.subtasks),
    });
    entity.recurrence = normalizeRecurrence(data.recurrence, entity.id);
    return entity;
  });
}

/**
 * Dates are checked where they are saved, not only in the dialogs: a bad
 * date from any caller (drag, AI, widget) is dropped instead of stored.
 */
function cleanDatePatch(patch, key, { allowEmpty }) {
  if (!patch || !(key in patch)) return patch;
  const value = patch[key];
  if (value === null || value === '') {
    if (allowEmpty) return { ...patch, [key]: key === 'dueDate' ? null : '' };
  } else if (isValidDateKey(value)) {
    return patch;
  }
  const { [key]: _dropped, ...rest } = patch;
  return rest;
}

export function updateHomework(id, rawPatch) {
  const patch = cleanDatePatch(rawPatch, 'dueDate', { allowEmpty: true });
  return commit((s) => {
    const before = (s.homework || []).find((h) => h.id === id);
    const wasDone = !!before?.done;
    const entity = store.updateEntity(s, 'homework', id, patch);
    if (!entity) return null;
    if ('recurrence' in patch) {
      entity.recurrence = normalizeRecurrence(patch.recurrence, entity.id);
    }
    if ('subtasks' in patch) entity.subtasks = normalizeSubtasks(patch.subtasks);
    if (typeof patch.done === 'boolean') {
      entity.doneAt = patch.done ? Date.now() : null;
      if (patch.done && !wasDone && entity.recurrence) scheduleNextOccurrence(s, entity);
    }
    return entity;
  });
}

export function toggleHomework(id) {
  return commit((s) => {
    const hw = (s.homework || []).find((h) => h.id === id);
    if (!hw) return null;
    const wasDone = !!hw.done;
    hw.done = !hw.done;
    hw.doneAt = hw.done ? Date.now() : null;
    hw.updatedAt = Date.now();
    if (hw.done && !wasDone && hw.recurrence) scheduleNextOccurrence(s, hw);
    return hw;
  });
}

/** Tick one subtask of a homework. */
export function toggleSubtask(homeworkId, subtaskId) {
  return commit((s) => {
    const hw = (s.homework || []).find((h) => h.id === homeworkId);
    if (!hw) return null;
    hw.subtasks = normalizeSubtasks(hw.subtasks).map((st) => (st.id === subtaskId ? { ...st, done: !st.done } : st));
    hw.updatedAt = Date.now();
    return hw;
  });
}

/** Append one step to a homework (inline in the list). Returns the homework or null. */
export function addSubtask(homeworkId, text) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  return commit((s) => {
    const hw = (s.homework || []).find((h) => h.id === homeworkId);
    if (!hw) return null;
    const list = normalizeSubtasks(hw.subtasks);
    if (list.length >= MAX_SUBTASKS) return null;
    list.push({ id: `st-${Date.now().toString(36)}-${list.length}`, text: clean.slice(0, 200), done: false });
    hw.subtasks = list;
    hw.updatedAt = Date.now();
    return hw;
  });
}

export function deleteHomework(id) {
  return commit((s) => store.deleteWithTombstone(s, 'homework', id));
}

/** Undo a delete by re-inserting the entity and clearing its tombstone. */
export function restoreEntity(collection, entity) {
  if (!collection || !entity) return null;
  if (entity.id) cancelPendingAttachmentDelete(entity.id);
  return commit((s) => store.restoreEntity(s, collection, entity));
}

/**
 * Capture a module plus every child record before deleting it, so a cascade
 * delete can be undone. Attachment files are not included (they are removed
 * from the device by `deleteModule`).
 */
export function snapshotModule(id) {
  const state = get(appState);
  const mod = (state.modules || []).find((m) => m.id === id);
  if (!mod) return null;
  const collections = ['topics', 'notes', 'homework', 'exams', 'links', 'lessons'];
  return {
    module: { ...mod },
    children: Object.fromEntries(
      collections.map((coll) => [
        coll,
        (state[coll] || []).filter((entity) => entity.moduleId === id).map((entity) => ({ ...entity })),
      ]),
    ),
  };
}

/** Restore a snapshot taken by `snapshotModule` (undo a module delete). */
export function restoreModuleSnapshot(snapshot) {
  if (!snapshot?.module) return null;
  const restored = restoreEntity('modules', snapshot.module);
  for (const [coll, entities] of Object.entries(snapshot.children || {})) {
    for (const entity of entities) restoreEntity(coll, entity);
  }
  return restored;
}

/* ------------------------------------------------------------------ */
/* Exams                                                               */
/* ------------------------------------------------------------------ */

export function createExam(data = {}) {
  return commit((s) =>
    store.addEntity(s, 'exams', {
      moduleId: data.moduleId || null,
      topicIds: Array.isArray(data.topicIds) ? data.topicIds : [],
      title: String(data.title || '').trim(),
      date: isValidDateKey(data.date) ? data.date : '',
      notes: String(data.notes || ''),
      grade: typeof data.grade === 'number' && Number.isFinite(data.grade) ? data.grade : null,
      gradeNote: String(data.gradeNote || ''),
      time: cleanTime(data.time),
      durationMinutes: Number(data.durationMinutes) > 0 ? Math.round(Number(data.durationMinutes)) : null,
    }),
  );
}

export function updateExam(id, rawPatch) {
  const patch = cleanDatePatch(rawPatch, 'date', { allowEmpty: false });
  if ('time' in patch) patch.time = cleanTime(patch.time);
  return commit((s) => {
    const entity = store.updateEntity(s, 'exams', id, patch);
    if (entity) ensureExam(entity);
    return entity;
  });
}

export function deleteExam(id) {
  return commit((s) => store.deleteWithTombstone(s, 'exams', id));
}

/* ------------------------------------------------------------------ */
/* Links / lessons                                                     */
/* ------------------------------------------------------------------ */

export function createLink(data = {}) {
  return commit((s) =>
    store.addEntity(s, 'links', {
      moduleId: data.moduleId || null,
      label: String(data.label || '').trim(),
      url: String(data.url || '').trim(),
      kind: data.kind || 'custom',
      color: String(data.color || '').trim(),
      order: (s.links || []).filter((l) => (l.moduleId || null) === (data.moduleId || null)).length,
    }),
  );
}

export function updateLink(id, patch) {
  return commit((s) => store.updateEntity(s, 'links', id, patch));
}

export function deleteLink(id) {
  return commit((s) => store.deleteWithTombstone(s, 'links', id));
}

export function createLesson(data = {}) {
  return commit((s) =>
    store.addEntity(s, 'lessons', {
      dayOfWeek: Number(data.dayOfWeek) || 1,
      start: data.start || '08:00',
      end: data.end || '09:00',
      moduleId: data.moduleId || null,
      label: String(data.label || '').trim(),
      room: String(data.room || '').trim(),
      teacher: String(data.teacher || '').trim(),
      timetableId: data.timetableId || null,
    }),
  );
}

/* ------------------------------------------------------------------ */
/* Planned study sessions                                              */
/* ------------------------------------------------------------------ */

export function createSession(data = {}) {
  return commit((s) => {
    const hw = data.homeworkId ? (s.homework || []).find((h) => h.id === data.homeworkId) : null;
    const exam = data.examId ? (s.exams || []).find((e) => e.id === data.examId) : null;
    const entity = store.addEntity(s, 'sessions', {
      title: String(data.title || hw?.title || exam?.title || '').trim(),
      homeworkId: hw ? hw.id : null,
      examId: exam ? exam.id : null,
      moduleId: data.moduleId || hw?.moduleId || exam?.moduleId || null,
      date: data.date || todayKey(),
      start: data.start || '',
      minutes: Number(data.minutes) || hw?.estimateMinutes || 45,
      status: data.status || 'planned',
      focusedMinutes: Number(data.focusedMinutes) || 0,
      external: data.external || {},
    });
    ensureSession(entity);
    return entity;
  });
}

export function updateSession(id, patch) {
  return commit((s) => {
    const entity = store.updateEntity(s, 'sessions', id, patch);
    if (entity) ensureSession(entity);
    return entity;
  });
}

export function deleteSession(id) {
  return commit((s) => store.deleteWithTombstone(s, 'sessions', id));
}

/**
 * Add focused minutes from the timer. A session link adds to that session;
 * a homework or exam link adds to today's planned session for it, or logs
 * a completed session so direct focus sessions always count toward progress.
 */
export function logFocusMinutes({ link, minutes } = {}) {
  if (!link?.id || !(minutes > 0)) return null;
  const rounded = Math.round(minutes);
  const state = get(appState);
  let target = null;
  if (link.kind === 'session') {
    target = (state.sessions || []).find((x) => x.id === link.id);
    if (!target) return null;
    return updateSession(target.id, { focusedMinutes: (Number(target.focusedMinutes) || 0) + rounded });
  }
  const key = link.kind === 'exam' ? 'examId' : 'homeworkId';
  const today = todayKey();
  target = (state.sessions || []).find((x) => x[key] === link.id && x.date === today && x.status === 'planned');
  if (target) {
    return updateSession(target.id, { focusedMinutes: (Number(target.focusedMinutes) || 0) + rounded });
  }
  const list = link.kind === 'exam' ? state.exams : state.homework;
  const item = (list || []).find((x) => x.id === link.id);
  if (!item) return null;
  return createSession({
    title: item.title || (link.kind === 'exam' ? 'Prüfungsvorbereitung' : 'Hausaufgabe'),
    date: today,
    start: '',
    minutes: rounded,
    focusedMinutes: rounded,
    status: 'done',
    moduleId: item.moduleId || null,
    [key]: item.id,
  });
}

export function updateLesson(id, patch) {
  return commit((s) => store.updateEntity(s, 'lessons', id, patch));
}

export function deleteLesson(id) {
  return commit((s) => store.deleteWithTombstone(s, 'lessons', id));
}

function setTimetables(s, list, now = Date.now()) {
  s.settings = { ...s.settings, timetables: normalizeTimetables(list), updatedAt: now };
}

/** Replace the periods, e.g. after a change of dates or as an undo. */
export function saveTimetables(list) {
  return commit((s) => setTimetables(s, list));
}

/**
 * Add timetable periods. With the first ones, the lessons that exist belong
 * to the period of today, because that is the timetable they describe.
 */
export function addTimetables(defs, today = todayKey()) {
  return commit((s) => {
    const now = Date.now();
    const first = !timetablesOf(s.settings).length;
    const created = defs.map((d) => ({ ...d, id: store.generateId(), updatedAt: now }));
    setTimetables(s, [...(s.settings.timetables || []), ...created], now);
    if (first) {
      const target = nearestTimetable(s.settings, today);
      for (const l of [...(s.lessons || [])]) if (!l.timetableId) store.updateEntity(s, 'lessons', l.id, { timetableId: target.id }, now);
    }
    return created;
  });
}

/**
 * Remove a period and its lessons. The last one only goes as a period: its
 * lessons stay and count all year again. Returns an undo.
 */
export function removeTimetable(id) {
  const before = get(appState);
  const periods = [...(before.settings.timetables || [])];
  const own = (before.lessons || []).filter((l) => l.timetableId === id).map((l) => ({ ...l }));
  const last = timetablesOf(before.settings).length <= 1;
  commit((s) => {
    const now = Date.now();
    setTimetables(s, periods.map((t) => (t.id === id ? { ...t, deleted: true, updatedAt: now } : t)), now);
    for (const l of own) {
      if (last) store.updateEntity(s, 'lessons', l.id, { timetableId: null }, now);
      else store.deleteWithTombstone(s, 'lessons', l.id, now);
    }
  });
  return () =>
    commit((s) => {
      const now = Date.now();
      setTimetables(s, periods.map((t) => (t.id === id ? { ...t, updatedAt: now } : t)), now);
      for (const l of own) {
        if (last) store.updateEntity(s, 'lessons', l.id, { timetableId: id }, now);
        else store.restoreEntity(s, 'lessons', l, now);
      }
    });
}

/** Copy the weekly lessons of one period into another. Returns how many. */
export function copyLessons(fromId, toId) {
  return commit((s) => {
    const source = (s.lessons || []).filter((l) => l.timetableId === fromId);
    for (const { dayOfWeek, start, end, moduleId, label, room, teacher } of source) {
      store.addEntity(s, 'lessons', { dayOfWeek, start, end, moduleId, label, room, teacher, timetableId: toId });
    }
    return source.length;
  });
}

/* ------------------------------------------------------------------ */
/* Checklist                                                           */
/* ------------------------------------------------------------------ */

export function toggleChecklistItem(item) {
  if (item?.kind === 'homework' && item.homeworkId) {
    return toggleHomework(item.homeworkId);
  }
  const today = todayKey();
  return commit((s) => store.setChecklistItem(s, item, !item.checked, today));
}

export function addChecklistItem(text) {
  return commit((s) => store.addChecklistItem(s, text));
}

export function deleteChecklistItem(id) {
  return commit((s) => store.deleteChecklistItem(s, id));
}

/* ------------------------------------------------------------------ */
/* Settings / backup                                                   */
/* ------------------------------------------------------------------ */

export function updateSettings(patch) {
  const result = commit((s) => {
    s.settings = { ...s.settings, ...patch, updatedAt: Date.now() };
    return s.settings;
  });
  if ('theme' in patch) applyTheme(patch.theme);
  if ('accent' in patch) applyAccent(patch.accent);
  if ('look' in patch) applyLook(patch.look);
  return result;
}

export const ACCENTS = ['ink', 'blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'green', 'ochre'];

/** One of ACCENTS or an own colour as #rrggbb (data/accentColor.js keeps it readable). */
export function applyAccent(accent) {
  if (typeof document === 'undefined') return;
  if (isCustomAccent(accent)) {
    let sheet = document.getElementById('custom-accent');
    if (!sheet) {
      sheet = document.createElement('style');
      sheet.id = 'custom-accent';
      document.head.append(sheet);
    }
    sheet.textContent = accentCss(accent);
    document.documentElement.dataset.accent = CUSTOM_ACCENT_ID;
  } else {
    document.documentElement.dataset.accent = ACCENTS.includes(accent) ? accent : 'blue';
  }
  rememberStart();
}

export function applyLook(look) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.look = LOOK_IDS.includes(look) ? look : DEFAULT_LOOK;
  rememberStart();
}

/** What index.html sets before the app loads, so a dark start never flashes white. */
function rememberStart() {
  const { theme, look, accent } = document.documentElement.dataset;
  const colour = globalThis.getComputedStyle?.(document.documentElement).getPropertyValue('--bg').trim();
  if (colour) document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', colour));
  try {
    localStorage.setItem('studyhub_start', JSON.stringify({ theme, look, accent, colour }));
  } catch {
    /* only a nicer start */
  }
}

/**
 * The desktop app keeps its own look: while an override is set, the synced
 * account theme (from the website) no longer changes this window.
 */
let themeOverride = null;
let systemThemeQuery = null;
let systemThemeListener = null;

export function setThemeOverride(theme) {
  themeOverride = theme || null;
  applyTheme(themeOverride);
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return;
  if (themeOverride) theme = themeOverride;
  if (systemThemeQuery && systemThemeListener) {
    systemThemeQuery.removeEventListener?.('change', systemThemeListener);
    systemThemeQuery = null;
    systemThemeListener = null;
  }
  const applyResolved = () => {
    const resolved =
      theme === 'system'
        ? window.matchMedia?.('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : theme === 'dark'
          ? 'dark'
          : 'light';
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.backgroundColor = '';
    rememberStart();
  };
  applyResolved();
  if (theme === 'system' && typeof window !== 'undefined' && window.matchMedia) {
    systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    systemThemeListener = () => applyResolved();
    systemThemeQuery.addEventListener?.('change', systemThemeListener);
  }
}

export function exportBackup() {
  const state = get(appState);
  store.markExported(state);
  appState.set({ ...state });
  persist(state, true);
  return store.serializeData(state);
}

export function markCloudSynced() {
  const state = get(appState);
  store.markSynced(state);
  appState.set({ ...state });
  persist(state, true);
}

/** Put a restore point back; the current data becomes a restore point itself. */
export function restoreFromPoint(data) {
  // Same path as a backup import: migrations and normalising included.
  const result = store.importData(JSON.stringify(data));
  if (!result.success) throw new Error(result.error);
  const next = result.data;
  saveRestorePoint(get(appState), 'restore');
  replaceState(next);
  applyTheme(next.settings?.theme);
  applyLook(next.settings?.look);
  applyAccent(next.settings?.accent);
  return next;
}

export function importBackup(jsonString) {
  const result = store.importData(jsonString);
  if (!result.success) return result;
  saveRestorePoint(get(appState), 'import');
  replaceState(result.data);
  applyTheme(result.data.settings.theme);
  applyLook(result.data.settings.look);
  applyAccent(result.data.settings.accent);
  return result;
}

export async function resetAll() {
  saveRestorePoint(get(appState), 'reset');
  clearAllAttachments().catch(() => {});
  const fresh = store.clearAll();
  // The safety copy follows the reset, so it is not offered back next start.
  writeMirror(fresh);
  replaceState(fresh);
  applyTheme(fresh.settings.theme);
  applyLook(fresh.settings.look);
  applyAccent(fresh.settings.accent);
  return fresh;
}

/* ------------------------------------------------------------------ */
/* Derived selectors                                                     */
/* ------------------------------------------------------------------ */

/** The colour of every subject, by module id (data/moduleColors.js). */
export const moduleColors = derived(appState, ($s) => moduleColorMap($s.modules || []));

export const startHere = derived([appState, clockNow], ([$s, $ms]) => pickStartHere($s, new Date($ms)));
export const todayChecklist = derived([appState, clockNow], ([$s, $ms]) => checklistForDay($s, new Date($ms)));
export const deadlines = derived([appState, clockNow], ([$s, $ms]) => upcomingDeadlines($s, { now: new Date($ms) }));
export const openHomework = derived(appState, ($s) => openHomeworkList($s));
export const doneHomework = derived(appState, ($s) => doneHomeworkList($s));
export const recentNotes = derived(appState, ($s) =>
  [...($s.notes || [])].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 5),
);
export const modulesByProgram = derived(appState, ($s) => {
  const map = new Map();
  for (const p of $s.programs || []) map.set(p.id, []);
  for (const m of $s.modules || []) {
    if (!map.has(m.programId)) map.set(m.programId, []);
    map.get(m.programId).push(m);
  }
  for (const list of map.values()) list.sort((a, b) => (a.order || 0) - (b.order || 0));
  return map;
});
export const cloudUpdateReminder = derived(appState, ($s) => store.needsCloudUpdateReminder($s));
export const backupReminder = cloudUpdateReminder;

/**
 * Change fingerprint for the slices that feed the desktop widget snapshot
 * (homework + exams). Auto-save uses it to decide when the snapshot file on
 * disk is stale and has to be rewritten. Pure and DOM-free.
 */
export const widgetSnapshotSignature = derived(appState, ($s) => {
  const homework = ($s.homework || [])
    .map((h) => `${h.id}|${h.done ? 1 : 0}|${h.dueDate ?? ''}|${h.title ?? ''}|${h.updatedAt ?? 0}`)
    .join('|');
  const exams = ($s.exams || [])
    .map((e) => `${e.id}|${e.date}|${e.title ?? ''}|${e.updatedAt ?? 0}`)
    .join('|');
  return `${homework}::${exams}`;
});

export function moduleById(state, id) {
  return (state.modules || []).find((m) => m.id === id) || null;
}

export function programById(state, id) {
  return (state.programs || []).find((p) => p.id === id) || null;
}

export function moduleTitle(state, id) {
  const m = moduleById(state, id);
  return m ? m.title || m.code : '';
}

export function moduleCounts(state, moduleId) {
  return {
    homework: (state.homework || []).filter((h) => h.moduleId === moduleId && !h.done).length,
    notes: (state.notes || []).filter((n) => n.moduleId === moduleId).length,
    exams: (state.exams || []).filter((e) => e.moduleId === moduleId).length,
  };
}