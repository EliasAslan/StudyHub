/**
 * Carry out planned AI writes through the app store's own mutators, so every
 * rule the UI applies (recurrence, wiki-link renames, cascades, tombstones,
 * cloud sync) applies to the assistant too. Each executed action returns an
 * undo function.
 */

import { appointmentExternal, isAppointment } from '../../data/appointments.js';
import { get } from 'svelte/store';
import {
  appState,
  createModule,
  updateModule,
  deleteModule,
  updateProgram,
  createTopic,
  deleteTopic,
  createNote,
  updateNote,
  renameNote,
  deleteNote,
  createHomework,
  updateHomework,
  deleteHomework,
  createExam,
  updateExam,
  deleteExam,
  createLink,
  updateLink,
  deleteLink,
  createLesson,
  updateLesson,
  deleteLesson,
  createSession,
  updateSession,
  deleteSession,
  addChecklistItem,
  deleteChecklistItem,
  toggleChecklistItem,
  addTimetables,
  copyLessons,
  removeTimetable,
  saveTimetables,
  updateSettings,
  restoreEntity,
  snapshotModule,
  restoreModuleSnapshot,
} from '../../stores/app.js';
import { normalizeFreeDays } from '../../data/entities.js';
import { recurrenceFromValue } from '../../data/recurrence.js';
import { checkedForDay } from '../../data/checklist.js';
import { changeTimetable } from '../../data/timetables.js';
import { ENTITY_TYPES, itemsOf, rowFor } from '../../data/aiTools.js';

const MUTATORS = {
  module: { create: createModule, update: updateModule, delete: deleteModule },
  topic: { create: (f) => createTopic(f.moduleId, f.name), delete: deleteTopic },
  note: { create: createNote, update: updateNote, delete: deleteNote },
  homework: { create: createHomework, update: updateHomework, delete: deleteHomework },
  exam: { create: createExam, update: updateExam, delete: deleteExam },
  link: { create: createLink, update: updateLink, delete: deleteLink },
  lesson: { create: createLesson, update: updateLesson, delete: deleteLesson },
  session: { create: createSession, update: updateSession, delete: deleteSession },
  program: { update: updateProgram },
  checklist: { create: (f) => addChecklistItem(f.text), delete: deleteChecklistItem },
};

function current(type, id) {
  return itemsOf(get(appState), type).find((e) => e.id === id) || null;
}

/** Store-ready fields: the UI's own shapes (recurrence rule, homework estimate). */
function toStore(type, fields, before = null) {
  const out = { ...fields };
  if (type === 'session') {
    const { appointment, location, ...rest } = out;
    if (!appointment && !isAppointment(before)) return rest;
    if (before && location === undefined) return rest;
    return { ...rest, external: { ...before?.external, ...appointmentExternal({ ...before?.external, location: location ?? '' }) } };
  }
  if (type === 'homework' && 'recurrence' in out) out.recurrence = recurrenceFromValue(out.recurrence);
  return out;
}

function freeDays() {
  return [...(get(appState).settings?.freeDays || [])];
}

function setFreeDays(list) {
  updateSettings({ freeDays: normalizeFreeDays(list) });
}

function runFreeDay(action) {
  if (action.op === 'create') {
    const id = `free-ai-${Date.now().toString(36)}`;
    setFreeDays([...freeDays(), { id, from: action.fields.from, to: action.fields.to || action.fields.from, label: action.fields.label || '' }]);
    return { id, undo: () => setFreeDays(freeDays().filter((d) => d.id !== id)) };
  }
  const before = freeDays().find((d) => d.id === action.id);
  if (!before) throw new Error('Eintrag nicht gefunden.');
  if (action.op === 'delete') {
    setFreeDays(freeDays().filter((d) => d.id !== action.id));
    return { id: action.id, undo: () => setFreeDays([...freeDays(), before]) };
  }
  setFreeDays(freeDays().map((d) => (d.id === action.id ? { ...d, ...action.fields } : d)));
  return { id: action.id, undo: () => setFreeDays(freeDays().map((d) => (d.id === action.id ? before : d))) };
}

function runTimetable(action) {
  if (action.op === 'create') {
    const { copyLessonsFrom, ...fields } = action.fields;
    const [created] = addTimetables([fields]);
    if (copyLessonsFrom) copyLessons(copyLessonsFrom, created.id);
    return { id: created.id, undo: () => removeTimetable(created.id) };
  }
  if (action.op === 'delete') return { id: action.id, undo: removeTimetable(action.id) };
  const settings = get(appState).settings;
  const before = settings.timetables;
  const next = changeTimetable(settings, action.id, action.fields);
  if (next.problem) throw new Error(next.problem);
  saveTimetables(next.timetables);
  // Newer than the change, or the next sync would bring the change back.
  return { id: action.id, undo: () => saveTimetables(before.map((t) => ({ ...t, updatedAt: Date.now() }))) };
}

/** Tick or untick today's checklist item. */
function runChecklistTick(action) {
  const tick = (checked) => {
    const item = current('checklist', action.id);
    if (item && !!checkedForDay(get(appState))[item.id] !== checked) toggleChecklistItem({ ...item, checked: !checked });
  };
  if (!current('checklist', action.id)) throw new Error('Der Eintrag existiert nicht mehr.');
  tick(action.fields.checked);
  return { id: action.id, undo: () => tick(!action.fields.checked) };
}

const SPECIAL = { free_day: runFreeDay, timetable: runTimetable };

/**
 * Execute one planned action. Returns {id, item, undo}. Throws when the
 * record vanished in the meantime.
 */
export function executeAction(action) {
  const { op, type } = action;
  const special = SPECIAL[type] || (type === 'checklist' && op === 'update' ? runChecklistTick : null);
  if (special) {
    const result = special(action);
    const item = current(type, result.id);
    return { ...result, item: item ? rowFor(get(appState), type, item) : null };
  }
  const fns = MUTATORS[type];
  if (!fns?.[op]) throw new Error(`${type}: ${op} wird nicht unterstützt.`);
  const collection = ENTITY_TYPES[type].collection;

  if (op === 'create') {
    const entity = fns.create(toStore(type, action.fields));
    if (!entity?.id) throw new Error('Konnte nicht angelegt werden.');
    return {
      id: entity.id,
      item: rowFor(get(appState), type, current(type, entity.id) || entity),
      undo: () => fns.delete?.(entity.id),
    };
  }

  const before = current(type, action.id);
  if (!before) throw new Error('Der Eintrag existiert nicht mehr.');

  if (op === 'delete') {
    if (type === 'module') {
      const snapshot = snapshotModule(action.id);
      fns.delete(action.id);
      return { id: action.id, item: null, undo: () => restoreModuleSnapshot(snapshot) };
    }
    const copy = structuredClone(before);
    fns.delete(action.id);
    return { id: action.id, item: null, undo: () => restoreEntity(collection, copy) };
  }

  // update
  const fields = toStore(type, action.fields, before);
  const previous = Object.fromEntries(Object.keys(fields).map((k) => [k, structuredClone(before[k] ?? null)]));
  if (type === 'note' && 'title' in fields) {
    // A rename also rewrites [[links]] in other notes, as in the editor.
    renameNote(action.id, fields.title);
    delete fields.title;
    if (Object.keys(fields).length) updateNote(action.id, fields);
    return {
      id: action.id,
      item: rowFor(get(appState), type, current(type, action.id)),
      undo: () => {
        // Renaming back rewrites the [[links]] back as well.
        renameNote(action.id, previous.title || '');
        const rest = { ...previous };
        delete rest.title;
        if (Object.keys(rest).length) updateNote(action.id, rest);
      },
    };
  }
  fns.update(action.id, fields);
  return {
    id: action.id,
    item: rowFor(get(appState), type, current(type, action.id)),
    undo: () => fns.update(action.id, previous),
  };
}

/** Run a batch; one failure does not stop the others. */
export function executeActions(actions) {
  return actions.map((action) => {
    try {
      const result = executeAction(action);
      return { action, ok: true, ...result };
    } catch (error) {
      return { action, ok: false, error: String(error?.message || error) };
    }
  });
}

/** Undo executed results, newest first. */
export function undoResults(results) {
  for (const result of [...results].reverse()) {
    if (!result.ok || !result.undo) continue;
    try {
      result.undo();
    } catch {
      // A record changed again since: leave it as it is.
    }
  }
}
