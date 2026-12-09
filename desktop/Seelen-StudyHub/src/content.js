/**
 * What the companion says. Pure: snapshot checks, date words and the pill's
 * priorities, so they can be tested without a window.
 */

export const DURATIONS = { focus: 25 * 60, break: 5 * 60 };
export const SECTIONS = ["today", "deadlines", "checklist", "focus", "exam"];
export const PILL_PINS = ["auto", "focus", "exam", "tasks"];
export const DEFAULT_ACCENT = "#3987f6";

export const DISPLAY_DEFAULTS = Object.freeze({
  sections: Object.freeze({ today: true, deadlines: true, checklist: true, focus: true, exam: true }),
  accent: DEFAULT_ACCENT,
  theme: "dark",
  refreshMinutes: 1,
  staleHours: 24,
  hoverPeek: true,
  autoPeek: true,
  pillPin: "auto",
});

const text = (value, max = 120) => (typeof value === "string" ? value.slice(0, max) : "");
const num = (value) => (Number.isFinite(value) ? value : null);
const id = (value) => (typeof value === "string" && value.length <= 120 ? value : null);

function cleanEntry(item) {
  if (!item || typeof item !== "object") return null;
  return {
    id: id(item.id),
    kind: item.kind === "exam" ? "exam" : "homework",
    title: text(item.title) || "Ohne Titel",
    date: /^\d{4}-\d{2}-\d{2}$/.test(item.date || "") ? item.date : null,
    days: num(item.days),
    overdue: item.overdue === true,
  };
}

function cleanChecklistItem(item) {
  if (!item || typeof item !== "object" || !id(item.id)) return null;
  return { id: item.id, text: text(item.text) || "Ohne Titel", checked: item.checked === true, kind: item.kind === "homework" ? "homework" : "custom" };
}

export function cleanDisplay(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const sections = {};
  for (const key of SECTIONS) {
    sections[key] = typeof src.sections?.[key] === "boolean" ? src.sections[key] : DISPLAY_DEFAULTS.sections[key];
  }
  return {
    sections,
    accent: /^#[0-9a-f]{6}$/i.test(src.accent || "") ? src.accent : DISPLAY_DEFAULTS.accent,
    theme: ["light", "dark"].includes(src.theme) ? src.theme : DISPLAY_DEFAULTS.theme,
    refreshMinutes: [1, 5, 15].includes(src.refreshMinutes) ? src.refreshMinutes : DISPLAY_DEFAULTS.refreshMinutes,
    staleHours: [6, 12, 24, 48].includes(src.staleHours) ? src.staleHours : DISPLAY_DEFAULTS.staleHours,
    hoverPeek: typeof src.hoverPeek === "boolean" ? src.hoverPeek : DISPLAY_DEFAULTS.hoverPeek,
    autoPeek: typeof src.autoPeek === "boolean" ? src.autoPeek : DISPLAY_DEFAULTS.autoPeek,
    pillPin: PILL_PINS.includes(src.pillPin) ? src.pillPin : DISPLAY_DEFAULTS.pillPin,
  };
}

function cleanFocus(raw) {
  if (!raw || typeof raw !== "object") return null;
  return {
    phase: raw.phase === "work" ? "work" : raw.phase ? "break" : null,
    status: ["running", "paused", "workDone", "breakDone"].includes(raw.status) ? raw.status : "idle",
    endsAt: num(raw.endsAt),
    remainingMs: num(raw.remainingMs),
    durationMs: num(raw.durationMs),
    minutesToday: Math.max(0, Math.round(num(raw.minutesToday) || 0)),
    task: text(raw.task) || null,
    workMinutes: minutes(raw.workMinutes, 5, 120),
    breakMinutes: minutes(raw.breakMinutes, 1, 60),
  };
}

function minutes(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max ? Math.round(value) : null;
}

/** Focus and break length in seconds: Study Hub's Pomodoro settings, else 25/5. */
export function durationsFor(snapshot) {
  const f = snapshot?.focus;
  return {
    focus: (f?.workMinutes || DURATIONS.focus / 60) * 60,
    break: (f?.breakMinutes || DURATIONS.break / 60) * 60,
  };
}

export const NOT_STUDY_HUB = "Das sind keine Study-Hub-Daten. In Study Hub auf «Daten kopieren» klicken.";

/** Accepts the Study Hub snapshot (version 1); newer optional fields are checked too. */
export function validateSnapshot(data) {
  const generatedAt = Date.parse(data?.generatedAt);
  if (!data || data.version !== 1 || !Number.isFinite(generatedAt) || !Array.isArray(data.deadlines) || !Number.isFinite(data.openHomeworkCount)) {
    throw new Error(NOT_STUDY_HUB);
  }
  const cl = data.checklist && typeof data.checklist === "object" ? data.checklist : null;
  const checklist = cl
    ? {
        done: Math.max(0, Math.floor(num(cl.done) || 0)),
        total: Math.max(0, Math.floor(num(cl.total) || 0)),
        items: Array.isArray(cl.items) ? cl.items.slice(0, 8).map(cleanChecklistItem).filter(Boolean) : null,
      }
    : null;
  return {
    version: 1,
    generatedAt: new Date(generatedAt).toISOString(),
    startHere: cleanEntry(data.startHere),
    nextExam: cleanEntry(data.nextExam),
    openHomeworkCount: Math.max(0, Math.floor(data.openHomeworkCount)),
    deadlines: data.deadlines.slice(0, 3).map(cleanEntry).filter(Boolean),
    today: Array.isArray(data.today) ? data.today.slice(0, 5).map(cleanEntry).filter(Boolean) : null,
    checklist,
    focus: cleanFocus(data.focus),
    display: cleanDisplay(data.display),
  };
}

/* ---------- words for time ---------- */

export function todayKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate());
}

/** Days from today, computed now: labels stay right even if the data is a day old. */
export function daysFrom(entry, now = new Date()) {
  if (entry?.date) {
    const [y, m, d] = entry.date.split("-").map(Number);
    const target = new Date(y, m - 1, d);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - today) / 86400000);
  }
  return entry?.days ?? null;
}

export function dayLabel(days) {
  if (days === null || days === undefined) return "ohne Datum";
  if (days < -1) return Math.abs(days) + " Tage überfällig";
  if (days === -1) return "seit gestern";
  if (days === 0) return "heute";
  if (days === 1) return "morgen";
  return "in " + days + " Tagen";
}

/** Very short form for the side tab: "heute", "2T", "!". */
export function dayShort(days) {
  if (days === null || days === undefined) return "";
  if (days < 0) return "!";
  if (days === 0) return "heute";
  return days + "T";
}

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

/* ---------- what is happening ---------- */

/** The app's timer, if it was running when the data was copied and has not ended yet. */
export function appFocus(snapshot, now = Date.now()) {
  const f = snapshot?.focus;
  if (!f || f.status !== "running" || !f.endsAt) return null;
  const remaining = Math.ceil((f.endsAt - now) / 1000);
  return remaining > 0 ? { ...f, remaining } : null;
}

/** Today's homework that is due or overdue (older snapshots: derive from deadlines). */
export function dueToday(snapshot, now = new Date()) {
  return snapshot?.today ?? (snapshot?.deadlines || []).filter((e) => e.kind === "homework" && (daysFrom(e, now) ?? 1) <= 0);
}

/**
 * Checklist rows with the ticks made in the widget but not yet taken over by
 * Study Hub. `pending` maps item id -> wanted checked state.
 */
export function checklistRows(snapshot, pending = {}) {
  const items = snapshot?.checklist?.items;
  if (!items) return null;
  return items.map((item) => {
    const wanted = Object.hasOwn(pending, item.id) ? pending[item.id] : item.checked;
    return { ...item, checked: wanted, pending: wanted !== item.checked };
  });
}

/** Ticks that still differ from the data, as "id~1" parts for the deep link. */
export function pendingChanges(snapshot, pending = {}) {
  const items = snapshot?.checklist?.items || [];
  return items.filter((item) => Object.hasOwn(pending, item.id) && pending[item.id] !== item.checked).map((item) => ({ id: item.id, checked: pending[item.id] }));
}

/**
 * Ids are encoded, then the whole list once more: the router decodes the
 * query once, and an id may itself contain "," or "~".
 */
export function widgetActionsPath(changes) {
  const value = changes.map((c) => encodeURIComponent(c.id) + "~" + (c.checked ? 1 : 0)).join(",");
  return "/?widget-check=" + encodeURIComponent(value);
}

/**
 * The compact pill, by priority:
 *   1. a running focus session
 *   2. an important exam (within 3 days) or a deadline overdue / due today
 *   3. what is left today
 *   4. Study Hub, quietly
 * A pin (chosen in Study Hub) keeps one kind of status visible instead of
 * 2-4; a running timer always wins.
 *
 * @returns {{tone: string, text: string, side: string, short: string}}
 */
export function pillContent({ snapshot, timer, pin = "auto", now = new Date(), pending = {} }) {
  const app = appFocus(snapshot, now.getTime());
  if (app || timer?.running) {
    const seconds = app ? app.remaining : timer.remaining;
    const isBreak = app ? app.phase !== "work" : timer.mode === "break";
    const task = app?.task || snapshot?.focus?.task;
    return { tone: "live", text: isBreak ? "Pause" : task || "Fokus", side: clock(seconds), short: clock(seconds) };
  }
  if (!snapshot) return { tone: "muted", text: "Study Hub", side: "Strg+V", short: "SH" };

  const exam = snapshot.nextExam;
  const examDays = exam ? daysFrom(exam, now) : null;
  const rows = checklistRows(snapshot, pending);
  const doneIds = new Set((rows || []).filter((r) => r.checked).map((r) => r.id));
  const due = dueToday(snapshot, now).filter((e) => !(e.id && (doneIds.has(e.id) || doneIds.has("hw:" + e.id))));
  const overdue = due.filter((e) => (daysFrom(e, now) ?? 0) < 0);
  const cl = snapshot.checklist;
  const doneCount = rows ? rows.filter((r) => r.checked).length : cl?.done || 0;
  const totalCount = rows ? rows.length : cl?.total || 0;
  const left = totalCount ? Math.max(0, totalCount - doneCount) : due.length;

  if (pin === "focus") {
    const idle = timer || { mode: "focus", remaining: durationsFor(snapshot).focus };
    return { tone: "calm", text: idle.mode === "break" ? "Pause bereit" : "Fokus bereit", side: clock(idle.remaining), short: clock(idle.remaining) };
  }
  if (pin === "exam") {
    if (exam && examDays !== null && examDays >= 0) {
      return { tone: examDays <= 3 ? "soon" : "calm", text: exam.title, side: examDays === 0 ? "heute" : dayLabel(examDays), short: dayShort(examDays) };
    }
    return { tone: "done", text: "Keine Prüfung geplant", side: "", short: "–" };
  }
  if (pin === "tasks") {
    if (overdue.length) return { tone: "warn", text: snapshot.openHomeworkCount + " offen", side: overdue.length + " überfällig", short: String(snapshot.openHomeworkCount) };
    return { tone: left ? "calm" : "done", text: snapshot.openHomeworkCount + " offen", side: totalCount ? doneCount + "/" + totalCount + " heute" : "", short: String(snapshot.openHomeworkCount) };
  }

  if (overdue.length) {
    return {
      tone: "warn",
      text: overdue.length > 1 ? overdue.length + " überfällig" : overdue[0].title,
      side: overdue.length > 1 ? "" : "überfällig",
      short: "!" + overdue.length,
    };
  }
  if (exam && examDays !== null && examDays >= 0 && examDays <= 3) {
    return { tone: "soon", text: exam.title, side: examDays === 0 ? "Prüfung heute" : "Prüfung " + dayLabel(examDays), short: dayShort(examDays) };
  }
  if (due.length) {
    return { tone: "soon", text: due.length > 1 ? due.length + " heute fällig" : due[0].title, side: due.length > 1 ? "" : "heute", short: String(due.length) };
  }
  if (left > 0) {
    return { tone: "calm", text: left === 1 ? "1 Punkt offen" : left + " Punkte offen", side: "heute", short: String(left) };
  }
  return { tone: "idle", text: "Study Hub", side: "", short: "SH" };
}
