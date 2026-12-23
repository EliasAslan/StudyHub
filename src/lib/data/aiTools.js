/**
 * The assistant's view of Study Hub: one generic set of tools over every kind
 * of record, described by ENTITY_TYPES. Reading happens here, against a state
 * snapshot. Writes are only validated and described here (`planWrite`); the
 * app store mutators carry them out (services/ai/actions.js), so the AI goes
 * through exactly the same business logic as the UI.
 *
 * Pure and DOM-free so Node tests can import it.
 */

import { addDays, formatDate, isValidDateKey, todayKey } from './dates.js';
import { upcomingDeadlines } from './deadlines.js';
import { lessonsOnDate, freeDayFor } from './planning.js';
import { searchAll } from './search.js';
import { NOTE_TYPES, LINK_KINDS, SESSION_STATUSES } from './entities.js';
import { RECURRENCE_OPTIONS, recurrenceValue } from './recurrence.js';

const WEEKDAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const RECURRENCE_VALUES = RECURRENCE_OPTIONS.map((o) => o.value);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const MAX_LIST = 80;
const MAX_BODY = 20000;

/* ------------------------------------------------------------------ */
/* Entity catalogue                                                    */
/* ------------------------------------------------------------------ */

/**
 * Field kinds: text, longtext, date, time, int, grade, bool, enum, color,
 * ref (to another type), subtasks, recurrence. `required` applies on create.
 */
export const ENTITY_TYPES = {
  program: {
    collection: 'programs',
    label: 'Programm',
    ops: ['update'],
    fields: {
      name: { kind: 'text' },
      code: { kind: 'text' },
      accent: { kind: 'color' },
    },
  },
  module: {
    collection: 'modules',
    label: 'Modul',
    ops: ['create', 'update', 'delete'],
    fields: {
      programId: { kind: 'ref', to: 'program' },
      code: { kind: 'text', required: true, hint: 'Kürzel, z. B. M326' },
      title: { kind: 'text', required: true },
      accent: { kind: 'color' },
    },
  },
  topic: {
    collection: 'topics',
    label: 'Thema',
    ops: ['create', 'delete'],
    fields: {
      moduleId: { kind: 'ref', to: 'module', required: true },
      name: { kind: 'text', required: true },
    },
  },
  note: {
    collection: 'notes',
    label: 'Notiz',
    ops: ['create', 'update', 'delete'],
    fields: {
      title: { kind: 'text', required: true },
      body: { kind: 'longtext', hint: 'Markdown. Beim Ändern den ganzen neuen Text senden.' },
      moduleId: { kind: 'ref', to: 'module' },
      topicId: { kind: 'ref', to: 'topic' },
      type: { kind: 'enum', values: NOTE_TYPES },
    },
  },
  homework: {
    collection: 'homework',
    label: 'Hausaufgabe',
    ops: ['create', 'update', 'delete'],
    fields: {
      title: { kind: 'text', required: true },
      dueDate: { kind: 'date', nullable: true },
      moduleId: { kind: 'ref', to: 'module' },
      topicId: { kind: 'ref', to: 'topic' },
      done: { kind: 'bool' },
      important: { kind: 'bool' },
      estimateMinutes: { kind: 'int', min: 1, max: 1440, nullable: true },
      subtasks: { kind: 'subtasks', hint: 'Liste von Texten oder {text, done}' },
      recurrence: { kind: 'enum', values: RECURRENCE_VALUES },
    },
  },
  exam: {
    collection: 'exams',
    label: 'Prüfung',
    ops: ['create', 'update', 'delete'],
    fields: {
      title: { kind: 'text', required: true },
      date: { kind: 'date', required: true },
      moduleId: { kind: 'ref', to: 'module' },
      time: { kind: 'time', nullable: true },
      durationMinutes: { kind: 'int', min: 5, max: 600, nullable: true },
      notes: { kind: 'longtext', hint: 'Vorbereitung' },
      grade: { kind: 'grade', nullable: true, hint: 'Note 1–6' },
      gradeNote: { kind: 'text' },
    },
  },
  link: {
    collection: 'links',
    label: 'Link',
    ops: ['create', 'update', 'delete'],
    fields: {
      label: { kind: 'text', required: true },
      url: { kind: 'url', required: true },
      moduleId: { kind: 'ref', to: 'module' },
      kind: { kind: 'enum', values: LINK_KINDS },
      color: { kind: 'color' },
    },
  },
  lesson: {
    collection: 'lessons',
    label: 'Lektion',
    ops: ['create', 'update', 'delete'],
    fields: {
      dayOfWeek: { kind: 'int', min: 1, max: 7, required: true, hint: '1 = Montag … 7 = Sonntag' },
      start: { kind: 'time', required: true },
      end: { kind: 'time', required: true },
      moduleId: { kind: 'ref', to: 'module' },
      label: { kind: 'text' },
      room: { kind: 'text' },
      teacher: { kind: 'text' },
    },
  },
  session: {
    collection: 'sessions',
    label: 'Lernblock',
    ops: ['create', 'update', 'delete'],
    fields: {
      title: { kind: 'text' },
      date: { kind: 'date', required: true },
      start: { kind: 'time', nullable: true },
      minutes: { kind: 'int', min: 5, max: 600 },
      homeworkId: { kind: 'ref', to: 'homework' },
      examId: { kind: 'ref', to: 'exam' },
      moduleId: { kind: 'ref', to: 'module' },
      status: { kind: 'enum', values: SESSION_STATUSES },
    },
  },
  checklist: {
    collection: 'checklistItems',
    label: 'Checklistenpunkt',
    ops: ['create', 'delete'],
    fields: {
      text: { kind: 'text', required: true },
    },
  },
  free_day: {
    collection: null, // settings.freeDays
    label: 'Freie Tage',
    ops: ['create', 'update', 'delete'],
    fields: {
      from: { kind: 'date', required: true },
      to: { kind: 'date' },
      label: { kind: 'text' },
    },
  },
};

export const TYPE_NAMES = Object.keys(ENTITY_TYPES);

export function itemsOf(state, type) {
  const spec = ENTITY_TYPES[type];
  if (!spec) return [];
  if (type === 'free_day') return state?.settings?.freeDays || [];
  return state?.[spec.collection] || [];
}

function findItem(state, type, id) {
  return itemsOf(state, type).find((e) => e.id === id) || null;
}

function moduleLabel(state, id) {
  const m = (state.modules || []).find((x) => x.id === id);
  return m ? [m.code, m.title].filter(Boolean).join(' · ') : '';
}

/** A short human name for a record, used in confirmations and feedback. */
export function itemTitle(state, type, item) {
  if (!item) return '';
  switch (type) {
    case 'program':
      return item.name || item.code || '';
    case 'module':
      return [item.code, item.title].filter(Boolean).join(' · ');
    case 'topic':
      return item.name || '';
    case 'link':
      return item.label || item.url || '';
    case 'lesson': {
      const day = WEEKDAY_NAMES[Number(item.dayOfWeek) % 7] || '';
      return [item.label || moduleLabel(state, item.moduleId) || 'Lektion', `${day} ${item.start || ''}`.trim()].join(' · ');
    }
    case 'checklist':
      return item.text || '';
    case 'free_day':
      return [item.label, item.from === item.to ? item.from : `${item.from}–${item.to}`].filter(Boolean).join(' · ');
    default:
      return item.title || '';
  }
}

/* ------------------------------------------------------------------ */
/* Compact rows for the model                                          */
/* ------------------------------------------------------------------ */

function excerpt(text, max = 160) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function compact(obj) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)),
  );
}

/** The fields a model needs to reason about a record, nothing internal. */
export function rowFor(state, type, item, { full = false } = {}) {
  const base = { id: item.id };
  const mod = item.moduleId ? moduleLabel(state, item.moduleId) : '';
  switch (type) {
    case 'program':
      return compact({ ...base, name: item.name, code: item.code, current: state.settings?.currentProgramId === item.id || undefined });
    case 'module':
      return compact({ ...base, code: item.code, title: item.title, programId: item.programId });
    case 'topic':
      return compact({ ...base, name: item.name, moduleId: item.moduleId, module: mod });
    case 'note':
      return compact({
        ...base,
        title: item.title,
        type: item.type !== 'note' ? item.type : undefined,
        moduleId: item.moduleId,
        module: mod,
        topicId: item.topicId,
        ...(full ? { body: String(item.body || '').slice(0, MAX_BODY) } : { excerpt: excerpt(item.body) }),
        updated: item.updatedAt ? new Date(item.updatedAt).toISOString().slice(0, 10) : undefined,
      });
    case 'homework':
      return compact({
        ...base,
        title: item.title,
        dueDate: item.dueDate,
        done: item.done ? true : undefined,
        important: item.important ? true : undefined,
        moduleId: item.moduleId,
        module: mod,
        estimateMinutes: item.estimateMinutes,
        subtasks: full || item.subtasks?.length ? (item.subtasks || []).map((s) => (s.done ? `[x] ${s.text}` : `[ ] ${s.text}`)) : undefined,
        recurrence: item.recurrence ? recurrenceValue(item.recurrence) : undefined,
      });
    case 'exam':
      return compact({
        ...base,
        title: item.title,
        date: item.date,
        time: item.time,
        durationMinutes: item.durationMinutes,
        moduleId: item.moduleId,
        module: mod,
        grade: item.grade,
        gradeNote: item.gradeNote,
        notes: full ? item.notes : excerpt(item.notes),
      });
    case 'link':
      return compact({ ...base, label: item.label, url: item.url, kind: item.kind, moduleId: item.moduleId, module: mod });
    case 'lesson':
      return compact({
        ...base,
        dayOfWeek: item.dayOfWeek,
        day: WEEKDAY_NAMES[Number(item.dayOfWeek) % 7],
        start: item.start,
        end: item.end,
        label: item.label,
        moduleId: item.moduleId,
        module: mod,
        room: item.room,
      });
    case 'session':
      return compact({
        ...base,
        title: item.title,
        date: item.date,
        start: item.start,
        minutes: item.minutes,
        status: item.status,
        homeworkId: item.homeworkId,
        examId: item.examId,
        module: mod,
      });
    case 'checklist':
      return compact({ ...base, text: item.text, kind: item.kind !== 'custom' ? item.kind : undefined });
    case 'free_day':
      return compact({ ...base, from: item.from, to: item.to, label: item.label });
    default:
      return base;
  }
}

/* ------------------------------------------------------------------ */
/* Tool definitions                                                    */
/* ------------------------------------------------------------------ */

function fieldDoc(type) {
  const spec = ENTITY_TYPES[type];
  const fields = Object.entries(spec.fields).map(([name, f]) => {
    let kind = f.kind;
    if (f.kind === 'enum') kind = f.values.join('|');
    if (f.kind === 'ref') kind = `id von ${f.to}`;
    if (f.kind === 'date') kind = 'YYYY-MM-DD';
    if (f.kind === 'time') kind = 'HH:MM';
    return `${name}${f.required ? '*' : ''} (${kind}${f.hint ? `; ${f.hint}` : ''})`;
  });
  return `- ${type} [${spec.ops.join(', ')}]: ${fields.join(', ')}`;
}

const TYPE_DOC = TYPE_NAMES.map(fieldDoc).join('\n');

const typeParam = { type: 'string', enum: TYPE_NAMES, description: 'Art des Eintrags' };

export const AI_TOOLS = [
  {
    name: 'get_overview',
    description:
      'Überblick über Study Hub: heutiges Datum, Programme, alle Module mit ids, Anzahl Einträge, die nächsten Fristen und die heutigen Lektionen. Rufe das zuerst auf, wenn du ids brauchst.',
    parameters: { type: 'object', properties: {}, required: [] },
    access: 'read',
  },
  {
    name: 'list_items',
    description:
      'Listet Einträge einer Art, optional gefiltert. Notizen erscheinen gekürzt; den ganzen Text liefert get_item.',
    parameters: {
      type: 'object',
      properties: {
        type: typeParam,
        moduleId: { type: 'string', description: 'Nur Einträge dieses Moduls' },
        query: { type: 'string', description: 'Textsuche im Titel' },
        status: { type: 'string', enum: ['open', 'done', 'all'], description: 'Hausaufgaben: offen/erledigt (Standard all)' },
        from: { type: 'string', description: 'Ab Datum YYYY-MM-DD (Fälligkeit/Datum)' },
        to: { type: 'string', description: 'Bis Datum YYYY-MM-DD' },
      },
      required: ['type'],
    },
    access: 'read',
  },
  {
    name: 'get_item',
    description: 'Ein Eintrag vollständig, z. B. der ganze Text einer Notiz.',
    parameters: {
      type: 'object',
      properties: { type: typeParam, id: { type: 'string' } },
      required: ['type', 'id'],
    },
    access: 'read',
  },
  {
    name: 'search',
    description: 'Volltextsuche über Notizen, Hausaufgaben, Module, Prüfungen und Links.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    access: 'read',
  },
  {
    name: 'get_agenda',
    description:
      'Kalender für einen Zeitraum (max. 42 Tage): pro Tag Lektionen, Prüfungen, fällige Hausaufgaben, geplante Lernblöcke und freie Tage.',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'YYYY-MM-DD, Standard heute' },
        to: { type: 'string', description: 'YYYY-MM-DD, Standard +13 Tage' },
      },
      required: [],
    },
    access: 'read',
  },
  {
    name: 'create_item',
    description: `Legt einen Eintrag an. Felder je Art (* = Pflicht):\n${TYPE_DOC}`,
    parameters: {
      type: 'object',
      properties: {
        type: typeParam,
        fields: { type: 'object', description: 'Feldwerte des neuen Eintrags', additionalProperties: true },
      },
      required: ['type', 'fields'],
    },
    access: 'write',
  },
  {
    name: 'update_item',
    description:
      'Ändert Felder eines bestehenden Eintrags. Nur die zu ändernden Felder senden. Hausaufgabe erledigen: fields {done: true}. Ein Feld leeren: null.',
    parameters: {
      type: 'object',
      properties: {
        type: typeParam,
        id: { type: 'string' },
        fields: { type: 'object', additionalProperties: true },
      },
      required: ['type', 'id', 'fields'],
    },
    access: 'write',
  },
  {
    name: 'delete_item',
    description: 'Löscht einen Eintrag. Der Nutzer bestätigt das. Ein Modul löscht alles darin mit.',
    parameters: {
      type: 'object',
      properties: { type: typeParam, id: { type: 'string' } },
      required: ['type', 'id'],
    },
    access: 'write',
  },
];

export function toolByName(name) {
  return AI_TOOLS.find((t) => t.name === name) || null;
}

/* ------------------------------------------------------------------ */
/* System prompt                                                       */
/* ------------------------------------------------------------------ */

/** The next two weeks spelled out, so "nächsten Freitag" needs no maths. */
export function dateCheatSheet(now = new Date()) {
  const today = todayKey(now);
  const lines = [];
  for (let i = 0; i < 14; i++) {
    const key = addDays(today, i);
    const d = new Date(`${key}T00:00:00`);
    lines.push(`${WEEKDAY_NAMES[d.getDay()]} ${key}${i === 0 ? ' (heute)' : i === 1 ? ' (morgen)' : ''}`);
  }
  return lines.join(', ');
}

export function agentSystemPrompt(now = new Date()) {
  return [
    'Du bist der Assistent in Study Hub, der Lern-App des Nutzers. Antworte auf Deutsch, ruhig und knapp.',
    'Du arbeitest mit den echten Daten der App über Werkzeuge: lesen (get_overview, list_items, get_item, search, get_agenda) und ändern (create_item, update_item, delete_item).',
    'Regeln:',
    '- Hole dir Daten mit den Werkzeugen, statt zu raten. Erfinde keine ids; suche sie vorher.',
    '- Wenn der Nutzer etwas anlegen, verschieben, ändern oder löschen möchte, führe es mit den Werkzeugen aus, statt nur einen Vorschlag zu schreiben.',
    '- Ordne Einträge dem passenden Modul zu, wenn eines klar passt (moduleId aus get_overview).',
    '- Daten immer als YYYY-MM-DD, Zeiten als HH:MM.',
    '- Der Nutzer sieht Änderungen und bestätigt größere davon. Wurde eine Änderung abgelehnt, wiederhole sie nicht.',
    '- Fasse am Ende in ein bis drei Sätzen zusammen, was du getan hast oder was du gefunden hast.',
    `Heute ist ${WEEKDAY_NAMES[now.getDay()]}, ${todayKey(now)}. Die nächsten Tage: ${dateCheatSheet(now)}.`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

function fold(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss');
}

function dateOf(type, item) {
  if (type === 'homework') return item.dueDate || '';
  if (type === 'exam' || type === 'session') return item.date || '';
  if (type === 'free_day') return item.from || '';
  return '';
}

function overview(state, now) {
  const today = todayKey(now);
  const counts = Object.fromEntries(TYPE_NAMES.map((t) => [t, itemsOf(state, t).length]));
  counts.openHomework = (state.homework || []).filter((h) => !h.done).length;
  return {
    today,
    weekday: WEEKDAY_NAMES[now.getDay()],
    currentProgramId: state.settings?.currentProgramId || null,
    programs: (state.programs || []).map((p) => rowFor(state, 'program', p)),
    modules: (state.modules || []).map((m) => rowFor(state, 'module', m)),
    counts,
    nextDeadlines: upcomingDeadlines(state, { now, limit: 10 }).map((d) => ({
      kind: d.kind,
      id: d.item.id,
      title: d.item.title,
      date: d.date,
      days: d.days,
      module: moduleLabel(state, d.item.moduleId) || undefined,
    })),
    lessonsToday: lessonsOnDate(state, today).map((l) => rowFor(state, 'lesson', l)),
    freeToday: freeDayFor(state.settings, today)?.label || undefined,
  };
}

function listItems(state, args) {
  const type = args.type;
  if (!ENTITY_TYPES[type]) return { error: `Unbekannte Art "${type}". Erlaubt: ${TYPE_NAMES.join(', ')}` };
  let items = [...itemsOf(state, type)];
  if (args.moduleId) items = items.filter((e) => e.moduleId === args.moduleId);
  if (args.query) {
    const q = fold(args.query);
    items = items.filter((e) => fold(itemTitle(state, type, e)).includes(q) || fold(e.body).includes(q));
  }
  if (type === 'homework' && (args.status === 'open' || args.status === 'done')) {
    items = items.filter((h) => !!h.done === (args.status === 'done'));
  }
  if (args.from && isValidDateKey(args.from)) items = items.filter((e) => dateOf(type, e) && dateOf(type, e) >= args.from);
  if (args.to && isValidDateKey(args.to)) items = items.filter((e) => dateOf(type, e) && dateOf(type, e) <= args.to);
  if (['homework', 'exam', 'session', 'free_day'].includes(type)) {
    items.sort((a, b) => (dateOf(type, a) || '9999').localeCompare(dateOf(type, b) || '9999'));
  } else if (type === 'note') {
    items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } else if (type === 'lesson') {
    items.sort((a, b) => a.dayOfWeek - b.dayOfWeek || String(a.start).localeCompare(String(b.start)));
  }
  const total = items.length;
  return {
    type,
    total,
    items: items.slice(0, MAX_LIST).map((e) => rowFor(state, type, e)),
    ...(total > MAX_LIST ? { note: `Nur die ersten ${MAX_LIST} von ${total}. Filtere genauer.` } : {}),
  };
}

function agenda(state, args, now) {
  const today = todayKey(now);
  const from = isValidDateKey(args.from) ? args.from : today;
  let to = isValidDateKey(args.to) ? args.to : addDays(from, 13);
  if (to < from) to = from;
  if (addDays(from, 41) < to) to = addDays(from, 41);
  const days = [];
  for (let key = from; key <= to; key = addDays(key, 1)) {
    const d = new Date(`${key}T00:00:00`);
    const free = freeDayFor(state.settings, key);
    const day = compact({
      date: key,
      weekday: WEEKDAY_NAMES[d.getDay()],
      free: free ? free.label || 'frei' : undefined,
      lessons: lessonsOnDate(state, key).map((l) => `${l.start}–${l.end} ${itemTitle(state, 'lesson', l).split(' · ')[0]}`),
      exams: (state.exams || []).filter((e) => e.date === key).map((e) => rowFor(state, 'exam', e)),
      homeworkDue: (state.homework || []).filter((h) => h.dueDate === key).map((h) => rowFor(state, 'homework', h)),
      sessions: (state.sessions || []).filter((s) => s.date === key).map((s) => rowFor(state, 'session', s)),
    });
    days.push(day);
  }
  const overdue = (state.homework || []).filter((h) => !h.done && h.dueDate && h.dueDate < from);
  return { from, to, days, ...(overdue.length ? { overdueHomework: overdue.map((h) => rowFor(state, 'homework', h)) } : {}) };
}

/** Run a read tool against a state snapshot. Returns a JSON-able value. */
export function runReadTool(state, name, args = {}, now = new Date()) {
  switch (name) {
    case 'get_overview':
      return overview(state, now);
    case 'list_items':
      return listItems(state, args);
    case 'get_item': {
      if (!ENTITY_TYPES[args.type]) return { error: `Unbekannte Art "${args.type}".` };
      const item = findItem(state, args.type, args.id);
      return item ? rowFor(state, args.type, item, { full: true }) : { error: `Kein Eintrag ${args.type} mit id "${args.id}".` };
    }
    case 'search': {
      const result = searchAll(state, args.query || '', 10);
      const map = { notes: 'note', homework: 'homework', modules: 'module', exams: 'exam', links: 'link' };
      return Object.fromEntries(
        Object.entries(result).map(([key, list]) => [key, list.map((e) => rowFor(state, map[key], e))]),
      );
    }
    case 'get_agenda':
      return agenda(state, args, now);
    default:
      return { error: `Unbekanntes Werkzeug "${name}".` };
  }
}

/* ------------------------------------------------------------------ */
/* Planning writes                                                     */
/* ------------------------------------------------------------------ */

/** Resolve a module given by id, code or title (models often use the code). */
function resolveRef(state, to, value) {
  if (value === null || value === '') return { value: null };
  const list = itemsOf(state, to);
  const raw = String(value);
  if (list.some((e) => e.id === raw)) return { value: raw };
  if (to === 'module') {
    const q = fold(raw);
    const hit =
      list.find((m) => fold(m.code) === q) ||
      list.find((m) => fold(m.title) === q) ||
      list.find((m) => fold(`${m.code} · ${m.title}`) === q);
    if (hit) return { value: hit.id };
  }
  return { error: `${to} "${raw}" gibt es nicht. Hole die id mit get_overview oder list_items.` };
}

function cleanField(state, name, field, value) {
  if (value === null || value === undefined) {
    if (field.nullable || field.kind === 'ref' || field.kind === 'time') return { value: field.kind === 'time' ? '' : null };
    if (field.kind === 'text' || field.kind === 'longtext') return { value: '' };
    return { error: `${name} darf nicht leer sein.` };
  }
  switch (field.kind) {
    case 'text':
      return { value: String(value).trim().slice(0, 300) };
    case 'longtext':
      return { value: String(value).slice(0, 100000) };
    case 'url': {
      const text = String(value).trim();
      return /^(https?:|mailto:|onenote:|msteams:)/i.test(text) ? { value: text } : { value: `https://${text}` };
    }
    case 'date':
      return isValidDateKey(String(value)) ? { value: String(value) } : { error: `${name} muss ein Datum YYYY-MM-DD sein, nicht "${value}".` };
    case 'time':
      return value === '' || TIME_RE.test(String(value)) ? { value: String(value) } : { error: `${name} muss HH:MM sein.` };
    case 'int': {
      const n = Math.round(Number(value));
      if (!Number.isFinite(n) || n < field.min || n > field.max) return { error: `${name} muss eine Zahl von ${field.min} bis ${field.max} sein.` };
      return { value: n };
    }
    case 'grade': {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 1 || n > 6) return { error: `${name} muss eine Note von 1 bis 6 sein.` };
      return { value: Math.round(n * 100) / 100 };
    }
    case 'bool':
      if (typeof value === 'boolean') return { value };
      if (value === 'true' || value === 'false') return { value: value === 'true' };
      return { error: `${name} muss true oder false sein.` };
    case 'enum':
      return field.values.includes(value) ? { value } : { error: `${name} muss einer von ${field.values.join(', ')} sein.` };
    case 'color':
      return COLOR_RE.test(String(value)) ? { value: String(value) } : { error: `${name} muss eine Farbe wie #4f46e5 sein.` };
    case 'ref':
      return resolveRef(state, field.to, value);
    case 'subtasks': {
      if (!Array.isArray(value)) return { error: `${name} muss eine Liste sein.` };
      return {
        value: value
          .map((s, i) => (typeof s === 'string' ? { id: `st-ai-${i}`, text: s, done: false } : s && { id: s.id || `st-ai-${i}`, text: String(s.text || ''), done: s.done === true }))
          .filter((s) => s && s.text.trim()),
      };
    }
    default:
      return { value };
  }
}

function cleanFields(state, type, fields, { creating }) {
  const spec = ENTITY_TYPES[type];
  const input = fields && typeof fields === 'object' && !Array.isArray(fields) ? fields : {};
  const out = {};
  const unknown = Object.keys(input).filter((k) => !spec.fields[k]);
  if (unknown.length) {
    return { error: `Unbekannte Felder für ${type}: ${unknown.join(', ')}. Erlaubt: ${Object.keys(spec.fields).join(', ')}.` };
  }
  for (const [name, field] of Object.entries(spec.fields)) {
    if (!(name in input)) {
      if (creating && field.required) return { error: `Pflichtfeld ${name} fehlt für ${type}.` };
      continue;
    }
    const result = cleanField(state, name, field, input[name]);
    if (result.error) return { error: result.error };
    if (creating && field.required && (result.value === '' || result.value === null)) {
      return { error: `Pflichtfeld ${name} darf nicht leer sein.` };
    }
    out[name] = result.value;
  }
  if (!creating && !Object.keys(out).length) return { error: 'Keine Felder zum Ändern angegeben.' };
  return { fields: out };
}

function showValue(state, name, value, field) {
  if (value === null || value === undefined || value === '') return '—';
  if (field?.kind === 'date') return formatDate(value, 'short') || value;
  if (field?.kind === 'bool') return value ? 'ja' : 'nein';
  if (field?.kind === 'ref') return itemTitle(state, field.to, findItem(state, field.to, value)) || value;
  if (field?.kind === 'longtext') return `${String(value).length} Zeichen`;
  if (field?.kind === 'subtasks') return `${value.length} Teilschritte`;
  if (name === 'dayOfWeek') return WEEKDAY_NAMES[Number(value) % 7];
  return String(value);
}

const FIELD_LABELS = {
  title: 'Titel', name: 'Name', code: 'Kürzel', body: 'Text', moduleId: 'Modul', topicId: 'Thema',
  dueDate: 'Fällig', date: 'Datum', time: 'Zeit', start: 'Beginn', end: 'Ende', done: 'Erledigt',
  important: 'Wichtig', estimateMinutes: 'Dauer (Min.)', minutes: 'Minuten', durationMinutes: 'Dauer (Min.)',
  notes: 'Vorbereitung', grade: 'Note', gradeNote: 'Notiz zur Note', label: 'Bezeichnung', url: 'Adresse',
  room: 'Raum', dayOfWeek: 'Wochentag', status: 'Status', text: 'Text', from: 'Von', to: 'Bis',
  subtasks: 'Teilschritte', recurrence: 'Wiederholung', type: 'Typ', kind: 'Art', accent: 'Farbe', color: 'Farbe',
  programId: 'Programm', homeworkId: 'Hausaufgabe', examId: 'Prüfung',
};

function describeFields(state, type, fields) {
  const spec = ENTITY_TYPES[type];
  return Object.entries(fields)
    .filter(([name]) => name !== 'title' && name !== 'name' && name !== 'text' && name !== 'label')
    .map(([name, value]) => `${FIELD_LABELS[name] || name}: ${showValue(state, name, value, spec.fields[name])}`);
}

/**
 * Validate one write tool call against the current state and describe it.
 * Returns {error} for the model to correct, or {action} that
 * services/ai/actions.js can execute. Nothing is changed here.
 *
 * action: {op, type, id, fields, title, lines: string[], significant, warning?}
 */
export function planWrite(state, name, args = {}) {
  const op = { create_item: 'create', update_item: 'update', delete_item: 'delete' }[name];
  if (!op) return { error: `Unbekanntes Werkzeug "${name}".` };
  const type = args.type;
  const spec = ENTITY_TYPES[type];
  if (!spec) return { error: `Unbekannte Art "${type}". Erlaubt: ${TYPE_NAMES.join(', ')}.` };
  if (!spec.ops.includes(op)) {
    return { error: `${type} kann nicht ${op === 'create' ? 'angelegt' : op === 'update' ? 'geändert' : 'gelöscht'} werden. Möglich: ${spec.ops.join(', ')}.` };
  }

  if (op === 'create') {
    const cleaned = cleanFields(state, type, args.fields, { creating: true });
    if (cleaned.error) return { error: cleaned.error };
    const title = itemTitle(state, type, cleaned.fields) || spec.label;
    return {
      action: {
        op,
        type,
        id: null,
        fields: cleaned.fields,
        title,
        lines: describeFields(state, type, cleaned.fields),
        significant: false,
      },
    };
  }

  const item = findItem(state, type, args.id);
  if (!item) return { error: `Kein Eintrag ${type} mit id "${args.id}". Suche die id zuerst.` };
  const title = itemTitle(state, type, item) || spec.label;

  if (op === 'delete') {
    let warning = '';
    if (type === 'module') {
      const children = ['notes', 'homework', 'exams', 'links', 'lessons', 'topics']
        .map((c) => (state[c] || []).filter((e) => e.moduleId === item.id).length)
        .reduce((a, b) => a + b, 0);
      if (children) warning = `Löscht auch ${children} Einträge in diesem Modul.`;
    }
    if (type === 'checklist' && item.kind === 'studied') return { error: 'Dieser Punkt gehört fest zur Checkliste.' };
    return { action: { op, type, id: item.id, fields: {}, title, lines: [], significant: true, warning } };
  }

  const cleaned = cleanFields(state, type, args.fields, { creating: false });
  if (cleaned.error) return { error: cleaned.error };
  const changes = Object.entries(cleaned.fields).filter(([key, value]) => {
    const before = key === 'recurrence' ? recurrenceValue(item.recurrence) : item[key];
    return JSON.stringify(before ?? null) !== JSON.stringify(value ?? null);
  });
  if (!changes.length) return { error: 'Diese Werte sind schon gesetzt. Nichts zu ändern.' };
  const fields = Object.fromEntries(changes);
  const lines = changes.map(([key, value]) => {
    const field = spec.fields[key];
    const before = key === 'recurrence' ? recurrenceValue(item.recurrence) : item[key];
    if (field.kind === 'longtext') {
      return `${FIELD_LABELS[key] || key}: ersetzt (${String(before || '').length} → ${String(value).length} Zeichen)`;
    }
    return `${FIELD_LABELS[key] || key}: ${showValue(state, key, before, field)} → ${showValue(state, key, value, field)}`;
  });
  // Rewriting a note's text or title can lose work: always ask.
  const significant = type === 'note' && ('body' in fields || 'title' in fields);
  return { action: { op, type, id: item.id, fields, title, lines, significant } };
}

/** Whether a batch of planned writes needs the user's OK before it runs. */
export function needsConfirmation(actions, { confirmAll = false } = {}) {
  if (!actions.length) return false;
  if (confirmAll) return true;
  return actions.length > 3 || actions.some((a) => a.significant);
}

export function actionVerb(action) {
  const label = ENTITY_TYPES[action.type]?.label || action.type;
  if (action.op === 'create') return `${label} anlegen`;
  if (action.op === 'delete') return `${label} löschen`;
  return `${label} ändern`;
}
