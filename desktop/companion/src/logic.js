/**
 * Pure rules of the desktop companion: preferences, window sizes and
 * placement, where each shape sits and which part takes the mouse, what the
 * island shows, which reminders are due. No DOM, no Tauri — tested in
 * tests/companion.test.js. The interaction rules (which state follows which
 * event) live in interaction.js.
 */

import { todayKey } from '../../../src/lib/data/dates.js';
import { toMinutes, fromMinutes, lessonsOnDate, sessionsOnDate } from '../../../src/lib/data/planning.js';
import { lessonLabel } from '../../../src/lib/data/schedule.js';
import { STATUS, PHASE, remainingMs, progressPct, formatClock } from '../../../src/lib/services/pomodoro.js';

import { nextReminderDue, formatClockTime, CATEGORY_META } from '../../../src/lib/data/reminders.js';

/**
 * The five states. Notch, pill, alert and expanded live in one fixed,
 * transparent "stage" window at the top edge; only the shape inside it
 * changes, so switching is a CSS transition without resizing the window.
 * The panel is a normal window of its own size.
 */
export const STATES = Object.freeze(['notch', 'pill', 'alert', 'expanded', 'panel']);
export const STAGE_STATES = Object.freeze(['notch', 'pill', 'alert', 'expanded']);

/**
 * Two looks, both hanging from the top edge and growing downwards:
 * - notch:  flat against the edge with concave "ears", like a laptop's notch
 * - island: a capsule floating a few pixels below the edge
 */
export const STYLES = Object.freeze([
  { id: 'notch', label: 'Notch' },
  { id: 'island', label: 'Insel' },
]);

/** Idle size per look: default and the range the settings allow, logical px. */
export const IDLE_SIZE = Object.freeze({
  notch: { width: 184, height: 8, min: { width: 120, height: 4 }, max: { width: 320, height: 32 } },
  island: { width: 120, height: 24, min: { width: 80, height: 16 }, max: { width: 240, height: 36 } },
});
/** Size presets for the simple settings. */
export const SIZE_PRESETS = Object.freeze({
  notch: { small: { width: 140, height: 6 }, medium: { width: 184, height: 8 }, large: { width: 240, height: 14 } },
  island: { small: { width: 96, height: 20 }, medium: { width: 120, height: 24 }, large: { width: 168, height: 30 } },
});

/** Pill, alert bubble, and expanded overview: fixed sizes, logical px. */
const PILL = { width: 340, height: 42 };
const ALERT = { width: 400, height: 136 };
const EXPANDED = { width: 400, height: 500 };
/** Island: distance from the screen edge. */
const ISLAND_GAP = 7;
/** Concave corners of the notch look, each side. */
export const EAR = 8;
/** Room beside the expanded shape for its shadow and the ears. */
const SIDE = 24;
const SHADOW = 28;
/**
 * Top right: the shapes keep clear of the minimise, maximise and close
 * buttons of a maximised window below (3 × 46 px in Windows 11, plus air).
 */
export const CAPTION_CLEAR = 150;

export const POSITIONS = Object.freeze([
  { id: 'center', label: 'Mitte' },
  { id: 'left', label: 'Links' },
  { id: 'right', label: 'Rechts' },
]);
export const OFFSET_LIMIT = 400;

export const THEMES = Object.freeze([
  { id: 'dark', label: 'Dunkel' },
  { id: 'oled', label: 'OLED-Schwarz' },
  { id: 'light', label: 'Hell' },
]);
/** Background colours per theme (the "auto" background). */
export const THEME_BACKGROUND = Object.freeze({ dark: '#1c1c1e', oled: '#000000', light: '#f5f5f7' });

export const ACCENTS = Object.freeze([
  { id: 'app', label: 'Wie Study Hub' },
  { id: 'blue', label: 'Blau', swatch: '#4ea4ff' },
  { id: 'indigo', label: 'Indigo', swatch: '#9aa6ff' },
  { id: 'green', label: 'Grün', swatch: '#53d47e' },
  { id: 'orange', label: 'Orange', swatch: '#ffa54a' },
  { id: 'pink', label: 'Pink', swatch: '#f57fb2' },
  { id: 'ink', label: 'Graphit', swatch: '#e5e5ea' },
]);

/**
 * Animation presets: duration and curve of the shape, and how the content
 * follows. Expressive overshoots a little, the others settle without.
 */
export const ANIMATIONS = Object.freeze({
  minimal: { label: 'Minimal', ms: 160, ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)', contentDelay: 40, contentMs: 90 },
  sleek: { label: 'Sanft', ms: 320, ease: 'cubic-bezier(0.16, 0.9, 0.12, 1)', contentDelay: 120, contentMs: 150 },
  expressive: { label: 'Lebendig', ms: 460, ease: 'cubic-bezier(0.34, 1.32, 0.5, 1)', contentDelay: 170, contentMs: 180 },
});

/** Inactivity before the pill folds back, seconds (the expanded view waits longer). */
export const IDLE_CHOICES = Object.freeze([2, 3, 5, 8]);
/** How long the pointer rests on the notch before the pill opens. */
export const HOVER_DELAYS = Object.freeze({ quick: 70, normal: 150, deliberate: 350 });

export const PREFS_KEY = 'companion_prefs_v1';

export const CONTENT_DEFAULTS = Object.freeze({
  // notch
  notchProgress: true,
  notchDot: true,
  // pill: what may take the line, most important first
  pillTimer: true,
  pillSession: true,
  pillLesson: true,
  pillNext: true,
  // expanded
  expandedNext: true,
  expandedDay: true,
  expandedDue: true,
  expandedCapture: true,
});

export const PREFS_DEFAULTS = Object.freeze({
  style: 'notch',
  size: null, // null: the look's default
  position: 'center',
  offset: 0,
  monitor: null, // null: the primary display
  theme: 'dark',
  background: null, // null: the theme's own colour
  accent: 'app',
  outline: false,
  outlineColor: null, // null: a soft light edge
  outlineWidth: 1,
  animation: 'sleek',
  idleSeconds: 3,
  hoverDelay: 'normal',
  peek: true, // a finished round or a reminder shows the pill briefly
  onTop: true,
  notifyTimer: true,
  notifySessions: true,
  notifyReminders: true,
  notifyHomework: true,
  notifySound: false,
  alertInFullscreen: false,
  autoUpdate: true, // look for a new version on start and every few hours
  autostartSet: false, // autostart was turned on once on the first run
  signedOut: false, // signed out here on purpose: the local copy is no longer "linked"
  content: CONTENT_DEFAULTS,
  reminded: { date: null, keys: [] },
});

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
const num = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback);
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function normalizePrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const style = STYLES.some((s) => s.id === p.style) ? p.style : PREFS_DEFAULTS.style;
  // 1.0's hand-placed island ("free") and 1.1's corners map onto the top edge.
  const legacy = { 'top-center': 'center', 'top-right': 'right', 'bottom-right': 'right', free: 'center' };
  const position = POSITIONS.some((x) => x.id === p.position) ? p.position : legacy[p.position] || PREFS_DEFAULTS.position;
  const range = IDLE_SIZE[style];
  const size =
    p.size && typeof p.size === 'object'
      ? {
          width: Math.round(clamp(num(p.size.width, range.width), range.min.width, range.max.width)),
          height: Math.round(clamp(num(p.size.height, range.height), range.min.height, range.max.height)),
        }
      : null;
  const content = { ...CONTENT_DEFAULTS };
  if (p.content && typeof p.content === 'object') for (const key of Object.keys(CONTENT_DEFAULTS)) if (typeof p.content[key] === 'boolean') content[key] = p.content[key];
  return {
    style,
    size,
    position,
    offset: Math.round(clamp(num(p.offset, 0), -OFFSET_LIMIT, OFFSET_LIMIT)),
    monitor: typeof p.monitor === 'string' && p.monitor ? p.monitor : null,
    theme: THEMES.some((t) => t.id === p.theme) ? p.theme : PREFS_DEFAULTS.theme,
    background: isColor(p.background) ? p.background.toLowerCase() : null,
    accent: ACCENTS.some((a) => a.id === p.accent) ? p.accent : PREFS_DEFAULTS.accent,
    outline: p.outline === true,
    outlineColor: isColor(p.outlineColor) ? p.outlineColor.toLowerCase() : null,
    outlineWidth: clamp(Math.round(num(p.outlineWidth, 1)), 1, 3),
    animation: ANIMATIONS[p.animation] ? p.animation : PREFS_DEFAULTS.animation,
    idleSeconds: IDLE_CHOICES.includes(Number(p.idleSeconds)) ? Number(p.idleSeconds) : PREFS_DEFAULTS.idleSeconds,
    hoverDelay: HOVER_DELAYS[p.hoverDelay] ? p.hoverDelay : PREFS_DEFAULTS.hoverDelay,
    peek: p.peek !== false,
    // The notch only works above other windows, so it is not a choice.
    onTop: true,
    notifyTimer: p.notifyTimer !== false,
    notifySessions: p.notifySessions !== false,
    notifyReminders: p.notifyReminders !== false,
    notifyHomework: p.notifyHomework !== false,
    notifySound: p.notifySound === true,
    alertInFullscreen: p.alertInFullscreen === true,
    autoUpdate: p.autoUpdate !== false,
    autostartSet: p.autostartSet === true,
    signedOut: p.signedOut === true,
    content,
    reminded:
      p.reminded && typeof p.reminded === 'object' && Array.isArray(p.reminded.keys)
        ? { date: p.reminded.date || null, keys: p.reminded.keys.slice(-50) }
        : { date: null, keys: [] },
  };
}

/** The idle shape's size for these prefs. */
export function idleSize(prefs) {
  return prefs.size || { width: IDLE_SIZE[prefs.style].width, height: IDLE_SIZE[prefs.style].height };
}

/** Every stage shape for these prefs: size and distance from the edge. */
export function shapesFor(prefs) {
  const island = prefs.style === 'island';
  const gap = island ? ISLAND_GAP : 0;
  const idle = idleSize(prefs);
  return {
    notch: { ...idle, gap },
    pill: { ...PILL, gap },
    alert: { ...ALERT, gap },
    expanded: { ...EXPANDED, gap },
  };
}
/** Default shapes (notch look), for callers that do not care about prefs. */
export const SHAPES = Object.freeze(shapesFor(normalizePrefs({})));

/** Window size per state, logical px (the stage is wider at the right, see CAPTION_CLEAR). */
export const MODES = Object.freeze({
  stage: { width: EXPANDED.width + 2 * SIDE, height: EXPANDED.height + SHADOW },
  panel: { width: 940, height: 640 },
});

function stageSize(prefs) {
  const shapes = shapesFor(prefs);
  const clear = prefs.position === 'right' ? CAPTION_CLEAR : 0;
  return { width: MODES.stage.width + clear, height: shapes.expanded.gap + shapes.expanded.height + SHADOW };
}

/**
 * How the window is pinned for a state; the shell computes the pixels per
 * monitor and scale. The stage sits flush on the top edge; the panel keeps a
 * small margin. `offset` moves it sideways, `monitor` picks the display.
 */
export function windowPlacement(prefs, state) {
  const panel = state === 'panel';
  const size = panel ? MODES.panel : stageSize(prefs);
  return {
    width: size.width,
    height: size.height,
    align: prefs.position,
    offset: panel ? 0 : prefs.offset,
    margin: panel ? MARGIN : 0,
    monitor: prefs.monitor,
  };
}
const MARGIN = 8;

/**
 * The same placement in logical pixels for a given work area: used by the
 * browser preview and the tests (the shell does it in physical pixels).
 */
export function placeWindow(prefs, state, work) {
  const p = windowPlacement(prefs, state);
  let x =
    p.align === 'right' ? work.x + work.width - p.width - p.margin : p.align === 'left' ? work.x + p.margin : work.x + (work.width - p.width) / 2;
  x += p.offset;
  const y = work.y + p.margin;
  x = clamp(x, work.x, work.x + work.width - p.width);
  return { x: Math.round(x), y: Math.round(clamp(y, work.y, work.y + work.height - p.height)), width: p.width, height: p.height };
}

/**
 * Where the shape of a stage state sits inside the stage window, and the part
 * of the window that takes the mouse. Outside the hit area clicks go through
 * to the desktop, so it hugs the visible shape: no invisible margins catch
 * clicks. One source for the page's layout and the shell's hit test (the
 * shell adds a few pixels while the pointer is inside, so the edge does not
 * flicker).
 */
export function stageLayout(prefs, state) {
  const stage = stageSize(prefs);
  const shapes = shapesFor(prefs);
  const shape = shapes[state] || shapes.notch;
  const clear = prefs.position === 'right' ? CAPTION_CLEAR : 0;
  const width = stage.width - clear;
  // Left and right: every shape lines up on the expanded view's outer edge.
  const x = prefs.position === 'right' ? width - SIDE - shape.width : prefs.position === 'left' ? SIDE : (width - shape.width) / 2;
  const y = shape.gap;
  const rect = { x, y, width: shape.width, height: shape.height };
  let hit;
  if (state === 'notch') {
    // A little more than the bar, reaching up to the screen edge (the edge
    // stops the pointer, so it is easy to hit) and taking as little as
    // possible of the title bar of a maximised window below.
    hit = { x: x - 12, y: 0, width: shape.width + 24, height: Math.max(8, shape.gap + shape.height + 3) };
  } else if (state === 'pill') {
    // The pill, the gap to the edge and a little slack.
    hit = { x: x - 12, y: 0, width: shape.width + 24, height: shape.gap + shape.height + 8 };
  } else if (state === 'alert') {
    hit = { x: x - 6, y: 0, width: shape.width + 12, height: shape.gap + shape.height + 8 };
  } else {
    hit = { x: x - 4, y: 0, width: shape.width + 8, height: shape.gap + shape.height + 6 };
  }
  return { stage, rect, hit, edge: 'top', align: prefs.position, style: prefs.style };
}

function linkTitle(state, link) {
  if (!link) return '';
  const list = link.kind === 'homework' ? state.homework : link.kind === 'exam' ? state.exams : state.sessions;
  const item = (list || []).find((x) => x.id === link.id);
  return item?.title || (link.kind === 'session' ? 'Lernzeit' : '');
}

/**
 * The one line the collapsed island shows, most important first:
 * a running round, a session now or soon, the lesson now, the next action.
 */
export function islandContent({ state, timer, now = new Date(), linked = true, primary = null, show = CONTENT_DEFAULTS }) {
  if (!linked) return { kind: 'setup', title: 'Study Hub verbinden', detail: 'Einmal anmelden', value: '', tone: 'quiet' };
  const nowMs = now.getTime();
  if (timer && show.pillTimer !== false) {
    const title = linkTitle(state, timer.link) || (timer.phase === PHASE.work ? 'Fokus' : 'Pause');
    if (timer.status === STATUS.workDone) return { kind: 'timer-done', title: 'Runde geschafft', detail: title, value: '', tone: 'accent' };
    if (timer.status === STATUS.breakDone) return { kind: 'timer-done', title: 'Pause vorbei', detail: 'Nächste Runde?', value: '', tone: 'accent' };
    return {
      kind: 'timer',
      title,
      detail: timer.status === STATUS.paused ? 'Pausiert' : timer.phase === PHASE.work ? 'Fokus' : 'Pause',
      value: formatClock(remainingMs(timer, nowMs)),
      progress: progressPct(timer, nowMs) / 100,
      paused: timer.status === STATUS.paused,
      tone: timer.phase === PHASE.work ? 'accent' : 'calm',
    };
  }
  const dueCustom = (state?.reminders || [])
    .filter((r) => !r.done && nextReminderDue(r) <= nowMs)
    .sort((a, b) => nextReminderDue(a) - nextReminderDue(b))[0];
  if (dueCustom) {
    const meta = CATEGORY_META[dueCustom.category] || CATEGORY_META.personal;
    return {
      kind: 'reminder',
      title: dueCustom.title || 'Erinnerung',
      detail: dueCustom.note || `${meta.label} · ${formatClockTime(nextReminderDue(dueCustom))}`,
      value: formatClockTime(nextReminderDue(dueCustom)),
      tone: 'accent',
      id: dueCustom.id,
      category: dueCustom.category,
    };
  }
  const key = todayKey(now);
  const minute = now.getHours() * 60 + now.getMinutes();
  for (const s of show.pillSession === false ? [] : sessionsOnDate(state, key)) {
    if (s.status !== 'planned' || !s.start) continue;
    const start = toMinutes(s.start);
    const end = start + (Number(s.minutes) || 0);
    if (start <= minute && minute < end) return { kind: 'session', title: s.title || 'Lernzeit', detail: `Lernzeit bis ${fromMinutes(end)}`, value: '', tone: 'accent', id: s.id };
    if (start > minute && start - minute <= 15) return { kind: 'session', title: s.title || 'Lernzeit', detail: `Lernzeit in ${start - minute} Min`, value: s.start, tone: 'accent', id: s.id };
  }
  const lesson = show.pillLesson === false ? null : lessonsOnDate(state, key).find((l) => toMinutes(l.start) <= minute && minute < toMinutes(l.end));
  if (lesson) return { kind: 'lesson', title: lessonLabel(state, lesson), detail: `bis ${lesson.end}${lesson.room ? ` · ${lesson.room}` : ''}`, value: '', tone: 'quiet' };
  if (primary && show.pillNext !== false) return { kind: 'next', title: primary.title, detail: primary.reasons?.[0] || 'Als Nächstes', value: '', tone: 'quiet' };
  return { kind: 'idle', title: 'Nichts drängt', detail: 'Study Hub', value: '', tone: 'quiet' };
}

/**
 * Reminders to show now: a planned session starting within five minutes and,
 * from 18:00 the evening before, an exam tomorrow. `sent` holds keys already
 * shown today.
 */
export function dueReminders(state, now = new Date(), sent = []) {
  const done = new Set(sent);
  const out = [];
  const key = todayKey(now);
  const minute = now.getHours() * 60 + now.getMinutes();
  for (const s of sessionsOnDate(state, key)) {
    if (s.status !== 'planned' || !s.start) continue;
    const start = toMinutes(s.start);
    const id = `session:${s.id}:${s.date}:${s.start}`;
    if (start - minute <= 5 && start - minute >= 0 && !done.has(id)) {
      out.push({ key: id, title: start === minute ? 'Lernzeit beginnt' : `Lernzeit in ${start - minute} Min`, body: s.title || 'Lernzeit' });
    }
  }
  if (minute >= 18 * 60) {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tKey = todayKey(tomorrow);
    for (const e of state?.exams || []) {
      const id = `exam:${e.id}:${e.date}`;
      if (e.date === tKey && !done.has(id)) out.push({ key: id, title: 'Prüfung morgen', body: `${e.title || 'Prüfung'}${e.time ? ` um ${e.time}` : ''}` });
    }
  }
  return out;
}

/* ---------- update progress ---------- */

/** How far back the download speed looks: smooth, but quick to follow a change. */
export const SPEED_WINDOW_MS = 3000;

/**
 * Add a progress report { downloaded, written, total, elapsedMs } to the
 * running state and work out speed (bytes/s over the last few seconds) and
 * time left. `written`: what is on disk already.
 */
export function updateProgress(prev, report) {
  const samples = [...(prev?.samples || []), { t: report.elapsedMs || 0, bytes: report.downloaded || 0 }].filter(
    (s, i, all) => all.at(-1).t - s.t <= SPEED_WINDOW_MS || i === all.length - 2,
  );
  const first = samples[0];
  const last = samples.at(-1);
  const dt = (last.t - first.t) / 1000;
  const speed = dt > 0.05 ? Math.max(0, (last.bytes - first.bytes) / dt) : prev?.speed || 0;
  const total = report.total > 0 ? report.total : null;
  const left = total ? Math.max(0, total - last.bytes) : null;
  return {
    samples,
    downloaded: last.bytes,
    written: report.written ?? last.bytes,
    total,
    fraction: total ? Math.min(1, last.bytes / total) : null,
    speed,
    secondsLeft: total && speed > 0 ? left / speed : null,
  };
}

/** 1536 → "1.5 KB", 2_400_000 → "2.4 MB" (decimal units, like Windows' download dialogs). */
export function formatBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1000) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = n / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`.replace('.', ',');
}

/** Time left: "noch 3 s", "noch 2 min". */
export function formatTimeLeft(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '';
  if (seconds < 1) return 'gleich fertig';
  if (seconds < 60) return `noch ${Math.ceil(seconds)} s`;
  return `noch ${Math.ceil(seconds / 60)} min`;
}

/** A failed update in words the user can act on. */
export function describeUpdateError(message) {
  const m = String(message || '').toLowerCase();
  if (m.includes('checksum missing'))
    return 'Zu diesem Release fehlt die Prüfsumme. Bitte direkt über die Download-Seite laden.';
  if (m.includes('checksum') || m.includes('incomplete'))
    return 'Der Download war unvollständig oder beschädigt (Prüfsumme stimmt nicht). Es wurde nichts installiert.';
  if (m.includes('busy')) return 'Ein Update läuft schon.';
  if (m.includes('disk')) return 'Das Update konnte nicht gespeichert werden. Ist genug Speicherplatz frei?';
  if (m.includes('network') || m.includes('connect') || m.includes('dns') || m.includes('timed out'))
    return 'Keine Verbindung zu GitHub. Später nochmals versuchen.';
  return 'Das Update hat nicht geklappt. Die bisherige Version läuft weiter.';
}

/**
 * The Windows installer of a GitHub release, as update_install (lib.rs) takes
 * it: address, size and SHA-256 (GitHub lists it as "sha256:…").
 */
export function pickUpdateAsset(release) {
  const asset = (release?.assets || []).find((a) => /_x64-setup\.exe$/i.test(a.name || '') && a.browser_download_url);
  if (!asset) return null;
  const digest = String(asset.digest || '');
  return {
    url: asset.browser_download_url,
    size: Number(asset.size) || null,
    sha256: digest.startsWith('sha256:') ? digest.slice(7) : null,
  };
}

/** "1.2.0" > "1.1.9"; tags may start with "companion-v". */
export function isNewerVersion(candidate, current) {
  const parse = (v) =>
    String(v || '')
      .replace(/^companion-v|^v/, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}
