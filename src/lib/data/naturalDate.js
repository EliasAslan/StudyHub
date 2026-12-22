/**
 * Unified smart-writing parser for Study Hub.
 *
 * Pure and zero-DOM: understands German & English shorthand for dates,
 * relative dates, weekdays, clock times, durations, importance, and the
 * user's own school modules/subjects.
 *
 * Also surfaces structured `tokens` with `ambiguous` / `alternatives` so the
 * UI can show clickable chips, resolve collisions (e.g. `FR` = Freitag vs.
 * Modul Französisch), and let the user keep any token as literal text.
 */

import { addDays, todayKey, dateKey, isValidDateKey, formatDate } from './dates.js';

export const WEEKDAYS = [
  { dow: 1, label: 'Montag', keys: ['mo', 'montag', 'mon', 'monday'] },
  { dow: 2, label: 'Dienstag', keys: ['di', 'dienstag', 'tue', 'tues', 'tuesday'] },
  { dow: 3, label: 'Mittwoch', keys: ['mi', 'mittwoch', 'wed', 'wednesday'] },
  { dow: 4, label: 'Donnerstag', keys: ['do', 'donnerstag', 'thu', 'thur', 'thurs', 'thursday'] },
  { dow: 5, label: 'Freitag', keys: ['fr', 'freitag', 'fri', 'friday'] },
  { dow: 6, label: 'Samstag', keys: ['sa', 'samstag', 'sat', 'saturday'] },
  { dow: 7, label: 'Sonntag', keys: ['so', 'sonntag', 'sun', 'sunday'] },
];

const WEEKDAY_MAP = new Map();
for (const wd of WEEKDAYS) {
  for (const k of wd.keys) {
    WEEKDAY_MAP.set(k, wd);
    if (k.length <= 4) WEEKDAY_MAP.set(`${k}.`, wd);
  }
}

const MONTHS = new Map([
  ['jan', 1], ['jan.', 1], ['januar', 1], ['january', 1], ['jän', 1], ['jänner', 1],
  ['feb', 2], ['feb.', 2], ['februar', 2], ['february', 2],
  ['mär', 3], ['mär.', 3], ['maer', 3], ['märz', 3], ['maerz', 3], ['mar', 3], ['mar.', 3], ['march', 3],
  ['apr', 4], ['apr.', 4], ['april', 4],
  ['mai', 5], ['may', 5],
  ['jun', 6], ['jun.', 6], ['juni', 6], ['june', 6],
  ['jul', 7], ['jul.', 7], ['juli', 7], ['july', 7],
  ['aug', 8], ['aug.', 8], ['august', 8],
  ['sep', 9], ['sep.', 9], ['sept', 9], ['sept.', 9], ['september', 9],
  ['okt', 10], ['okt.', 10], ['oktober', 10], ['oct', 10], ['oct.', 10], ['october', 10],
  ['nov', 11], ['nov.', 11], ['november', 11],
  ['dez', 12], ['dez.', 12], ['dezember', 12], ['dec', 12], ['dec.', 12], ['december', 12],
]);

/** Common Swiss/German school subject abbreviations mapped to stem prefixes. */
const SUBJECT_ALIASES = {
  mathe: ['mathematik', 'math'],
  math: ['mathematik', 'mathe'],
  franz: ['französisch', 'franzoesisch', 'french'],
  engl: ['englisch', 'english'],
  deu: ['deutsch', 'german'],
  deutsch: ['deutsch'],
  bio: ['biologie', 'biology'],
  chem: ['chemie', 'chemistry'],
  phys: ['physik', 'physics'],
  gesch: ['geschichte', 'history'],
  geo: ['geografie', 'geographie', 'geography'],
  info: ['informatik', 'computer science'],
  wirt: ['wirtschaft', 'economics'],
  wirtschaft: ['wirtschaft'],
  recht: ['recht'],
  abu: ['allgemeinbildung', 'abu'],
  sport: ['sport'],
  musik: ['musik', 'music'],
  kunst: ['kunst', 'bildnerisches'],
};

const DATE_PREFIXES = new Set(['bis', 'am', 'on', 'by', 'für', 'fuer']);
const TIME_PREFIXES = new Set(['um', 'at', '@']);
/** Words that soften a duration: "ca. 30 min", "etwa 1 Stunde". */
const APPROX_WORDS = new Set(['ca', 'ca.', 'circa', 'zirka', 'etwa', 'ungefähr', 'ungefaehr', 'rund', 'ungef', 'about', 'approx', '~']);

function pad2(n) {
  return String(n).padStart(2, '0');
}

function stripEdgePunct(word) {
  return String(word || '').replace(/^[(["']+/, '').replace(/[,;!?)\]"']+$/, '');
}

function stripDatePunct(word) {
  return String(word || '').replace(/^[(["']+/, '').replace(/[,;!?)\]"']+$/, '');
}

export function isoDow(key) {
  const [y, m, d] = key.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 ? 7 : day;
}

/** Next date that falls on ISO weekday `dow` (1=Mon..7=Sun). */
export function nextWeekday(today, dow, { nextWeek = false, includeToday = false } = {}) {
  let diff = (dow - isoDow(today) + 7) % 7;
  if (diff === 0 && !includeToday) diff = 7;
  if (nextWeek) {
    // "nächsten Freitag": strictly in the next ISO week if diff is still this week.
    const daysToNextMon = 8 - isoDow(today);
    const nextMon = addDays(today, daysToNextMon);
    return addDays(nextMon, dow - 1);
  }
  return addDays(today, diff);
}

/**
 * Explicit date parser:
 * - ISO `YYYY-MM-DD`
 * - Swiss/EU `D.M.`, `D.M`, `D.M.YY`, `D.M.YYYY`
 * - Slash `D/M`, `D/M/YY`, `D/M/YYYY`
 * Past dates without a year roll over to next year.
 */
export function parseExplicitDate(text, today) {
  const s = stripDatePunct(text).toLowerCase();
  if (!s) return null;
  if (isValidDateKey(s)) return s;
  const m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4})?)?$/.exec(s);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  const hasYear = Boolean(m[3]);
  let year = hasYear ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
  let key = `${year}-${pad2(month)}-${pad2(day)}`;
  if (!isValidDateKey(key)) return null;
  if (!hasYear && key < today) {
    year += 1;
    key = `${year}-${pad2(month)}-${pad2(day)}`;
  }
  return isValidDateKey(key) ? key : null;
}

/** Parse "12. Dezember" / "12 Dez" / "5. Jan 2027". */
export function parseMonthNameDate(dayTok, monthTok, yearTok, today) {
  const dm = /^(\d{1,2})\.?$/.exec(stripDatePunct(dayTok || ''));
  if (!dm) return null;
  const month = MONTHS.get(stripDatePunct(monthTok || '').toLowerCase());
  if (!month) return null;
  const day = Number(dm[1]);
  const ym = /^(\d{2}|\d{4})$/.exec(stripDatePunct(yearTok || ''));
  const hasYear = Boolean(ym);
  let year = hasYear ? Number(ym[1].length === 2 ? `20${ym[1]}` : ym[1]) : Number(today.slice(0, 4));
  let key = `${year}-${pad2(month)}-${pad2(day)}`;
  if (!isValidDateKey(key)) return null;
  if (!hasYear && key < today) {
    year += 1;
    key = `${year}-${pad2(month)}-${pad2(day)}`;
  }
  return isValidDateKey(key) ? { date: key, usedYear: hasYear } : null;
}

/**
 * Parse a clock time from token (and optional neighbors):
 * - "08:15", "8:15", "14:00h", "14:00uhr", "um 14:30", "14:30 Uhr"
 * - "14 Uhr", "um 14 Uhr", "14uhr"
 * - "um 14.30" or "14.30 Uhr" (dot form only when disambiguated from dates)
 * Returns `{ time: 'HH:MM', hours, minutes, consumePrev, consumeNext }` or null.
 */
export function parseClockTime(raw, prevRaw = '', nextRaw = '') {
  const w = stripEdgePunct(raw).toLowerCase();
  const prev = stripEdgePunct(prevRaw).toLowerCase();
  const next = stripEdgePunct(nextRaw).toLowerCase();
  const hasTimePrefix = TIME_PREFIXES.has(prev);
  const nextIsUhr = next === 'uhr' || next === 'h';

  const colon = /^([01]?\d|2[0-3]):([0-5]\d)(?:h|uhr)?$/.exec(w);
  if (colon) {
    const hours = Number(colon[1]);
    const minutes = Number(colon[2]);
    return {
      time: `${pad2(hours)}:${pad2(minutes)}`,
      hours,
      minutes,
      consumePrev: hasTimePrefix,
      consumeNext: nextIsUhr,
    };
  }

  // "14.30" only when preceded by "um"/"at" or followed by "Uhr"
  if (hasTimePrefix || nextIsUhr) {
    const dot = /^([01]?\d|2[0-3])\.([0-5]\d)(?:h|uhr)?$/.exec(w);
    if (dot) {
      const hours = Number(dot[1]);
      const minutes = Number(dot[2]);
      return {
        time: `${pad2(hours)}:${pad2(minutes)}`,
        hours,
        minutes,
        consumePrev: hasTimePrefix,
        consumeNext: nextIsUhr,
      };
    }
  }

  // "14uhr" compact
  const compactUhr = /^([01]?\d|2[0-3])uhr$/.exec(w);
  if (compactUhr) {
    const hours = Number(compactUhr[1]);
    return {
      time: `${pad2(hours)}:00`,
      hours,
      minutes: 0,
      consumePrev: hasTimePrefix,
      consumeNext: false,
    };
  }

  // "14 Uhr" / "um 14 Uhr"
  if (/^\d{1,2}$/.test(w) && next === 'uhr') {
    const hours = Number(w);
    if (hours >= 0 && hours <= 23) {
      return {
        time: `${pad2(hours)}:00`,
        hours,
        minutes: 0,
        consumePrev: hasTimePrefix,
        consumeNext: true,
      };
    }
  }

  return null;
}

/**
 * Parse a clock range starting at `words[0]`: "14-16 Uhr", "14:00–15:30",
 * "von 14 bis 16 Uhr". Plain number ranges ("S. 84-86") are not times.
 * Returns `{ time, end, minutes, count }` (count = words used) or null.
 */
export function parseClockRange(words) {
  const m = /^(?:(?:von|um|at|@)\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(uhr)?\s*(?:-|–|—|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(uhr)?(?=[,;!?)]*(?:\s|$))/i.exec(words.join(' '));
  if (!m) return null;
  const [text, h1, m1 = '00', uhr1, h2, m2 = '00', uhr2] = m;
  // Without "Uhr" only a colon says that this is a time.
  if (!uhr1 && !uhr2 && !(/:/.test(text) && Number(m1) % 5 === 0)) return null;
  const from = Number(h1) * 60 + Number(m1);
  const to = Number(h2) * 60 + Number(m2);
  if (Number(m1) > 59 || Number(m2) > 59 || to > 24 * 60 || to <= from) return null;
  const clock = (h, min) => `${pad2(h)}:${min}`;
  return { time: clock(h1, m1), end: clock(h2, m2), minutes: to - from, count: text.trim().split(/\s+/).length };
}

/**
 * Parse a standalone date phrase (used by DatePicker.svelte).
 * Returns '' for empty input, 'YYYY-MM-DD' for valid date, or null if invalid.
 */
export function parseDatePhrase(raw, now = new Date()) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const today = todayKey(now);
  const low = s.toLowerCase();

  if (low === 'heute' || low === 'today') return today;
  if (low === 'morgen' || low === 'tomorrow') return addDays(today, 1);
  if (low === 'übermorgen' || low === 'uebermorgen') return addDays(today, 2);
  if (low === 'gestern' || low === 'yesterday') return addDays(today, -1);
  if (low === 'ende woche' || low === 'wochenende' || low === 'weekend') {
    return nextWeekday(today, 5, { includeToday: true });
  }

  // Direct explicit date (including D-M-YYYY via DatePicker convention)
  const explicit = parseExplicitDate(s, today);
  if (explicit) return explicit;
  const dashEu = /^(\d{1,2})-(\d{1,2})(?:-(\d{2}|\d{4}))?$/.exec(low);
  if (dashEu) {
    const res = parseExplicitDate(`${dashEu[1]}.${dashEu[2]}.${dashEu[3] || ''}`, today);
    if (res) return res;
  }

  // Delegate multi-word / weekday / month-name phrases to parseCapture with date-only
  const words = s.split(/\s+/).filter(Boolean);
  const parsed = parseCapture(s, {}, now, {
    allow: { date: true, time: false, module: false, estimate: false, important: false },
  });
  // Only accept if the whole phrase was consumed as the date
  if (parsed.dueDate && parsed.title === '' && words.length > 0) {
    return parsed.dueDate;
  }
  return null;
}

/** Match a single token against `state.modules` (code, #code, title, aliases). */
export function matchModuleToken(raw, modules = []) {
  if (!modules.length) return null;
  const cleaned = stripEdgePunct(raw);
  if (!cleaned) return null;
  const isHash = cleaned.startsWith('#');
  const bare = isHash ? cleaned.slice(1) : cleaned;
  const low = bare.toLowerCase();
  if (!low) return null;

  // 1. Explicit #code or #title match
  if (isHash) {
    const byCode = modules.find((m) => m.code && m.code.toLowerCase() === low);
    if (byCode) return { mod: byCode, confidence: 'explicit' };
    const byTitle = modules.find((m) => m.title && m.title.toLowerCase() === low);
    if (byTitle) return { mod: byTitle, confidence: 'explicit' };
    if (low.length >= 3) {
      const byPrefix = modules.find((m) => m.title && m.title.toLowerCase().startsWith(low));
      if (byPrefix) return { mod: byPrefix, confidence: 'explicit' };
    }
    return null;
  }

  // 2. Exact module code match (digits like M294, ALL CAPS like DE/FR/MA, or 3+ char code)
  const byCode = modules.find((m) => m.code && m.code.toLowerCase() === low);
  if (byCode && (/\d/.test(low) || (bare.length >= 2 && bare === bare.toUpperCase() && /[A-ZÄÖÜ]/.test(bare)))) {
    return { mod: byCode, confidence: 'code' };
  }

  // 3. Exact module title match (case-insensitive, min 3 chars so short words don't misfire)
  if (low.length >= 3) {
    const byTitle = modules.find((m) => m.title && m.title.toLowerCase() === low);
    if (byTitle) return { mod: byTitle, confidence: 'title' };
  }

  // 4. Known subject aliases (e.g. "Mathe" → "Mathematik", "Franz" → "Französisch")
  const stems = SUBJECT_ALIASES[low];
  if (stems) {
    const byAlias = modules.find((m) => {
      const t = (m.title || '').toLowerCase();
      const c = (m.code || '').toLowerCase();
      return stems.some((stem) => t === stem || t.startsWith(stem) || c === stem);
    });
    if (byAlias) return { mod: byAlias, confidence: 'alias' };
  }

  // 5. Prefix match on module title (min 4 chars, e.g. "Mathe" → "Mathematik", "Front" → "Frontend")
  if (low.length >= 4) {
    const prefixMatches = modules.filter((m) => m.title && m.title.toLowerCase().startsWith(low));
    if (prefixMatches.length === 1) {
      return { mod: prefixMatches[0], confidence: 'prefix' };
    }
  }

  return null;
}

function moduleChipLabel(mod) {
  if (!mod) return '';
  if (mod.code && mod.title && mod.code.toLowerCase() !== mod.title.toLowerCase()) {
    return `${mod.code} · ${mod.title}`;
  }
  return mod.title || mod.code || 'Modul';
}

function dateChipLabel(dateStr, today) {
  if (!dateStr) return '';
  if (dateStr === today) return 'Heute';
  if (dateStr === addDays(today, 1)) return 'Morgen';
  if (dateStr === addDays(today, 2)) return 'Übermorgen';
  return formatDate(dateStr, 'weekday');
}

function formatDurationChip(minutes) {
  if (!minutes) return '';
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60} Std`;
  return `${minutes} Min`;
}

/**
 * Smart-writing parser for homework, exams, and quick capture.
 *
 * @param {string} input
 * @param {{ modules?: Array }} state
 * @param {Date} now
 * @param {{
 *   allow?: { date?: boolean, time?: boolean, range?: boolean, module?: boolean, estimate?: boolean, important?: boolean },
 *   overrides?: Record<string, string>
 * }} options
 * @returns {{
 *   title: string,
 *   dueDate: string | null,
 *   time: string | null,
 *   rangeMinutes: number | null, // length of "14-16 Uhr"; only with allow.range
 *   moduleId: string | null,
 *   important: boolean,
 *   estimateMinutes: number | null,
 *   matched: string[],
 *   tokens: Array<{
 *     id: string,
 *     raw: string,
 *     from: number,   // character range in `input`, for drawing the token in place
 *     to: number,
 *     kind: 'date'|'time'|'module'|'estimate'|'important'|'literal',
 *     label: string,
 *     value: any,
 *     ambiguous: boolean,
 *     chosen: string,
 *     alternatives: Array<{ id: string, kind: string, value: any, label: string }>
 *   }>
 * }}
 */
export function parseCapture(input, state = {}, now = new Date(), options = {}) {
  const allow = {
    date: true,
    time: true,
    range: false,
    module: true,
    estimate: true,
    important: true,
    ...(options.allow || {}),
  };
  const overrides = options.overrides || {};
  const modules = state?.modules || [];
  const today = todayKey(now);

  const out = {
    title: '',
    dueDate: null,
    time: null,
    rangeMinutes: null,
    moduleId: null,
    important: false,
    estimateMinutes: null,
    matched: [],
    tokens: [],
  };

  const found = [...String(input || '').matchAll(/\S+/g)];
  const rawWords = found.map((m) => m[0]);
  const endOf = (i) => found[i].index + rawWords[i].length;
  if (!rawWords.length) return out;

  // Track which word indices are consumed by recognized tokens.
  const used = new Array(rawWords.length).fill(false);
  const cleanAt = (idx) => (idx >= 0 && idx < rawWords.length ? stripEdgePunct(rawWords[idx]).toLowerCase() : '');
  const isFree = (start, count) => {
    if (start < 0 || start + count > rawWords.length) return false;
    for (let k = start; k < start + count; k++) if (used[k]) return false;
    return true;
  };
  const markUsed = (start, count) => {
    for (let k = start; k < start + count; k++) used[k] = true;
  };

  const tokenCounters = new Map();
  const makeId = (rawText) => {
    const base = rawText.toLowerCase();
    const n = (tokenCounters.get(base) || 0) + 1;
    tokenCounters.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  };

  const registerToken = ({ start, count, rawText, defaultOption, alternatives, ambiguous = false }) => {
    const id = makeId(rawText);
    const chosenId = overrides[id] || defaultOption.id;
    const allOptions = [
      ...alternatives,
      { id: 'literal', kind: 'literal', value: null, label: `„${rawText}“ als Text` },
    ];
    const picked = allOptions.find((o) => o.id === chosenId) || defaultOption;

    if (picked.kind !== 'literal') {
      markUsed(start, count);
      out.matched.push(rawText);
    }

    if (picked.kind === 'date' && !out.dueDate) out.dueDate = picked.value;
    else if (picked.kind === 'time' && !out.time) {
      out.time = picked.value;
      out.rangeMinutes = picked.minutes || null;
    }
    else if (picked.kind === 'module' && !out.moduleId) out.moduleId = picked.value;
    else if (picked.kind === 'estimate' && !out.estimateMinutes) out.estimateMinutes = picked.value;
    else if (picked.kind === 'important') out.important = true;

    out.tokens.push({
      id,
      raw: rawText,
      from: found[start].index,
      to: endOf(start + count - 1),
      kind: picked.kind,
      label: picked.label,
      value: picked.value,
      ...(picked.end ? { end: picked.end } : {}),
      ambiguous: ambiguous && picked.kind !== 'literal',
      chosen: picked.id,
      alternatives: allOptions,
    });
  };

  // Pass 0: Clock ranges, before "bis" can start a date
  if (allow.time && allow.range) {
    for (let i = 0; i < rawWords.length && !out.time; i++) {
      const range = parseClockRange(rawWords.slice(i, i + 6));
      if (!range) continue;
      const rawText = rawWords.slice(i, i + range.count).join(' ');
      const opt = { id: 'time', kind: 'time', value: range.time, end: range.end, minutes: range.minutes, label: `${range.time}–${range.end} Uhr` };
      registerToken({ start: i, count: range.count, rawText, defaultOption: opt, alternatives: [opt] });
      break;
    }
  }

  // Pass 1: Multi-word date phrases (highest specificity)
  if (allow.date) {
    for (let i = 0; i < rawWords.length && !out.dueDate; i++) {
      if (used[i]) continue;
      const hasPrefix = DATE_PREFIXES.has(cleanAt(i));
      const p = hasPrefix ? 1 : 0;
      const a = cleanAt(i + p);
      const b = cleanAt(i + p + 1);
      const c = cleanAt(i + p + 2);

      // "nächste woche" / "next week" / "nächsten montag..sonntag" / "next monday..sunday"
      if ((a === 'nächste' || a === 'naechste' || a === 'nächsten' || a === 'naechsten' || a === 'next') && b) {
        if (b === 'woche' || b === 'week') {
          const val = nextWeekday(today, 1);
          const count = p + 2;
          const rawText = rawWords.slice(i, i + count).join(' ');
          const opt = { id: 'date', kind: 'date', value: val, label: dateChipLabel(val, today) };
          registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
          continue;
        }
        const wd = WEEKDAY_MAP.get(b);
        if (wd) {
          const val = nextWeekday(today, wd.dow, { nextWeek: true });
          const count = p + 2;
          const rawText = rawWords.slice(i, i + count).join(' ');
          const opt = { id: 'date', kind: 'date', value: val, label: dateChipLabel(val, today) };
          registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
          continue;
        }
      }

      // "übernächste woche"
      if ((a === 'übernächste' || a === 'uebernächste' || a === 'uebernaechste') && (b === 'woche' || b === 'week')) {
        const val = addDays(nextWeekday(today, 1), 7);
        const count = p + 2;
        const rawText = rawWords.slice(i, i + count).join(' ');
        const opt = { id: 'date', kind: 'date', value: val, label: dateChipLabel(val, today) };
        registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
        continue;
      }

      // "diesen freitag" / "this friday"
      if ((a === 'diesen' || a === 'diese' || a === 'this') && b) {
        const wd = WEEKDAY_MAP.get(b);
        if (wd) {
          const val = nextWeekday(today, wd.dow, { includeToday: true });
          const count = p + 2;
          const rawText = rawWords.slice(i, i + count).join(' ');
          const opt = { id: 'date', kind: 'date', value: val, label: dateChipLabel(val, today) };
          registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
          continue;
        }
      }

      // "ende woche"
      if (a === 'ende' && b === 'woche') {
        const val = nextWeekday(today, 5, { includeToday: true });
        const count = p + 2;
        const rawText = rawWords.slice(i, i + count).join(' ');
        const opt = { id: 'date', kind: 'date', value: val, label: dateChipLabel(val, today) };
        registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
        continue;
      }

      // "in 3 tagen" / "in 2 wochen" / "in 3 days" / "in 2 weeks"
      if (a === 'in' && /^\d{1,3}$/.test(b) && /^(tag|tage|tagen|day|days|woche|wochen|week|weeks)$/.test(c)) {
        const n = Number(b);
        const isWeeks = /^(woche|week)/.test(c);
        const val = addDays(today, isWeeks ? n * 7 : n);
        const count = p + 3;
        const rawText = rawWords.slice(i, i + count).join(' ');
        const opt = { id: 'date', kind: 'date', value: val, label: dateChipLabel(val, today) };
        registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
        continue;
      }

      // "12. Dezember" / "12 Dez 2027"
      const mnd = parseMonthNameDate(rawWords[i + p], rawWords[i + p + 1], rawWords[i + p + 2], today);
      if (mnd) {
        const count = p + 2 + (mnd.usedYear ? 1 : 0);
        const rawText = rawWords.slice(i, i + count).join(' ');
        const opt = { id: 'date', kind: 'date', value: mnd.date, label: dateChipLabel(mnd.date, today) };
        registerToken({ start: i, count, rawText, defaultOption: opt, alternatives: [opt] });
        continue;
      }
    }
  }

  // Pass 2: Clock times ("08:15", "um 14:30", "14 Uhr", "um 14.30")
  if (allow.time) {
    for (let i = 0; i < rawWords.length && !out.time; i++) {
      if (used[i]) continue;
      const prevRaw = i > 0 && !used[i - 1] ? rawWords[i - 1] : '';
      const nextRaw = i + 1 < rawWords.length && !used[i + 1] ? rawWords[i + 1] : '';
      const t = parseClockTime(rawWords[i], prevRaw, nextRaw);
      if (t) {
        const start = t.consumePrev ? i - 1 : i;
        const count = 1 + (t.consumePrev ? 1 : 0) + (t.consumeNext ? 1 : 0);
        if (!isFree(start, count)) continue;
        const rawText = rawWords.slice(start, start + count).join(' ');
        const opt = { id: 'time', kind: 'time', value: t.time, label: `${t.time} Uhr` };
        registerToken({ start, count, rawText, defaultOption: opt, alternatives: [opt] });
      }
    }
  }

  // Pass 3: Unambiguous dates (heute/morgen/übermorgen/explicit DD.MM.) before weekdays
  // so that "FR Vokabeln morgen" resolves "morgen" as date and frees "FR" for module Französisch!
  if (allow.date) {
    for (let i = 0; i < rawWords.length && !out.dueDate; i++) {
      if (used[i]) continue;
      const w = cleanAt(i);
      let date = null;
      if (w === 'heute' || w === 'today') date = today;
      else if (w === 'morgen' || w === 'tomorrow') date = addDays(today, 1);
      else if (w === 'übermorgen' || w === 'uebermorgen') date = addDays(today, 2);
      else if (w === 'wochenende' || w === 'weekend') date = nextWeekday(today, 5, { includeToday: true });
      else date = parseExplicitDate(rawWords[i], today);

      if (date) {
        const hasPrev = i > 0 && !used[i - 1] && DATE_PREFIXES.has(cleanAt(i - 1));
        const start = hasPrev ? i - 1 : i;
        const count = hasPrev ? 2 : 1;
        const rawText = rawWords.slice(start, start + count).join(' ');
        const opt = { id: 'date', kind: 'date', value: date, label: dateChipLabel(date, today) };
        registerToken({ start, count, rawText, defaultOption: opt, alternatives: [opt] });
      }
    }
  }

  // A softener right before a duration belongs to it, not to the title.
  const approxBefore = (i) => {
    if (i < 1 || used[i - 1]) return false;
    const prev = String(rawWords[i - 1]).toLowerCase().replace(/[,;:]+$/, '');
    return APPROX_WORDS.has(prev) || APPROX_WORDS.has(prev.replace(/\.$/, ''));
  };
  // "FR Übungen bis Freitag": the plain weekday word is the date, so a word
  // that could be either (FR) is more likely the module.
  const plainWeekdayAt = (j) =>
    !used[j] && WEEKDAY_MAP.has(cleanAt(j)) && !matchModuleToken(rawWords[j], modules);

  // Pass 4: Single-word tokens (weekdays, modules, durations, importance) with collision detection
  for (let i = 0; i < rawWords.length; i++) {
    if (used[i]) continue;
    const raw = rawWords[i];
    const w = cleanAt(i);
    if (!w && raw !== '!' && raw !== '!!') continue;

    // Importance: standalone "!", "!!", "wichtig", "important", "dringend"
    if (allow.important && (raw === '!' || raw === '!!' || w === 'wichtig' || w === 'important' || w === 'dringend')) {
      const opt = { id: 'important', kind: 'important', value: true, label: 'Wichtig' };
      registerToken({ start: i, count: 1, rawText: raw, defaultOption: opt, alternatives: [opt] });
      continue;
    }

    // Time estimate / duration: compact ("30min", "1h", "1.5h", "1,5std") or spaced ("45 min", "1.5 std")
    if (allow.estimate && !out.estimateMinutes) {
      const compact = /^(\d{1,3}(?:[.,]\d)?)(min|m|minuten|minute|h|std|stunde|stunden)$/.exec(w);
      if (compact) {
        const n = Number(compact[1].replace(',', '.'));
        const isHours = /^(h|std|stunde)/.test(compact[2]);
        const mins = Math.round(isHours ? n * 60 : n);
        if (mins > 0 && mins <= 600) {
          const approx = approxBefore(i);
          const start = approx ? i - 1 : i;
          const rawText = rawWords.slice(start, i + 1).join(' ');
          const opt = { id: 'estimate', kind: 'estimate', value: mins, label: formatDurationChip(mins) };
          registerToken({ start, count: i + 1 - start, rawText, defaultOption: opt, alternatives: [opt] });
          continue;
        }
      }
      if (/^\d{1,3}(?:[.,]\d)?$/.test(w) && i + 1 < rawWords.length && !used[i + 1]) {
        const nextW = cleanAt(i + 1);
        if (/^(min|minuten|minute|std|stunde|stunden|hrs|hours)$/.test(nextW)) {
          const n = Number(w.replace(',', '.'));
          const isHours = /^(std|stunde|hr|hour)/.test(nextW);
          const mins = Math.round(isHours ? n * 60 : n);
          if (mins > 0 && mins <= 600) {
            const approx = approxBefore(i);
            const start = approx ? i - 1 : i;
            const rawText = rawWords.slice(start, i + 2).join(' ');
            const opt = { id: 'estimate', kind: 'estimate', value: mins, label: formatDurationChip(mins) };
            registerToken({ start, count: i + 2 - start, rawText, defaultOption: opt, alternatives: [opt] });
            continue;
          }
        }
      }
    }

    // Weekday + Module collision handling (e.g. "FR" = Freitag vs. Modul FR)
    const wd = allow.date && !out.dueDate ? WEEKDAY_MAP.get(w) : null;
    const modMatch = allow.module && !out.moduleId ? matchModuleToken(raw, modules) : null;
    const hasDatePrefix = i > 0 && !used[i - 1] && DATE_PREFIXES.has(cleanAt(i - 1));

    if (wd && modMatch) {
      // Explicit #FR → always module; "bis FR"/"am FR" → always date
      if (modMatch.confidence === 'explicit') {
        const opt = { id: 'module', kind: 'module', value: modMatch.mod.id, label: moduleChipLabel(modMatch.mod) };
        registerToken({ start: i, count: 1, rawText: raw, defaultOption: opt, alternatives: [opt] });
        continue;
      }
      const dateVal = nextWeekday(today, wd.dow);
      const dateOpt = { id: 'date', kind: 'date', value: dateVal, label: dateChipLabel(dateVal, today) };
      const modOpt = { id: 'module', kind: 'module', value: modMatch.mod.id, label: moduleChipLabel(modMatch.mod) };
      if (hasDatePrefix) {
        const start = i - 1;
        const rawText = rawWords.slice(start, i + 1).join(' ');
        registerToken({ start, count: 2, rawText, defaultOption: dateOpt, alternatives: [dateOpt] });
        continue;
      }
      // Ambiguous! Default to weekday (familiar FR → Freitag), but surface module as 1-click alternative.
      // When another word already names a weekday, the module is the better guess.
      const otherWeekday = rawWords.some((_, j) => j !== i && plainWeekdayAt(j));
      registerToken({
        start: i,
        count: 1,
        rawText: raw,
        defaultOption: otherWeekday ? modOpt : dateOpt,
        alternatives: [dateOpt, modOpt],
        ambiguous: true,
      });
      continue;
    }

    if (wd) {
      const dateVal = nextWeekday(today, wd.dow);
      const start = hasDatePrefix ? i - 1 : i;
      const count = hasDatePrefix ? 2 : 1;
      const rawText = rawWords.slice(start, start + count).join(' ');
      const opt = { id: 'date', kind: 'date', value: dateVal, label: dateChipLabel(dateVal, today) };
      registerToken({ start, count, rawText, defaultOption: opt, alternatives: [opt] });
      continue;
    }

    if (modMatch) {
      const opt = { id: 'module', kind: 'module', value: modMatch.mod.id, label: moduleChipLabel(modMatch.mod) };
      registerToken({ start: i, count: 1, rawText: raw, defaultOption: opt, alternatives: [opt] });
      continue;
    }
  }

  // Remaining words form the cleaned title.
  const remaining = rawWords.filter((_, idx) => !used[idx]);

  // Trailing "!" on the last word sets importance (when allowed)
  if (allow.important && !out.important && remaining.length && /!+$/.test(remaining[remaining.length - 1])) {
    const id = makeId('!');
    const lastFree = used.lastIndexOf(false);
    if (overrides[id] !== 'literal') {
      out.important = true;
      remaining[remaining.length - 1] = remaining[remaining.length - 1].replace(/!+$/, '');
      const opt = { id: 'important', kind: 'important', value: true, label: 'Wichtig' };
      out.tokens.push({
        id,
        raw: '!',
        from: endOf(lastFree) - /!+$/.exec(rawWords[lastFree])[0].length,
        to: endOf(lastFree),
        kind: 'important',
        label: 'Wichtig',
        value: true,
        ambiguous: false,
        chosen: 'important',
        alternatives: [opt, { id: 'literal', kind: 'literal', value: null, label: '„!“ als Text' }],
      });
    }
  }

  out.title = remaining.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return out;
}

export { dateKey };
