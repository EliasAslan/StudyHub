/**
 * In-memory search over every collection. Pure and DOM-free.
 * Deliberately simple: substring matching is enough for 100–500 notes.
 */

import { expandQuery, containsTerm } from './synonyms.js';
import { categoryForSection, categoryHref } from './settingsNav.js';

function norm(value) {
  return String(value || '').toLowerCase().trim();
}

/** Every word of the query, or a synonym of it, appears in the text (see synonyms.js). */
function synonymHit(text, groups) {
  return groups.length > 0 && groups.every((alts) => alts.some((term, i) => containsTerm(text, term, i === 0)));
}

/**
 * Whether the text matches the query, literally or through synonyms, so
 * "test" finds Prüfungen and "exam" finds German titles.
 */
export function matchesQuery(haystack, query) {
  const h = norm(haystack);
  const q = norm(query);
  if (!h || !q) return false;
  return h.includes(q) || synonymHit(h, expandQuery(q));
}

function matches(haystack, needle) {
  return matchesQuery(haystack, needle);
}

/**
 * Relevance of a title. What was typed counts most; a synonym hit ranks just
 * below the same kind of literal hit, so exact matches always come first.
 */
function score(title, query) {
  const t = norm(title);
  const q = norm(query);
  if (!t || !q) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 60;
  if (t.includes(q)) return 30;
  const groups = expandQuery(q);
  if (!synonymHit(t, groups)) return 0;
  if (groups.length === 1 && groups[0].includes(t)) return 55;
  if (groups[0].some((term) => t.startsWith(term))) return 25;
  return 15;
}

/**
 * @returns {{notes:Array, homework:Array, modules:Array, exams:Array, links:Array}}
 */
export function searchAll(state, query, limit = 8) {
  const q = norm(query);
  const empty = { notes: [], homework: [], modules: [], exams: [], links: [] };
  if (!q) return empty;

  const modulesById = new Map((state.modules || []).map((m) => [m.id, m]));

  const notes = (state.notes || [])
    .map((n) => ({ item: n, s: score(n.title, q) + (matches(n.body, q) ? 10 : 0) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || (b.item.updatedAt || 0) - (a.item.updatedAt || 0))
    .slice(0, limit)
    .map((r) => r.item);

  const homework = (state.homework || [])
    .map((h) => {
      const mod = modulesById.get(h.moduleId);
      const modBonus = mod && (matches(mod.title, q) || matches(mod.code, q)) ? 10 : 0;
      return { item: h, s: score(h.title, q) + modBonus };
    })
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.item);

  const modules = (state.modules || [])
    .map((m) => ({ item: m, s: score(m.title, q) + score(m.code, q) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.item);

  const exams = (state.exams || [])
    .map((e) => {
      const mod = modulesById.get(e.moduleId);
      const modBonus = mod && (matches(mod.title, q) || matches(mod.code, q)) ? 10 : 0;
      return { item: e, s: score(e.title, q) + modBonus };
    })
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || (a.item.date < b.item.date ? -1 : 1))
    .slice(0, limit)
    .map((r) => r.item);

  const links = (state.links || [])
    .map((l) => ({ item: l, s: score(l.label, q) + (matches(l.url, q) ? 5 : 0) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.item);

  return { notes, homework, modules, exams, links };
}

/**
 * Every place in Einstellungen, with the words people type to find it.
 * `section` is the id of the card on the settings page; `href` wins when the
 * place is its own page.
 */
export const SETTINGS_INDEX = [
  { id: 'programs', label: 'Programme', section: 'settings-programs', keywords: ['studiengang', 'programm', 'emvs', 'bm', 'semester', 'schule', 'lehrgang'] },
  { id: 'theme', label: 'Darstellung', section: 'settings-theme', keywords: ['look', 'vorlage', 'preset', 'papier', 'nebel', 'wald', 'design', 'theme', 'hell', 'dunkel', 'dark mode', 'light mode', 'aussehen', 'modus', 'system'] },
  { id: 'accent', label: 'Akzentfarbe', section: 'settings-theme', keywords: ['farbe', 'accent', 'color', 'colour', 'akzent'] },
  { id: 'design-reset', label: 'Design zurücksetzen', section: 'settings-design-reset', keywords: ['reset design', 'reset theme', 'theme zurücksetzen', 'standard', 'zurücksetzen'] },
  { id: 'phone-mode', label: 'Handy-Modus', section: 'settings-phone', keywords: ['handy', 'smartphone', 'mobil', 'mobile', 'telefon', 'dock', 'touch', 'phone'] },
  { id: 'layout', label: 'Layout und Seitenleiste', section: 'settings-layout', keywords: ['layout', 'zen', 'klassisch', 'seitenleiste', 'sidebar', 'farbe der seitenleiste', 'kompakt'] },
  { id: 'calendar-view', label: 'Kalender-Ansicht', section: 'settings-calendar-experience', keywords: ['kalender', 'workspace', 'klassischer kalender', 'alter kalender', 'neuer kalender', 'kalender wechseln', 'monate blättern'] },
  { id: 'ai', label: 'KI-Assistent', section: 'settings-ai', keywords: ['ki', 'ai', 'assistent', 'ollama', 'freellmapi', 'openai', 'chatgpt', 'gemini', 'openrouter', 'groq', 'nvidia', 'claude', 'anthropic', 'api-schlüssel', 'api key', 'modell', 'model', 'llm', 'künstliche intelligenz'] },
  { id: 'connector', label: 'In Claude und ChatGPT nutzen', section: 'settings-connector', keywords: ['mcp', 'connector', 'konnektor', 'claude', 'chatgpt', 'gemini', 'verbinden', 'verbindung', 'ohne api', 'abo'] },
  { id: 'schedule', label: 'Stundenplan', section: 'settings-schedule', keywords: ['quartal', 'quartale', 'semester', 'lehrperson', 'raum', 'lektion', 'lektionen', 'schedule', 'timetable', 'unterricht', 'stunden', 'lessons'] },
  { id: 'freedays', label: 'Ferien und freie Tage', section: 'settings-freedays', keywords: ['ferien', 'feiertag', 'feiertage', 'holiday', 'holidays', 'frei', 'urlaub', 'schulfrei'] },
  { id: 'planning', label: 'Planungszeit', section: 'settings-planning', keywords: ['lernzeit', 'freie zeit', 'abend', 'tagesende', 'planung', 'planner'] },
  { id: 'calendars', label: 'Andere Kalender', section: 'settings-calendars', keywords: ['google', 'google kalender', 'outlook', 'ics', 'ical', 'kalender verbinden', 'calendar', 'kalender exportieren'] },
  { id: 'safety', label: 'Datensicherheit', section: 'settings-safety', keywords: ['wiederherstellen', 'wiederherstellung', 'restore', 'speicher', 'speicherplatz', 'dateien', 'anhänge', 'diagnose', 'sync status', 'kopie'] },
  { id: 'backup', label: 'Backup', section: 'settings-data', keywords: ['export', 'import', 'sicherung', 'datensicherung', 'json', 'daten exportieren', 'daten importieren'] },
  { id: 'desktop-app', label: 'Desktop-App für Windows', href: '#/desktop', keywords: ['desktop', 'windows', 'app', 'download', 'herunterladen', 'installieren', 'insel', 'companion', 'tauri'] },
  { id: 'widget', label: 'Desktop-Widget', href: '#/settings/widget', keywords: ['widget', 'rainmeter', 'snapshot'] },
  { id: 'focus', label: 'Fokus und Pomodoro', section: 'settings-focus', keywords: ['umgebung', 'wasser', 'wellen', 'vollbild', 'pomodoro', 'fokus', 'focus', 'timer', 'runde', 'pause', 'ton', 'sound', 'lernzeit'] },
  { id: 'overview', label: 'Übersicht der Einstellungen', href: '#/settings', keywords: ['status', 'übersicht', 'overview', 'zustand'] },
  { id: 'seelen', label: 'Seelen-UI-Widget einrichten', href: '#/settings/widget', keywords: ['seelen', 'widget', 'insel', 'dynamic island', 'desktop', 'installieren', 'install'] },
  { id: 'email', label: 'Erinnerungen', section: 'settings-email', keywords: ['e-mail', 'email', 'mail', 'benachrichtigung', 'benachrichtigungen', 'reminder', 'notification'] },
  { id: 'cloud', label: 'Cloud', section: 'settings-cloud', keywords: ['sync', 'synchronisieren', 'synchronisation', 'konto', 'account', 'anmelden', 'login', 'abmelden', 'registrieren'] },
  { id: 'account', label: 'Konto', section: 'settings-account', keywords: ['account', 'benutzername', 'username', 'anzeigename', 'e-mail ändern', 'email ändern', 'profil'] },
  { id: 'password', label: 'Passwort ändern', section: 'settings-password', keywords: ['passwort', 'password', 'pw', 'kennwort', 'passwort vergessen', 'passwort zurücksetzen'] },
  { id: 'devices', label: 'Andere Geräte abmelden', section: 'settings-devices', keywords: ['geräte', 'sitzung', 'sitzungen', 'abmelden', 'logout'] },
  { id: 'account-delete', label: 'Konto löschen', section: 'settings-account-delete', keywords: ['konto löschen', 'account löschen', 'delete account'] },
  { id: 'reset', label: 'Alle Daten löschen', section: 'settings-reset', keywords: ['reset', 'löschen', 'delete', 'alles löschen', 'zurücksetzen'] },
];

/**
 * Settings that match the query, best first. A hit in the label counts more
 * than a hit in a keyword, so "Backup" beats a keyword match on "back".
 * @returns {Array<{id:string,label:string,href:string}>}
 */
export function searchSettings(query, limit = 4) {
  const q = norm(query);
  if (!q) return [];
  return SETTINGS_INDEX
    .map((entry) => ({
      entry,
      s: Math.max(score(entry.label, q), ...entry.keywords.map((k) => Math.round(score(k, q) * 0.8))),
    }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ entry }) => ({
      id: entry.id,
      label: entry.label,
      href: entry.href || `${categoryHref(categoryForSection(entry.section))}?section=${entry.section}`,
    }));
}

export function totalResults(result) {
  return Object.values(result).reduce((n, arr) => n + arr.length, 0);
}
