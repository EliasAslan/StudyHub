import "./index.css";
import { ConnectedMonitorList, SeelenCommand, SeelenEvent, SeelenSettingsWidgetId, Settings, Widget, invoke, subscribe } from "@seelen-ui/lib";
import { HOVER_EVENTS, createUi, level, mayDock, persistable, transition } from "./src/state.js";
import { EDGES, frameFor, growDirection, isNear, marginsFor, monitorAt, nextMonitor, normalizePlacement, pickMonitor, placementAfterDrag, sameFrame } from "./src/placement.js";
import { FOREGROUND_START, readForeground, wantsOnTop } from "./src/foreground.js";
import {
  NOT_STUDY_HUB,
  SECTIONS,
  appFocus,
  checklistRows,
  cleanDisplay,
  clock,
  dayLabel,
  daysFrom,
  dueToday,
  durationsFor,
  pendingChanges,
  pillContent,
  todayKey,
  validateSnapshot,
  widgetActionsPath,
} from "./src/content.js";
import { appTimer, createLink, linkLabel, linkSilent, reconnectDelay, shouldReconnect, timerButton, timerModeText } from "./src/link.js";

/* global __WIDGET_VERSION__ */
const VERSION = typeof __WIDGET_VERSION__ === "string" ? __WIDGET_VERSION__ : "dev";
const $ = (id) => document.getElementById(id);

const DEFAULT_APP_URL = "https://em-vs-study-hub.vercel.app";
const SNAPSHOT_KEY = "studyhub-seelen-snapshot-v1";
const TIMER_KEY = "studyhub-seelen-timer-v1";
const STATE_KEY = "studyhub-seelen-ui-state-v3";
const ANNOUNCED_KEY = "studyhub-seelen-announced-v1";
const PLACE_KEY = "studyhub-seelen-place-v1";
const PENDING_KEY = "studyhub-seelen-pending-v1";

/* Geometry in logical (CSS) px. */
const OPEN_WIDTH = 340;
const PILL_H = 40;
const PILL_MIN = 168;
const PILL_MAX = 300;
const TAB_W = 44;
const TAB_H = 104;
const DOCK_LONG = 36;
const DOCK_THIN = 5;
const MOTION_MS = 340; // keep in sync with --motion in index.css

/* Interaction timing: long enough to ignore a mouse passing by, short enough to feel direct. */
const HOVER_OPEN_MS = 220;
const HOVER_CLOSE_MS = 450;
const WAKE_MS = 150;
const ANNOUNCE_MS = 6000;
const DWELL_MS = 120; // a state stays at least this long before the mouse may change it
const NEAR_PX = 24; // how close the mouse must come to wake the docked bar
const DRAG_THRESHOLD = 4;

// Outside Seelen UI (the preview inside Study Hub, tests) there is no widget
// window; everything else still works.
let widget = null;
try {
  widget = Widget.self;
} catch {
  widget = null;
}
const inSeelen = Boolean(widget);

/*
 * Settings that belong to this computer come from Seelen (metadata.yml).
 * Content settings travel with the Study Hub data (snapshot.display).
 */
const config = {
  appUrl: DEFAULT_APP_URL,
  edge: "top",
  offset: 0.5,
  gap: 12,
  monitorMode: "last",
  collapseMs: inSeelen ? 3000 : 0, // the preview in Study Hub never docks by itself
  hoverPeek: true,
  stayWhileTimer: true,
  layer: "auto",
  dockOnMaximized: false,
  shadow: "soft",
  motion: "system",
  liveLink: true,
};

/* Live link to Study Hub (src/link.js): state shown in the footer. */
const link = { channel: null, state: "off", mode: null, email: null, sheet: false, attempts: 0, retry: 0, refreshedAt: 0 };

let snapshot = null;
let timer = null;
let pending = {};
let timerInterval = null;
let refreshHandle = null;
let linkAliveHandle = null;
let statusTimeout = null;
let widgetReady = false;
let filePicking = false;
let announcedAppEnd = null;
let performanceExtreme = false;

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  // The preview inside Study Hub shares the app's storage: keep it clean.
  if (!inSeelen && key !== SNAPSHOT_KEY) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("[StudyHub] could not save", key, error);
  }
}

function loadSnapshot() {
  try {
    const data = read(SNAPSHOT_KEY, null);
    return data ? validateSnapshot(data) : null;
  } catch {
    return null;
  }
}

function durations() {
  return durationsFor(snapshot);
}

function loadTimer() {
  const d = durations();
  const fallback = { mode: "focus", remaining: d.focus, running: false, endsAt: null };
  const saved = read(TIMER_KEY, null);
  if (!saved || !["focus", "break"].includes(saved.mode)) return fallback;
  const endsAt = Number(saved.endsAt);
  if (saved.running === true && Number.isFinite(endsAt)) {
    const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    if (remaining > 0) return { mode: saved.mode, remaining, running: true, endsAt };
    const next = saved.mode === "focus" ? "break" : "focus";
    return { mode: next, remaining: d[next], running: false, endsAt: null };
  }
  const duration = d[saved.mode];
  const remaining = Number.isFinite(saved.remaining) ? Math.min(duration, Math.max(0, Math.floor(saved.remaining))) : duration;
  return { mode: saved.mode, remaining, running: false, endsAt: null };
}

function loadPending() {
  const saved = read(PENDING_KEY, null);
  if (!saved || typeof saved !== "object") return {};
  return Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === "boolean"));
}

/** Ticks Study Hub has taken over (or items that are gone) need no reminder any more. */
function prunePending() {
  const items = snapshot?.checklist?.items || [];
  const next = {};
  for (const [id, checked] of Object.entries(pending)) {
    const item = items.find((i) => i.id === id);
    if (item && item.checked !== checked) next[id] = checked;
  }
  pending = next;
  write(PENDING_KEY, pending);
}

/** A resting timer follows new Pomodoro lengths from Study Hub. */
function alignIdleTimer() {
  const d = durations();
  if (!timer.running && timer.remaining === timer.full) timer.remaining = d[timer.mode];
  timer.full = d[timer.mode];
}

function acceptSnapshot(raw, source, { keepDisplay = false } = {}) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  const before = snapshot?.display;
  snapshot = validateSnapshot(parsed);
  if (keepDisplay && before) snapshot = { ...snapshot, display: before };
  announcedAppEnd = null;
  write(SNAPSHOT_KEY, snapshot);
  prunePending();
  alignIdleTimer();
  render();
  scheduleRefresh();
  if (appFocus(snapshot) || linked()) startTicking();
  if (source) announce("Daten übernommen (Stand " + timeOf(snapshot.generatedAt) + ").");
  return snapshot;
}

/* ------------------------------------------------------------------ */
/* Live link                                                           */
/* ------------------------------------------------------------------ */

function linked() {
  return link.state === "ready" && !!link.channel;
}

function onBridge(msg) {
  link.state = ["ready", "needs-login", "needs-consent", "error"].includes(msg.status) ? msg.status : "error";
  link.attempts = 0; // it answered: the next outage starts the back-off from the beginning
  clearTimeout(link.retry);
  link.mode = msg.mode || null;
  link.email = msg.email || null;
  if (msg.status === "ready" && msg.snapshot) {
    try {
      acceptSnapshot(msg.snapshot, null, { keepDisplay: !!msg.keepDisplay });
    } catch (error) {
      console.warn("[StudyHub] bridge snapshot rejected", error);
    }
    if (link.sheet) setSheet(false);
  }
  renderLink();
  renderFocus();
}

function startLink() {
  clearTimeout(link.retry);
  link.channel?.destroy();
  link.channel = null;
  // The preview in Study Hub gets its data from the page; "?link=1" tests the bridge.
  const previewLink = !inSeelen && new URLSearchParams(window.location.search).has("link");
  if (!config.liveLink || (!inSeelen && !previewLink)) {
    link.state = "off";
    renderLink();
    return;
  }
  link.state = "connecting";
  link.channel = createLink({
    appUrl: config.appUrl,
    container: $("bridge-slot"),
    onMessage: onBridge,
    onTimeout: () => linkLost(),
  });
  if (!link.channel) link.state = "off";
  renderLink();
}

/** The bridge never answered, or stopped answering: show it and try again later by itself. */
function linkLost() {
  link.state = navigator.onLine === false ? "offline" : "error";
  renderLink();
  renderFocus();
  scheduleReconnect();
}

function scheduleReconnect() {
  clearTimeout(link.retry);
  if (!config.liveLink || !shouldReconnect(link.state)) return;
  link.retry = setTimeout(() => {
    // Never pull the frame away while the user is signing in inside it.
    if (link.sheet || !shouldReconnect(link.state)) return;
    link.attempts += 1;
    startLink();
  }, reconnectDelay(link.attempts));
}

/** Watchdog: a link that answered once but went quiet (sleep, network, an expired page). */
function checkLinkAlive() {
  if (!link.channel || link.state === "connecting" || shouldReconnect(link.state)) return;
  if (linkSilent({ lastHeardAt: link.channel.lastHeardAt?.() || 0 })) linkLost();
}

/** Fresh data when the panel opens, at most once a minute. */
function refreshLink() {
  if (!linked() || Date.now() - link.refreshedAt < 60_000) return;
  link.refreshedAt = Date.now();
  link.channel.send({ cmd: "refresh" });
}

function setSheet(open) {
  link.sheet = !!open && !!link.channel;
  $("bridge-sheet").hidden = !link.sheet;
  link.channel?.setVisible(link.sheet);
  if (link.sheet) dispatch("open");
  else if (shouldReconnect(link.state)) scheduleReconnect(); // a retry skipped while the sheet was open
  layout();
}

function renderLink() {
  const el = $("link-state");
  const label = linkLabel(link.state, link.mode);
  el.hidden = !label;
  el.textContent = label;
  el.dataset.state = link.state;
  el.title =
    link.state === "ready"
      ? link.mode === "cloud"
        ? "Live mit Study Hub verbunden" + (link.email ? " (" + link.email + ")" : "") + ". Klick: Verbindung"
        : "Live mit Study Hub in diesem Browser verbunden"
      : link.state === "needs-login" || link.state === "needs-consent"
        ? "Einmal anmelden, dann kommen Daten und Timer live"
        : "Study Hub ist nicht erreichbar. Die letzten Daten bleiben sichtbar.";
}

function sendTimer(action) {
  link.channel?.send({ cmd: "timer", action });
}

/* ------------------------------------------------------------------ */
/* Formatting, motion                                                  */
/* ------------------------------------------------------------------ */

const shortDate = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "short" });

function timeOf(iso) {
  return new Date(iso).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
}

function display() {
  return snapshot?.display || cleanDisplay(null);
}

function isStale() {
  if (!snapshot) return false;
  return (Date.now() - Date.parse(snapshot.generatedAt)) / 3600000 >= display().staleHours;
}

const reduceQuery = (() => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)");
  } catch {
    return null;
  }
})();

function reducedMotion() {
  if (config.motion === "reduced" || performanceExtreme) return true;
  if (config.motion === "full") return false;
  return Boolean(reduceQuery?.matches);
}

function applyLook() {
  const root = document.documentElement;
  root.dataset.motion = reducedMotion() ? "reduced" : "full";
  root.dataset.shadow = config.shadow;
  root.dataset.theme = display().theme;
  root.style.setProperty("--accent", display().accent);
}

reduceQuery?.addEventListener?.("change", applyLook);

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
/*
 * Every change goes through dispatch(): the pure state machine decides, then
 * the DOM and the window follow. Dispatch is synchronous, so fast clicks,
 * keys and hovers can never leave two transitions half done; CSS transitions
 * simply retarget, and window moves carry a generation number so a late
 * shrink can never undo a newer expand.
 */
let ui = createUi(read(STATE_KEY, null));
let lastChangeAt = 0;
const timers = { hoverOpen: 0, hoverClose: 0, announce: 0, wake: 0, idle: 0, dwell: 0 };
let hoverLatch = false; // set after closing under the mouse: no glance until it leaves
let wakeLatch = false; // set when the pill wakes from the bar: no glance until the mouse leaves the window

function clearTimer(name) {
  clearTimeout(timers[name]);
  timers[name] = 0;
}

function clearAllTimers() {
  for (const name of Object.keys(timers)) clearTimer(name);
}

function dispatch(event) {
  const next = transition(ui, event, { hoverPeek: config.hoverPeek });
  if (next === ui) return false;
  const stateChanged = next.state !== ui.state;
  ui = next;
  if (stateChanged) {
    clearAllTimers();
    lastChangeAt = Date.now();
  }
  syncDom();
  write(STATE_KEY, persistable(ui));
  if (stateChanged) {
    layout();
    if (ui.state === "compact") scheduleIdle();
    if (ui.state === "expanded") refreshLink();
  }
  return true;
}

/**
 * Mouse-driven changes wait until the current state has stood for DWELL_MS,
 * then re-check that they still apply. This stops ping-pong at the window
 * edge while the window grows and shrinks under the mouse.
 */
function dispatchHover(event, stillValid) {
  if (!HOVER_EVENTS.has(event)) return dispatch(event);
  const wait = DWELL_MS - (Date.now() - lastChangeAt);
  if (wait > 0) {
    clearTimer("dwell");
    timers.dwell = setTimeout(() => {
      if (stillValid()) dispatchHover(event, stillValid);
    }, wait);
    return false;
  }
  return dispatch(event);
}

function syncDom() {
  const sh = $("sh");
  const lv = level(ui.state);
  sh.dataset.state = ui.state;
  sh.dataset.source = ui.source || "";
  sh.classList.toggle("pinned", ui.pinned);
  $("peek").inert = lv < 1;
  $("panel").inert = lv < 2;
  $("island").inert = lv < 0;
  $("peek").setAttribute("aria-hidden", String(lv < 1));
  $("panel").setAttribute("aria-hidden", String(lv < 2));
  $("pill").setAttribute("aria-expanded", String(lv > 0));
  $("handle").tabIndex = lv < 0 ? 0 : -1;
  $("pin").setAttribute("aria-pressed", String(ui.pinned));
  $("pin").querySelector("span").textContent = ui.pinned ? "Angeheftet" : "Anheften";
  // Never leave keyboard focus inside a part that just closed.
  const active = document.activeElement;
  if (active && active !== document.body) {
    const closed = (lv < 1 && $("peek").contains(active)) || (lv < 2 && $("panel").contains(active)) || (lv < 0 && $("island").contains(active));
    if (closed) (lv < 0 ? $("handle") : $("pill")).focus({ preventScroll: true });
  }
}

/** Briefly show the glance for an event, without taking over a state the user chose. */
function announce(message, isError = false) {
  if (message) showStatus(message, isError);
  if (!dispatch("announce")) return;
  timers.announce = setTimeout(() => {
    if (!pointerInside()) dispatch("announce-end");
  }, ANNOUNCE_MS);
}

/* ---------- where the mouse is ---------- */
/*
 * Two sources, one answer. DOM hover is instant but needs the webview to
 * receive mouse events; Seelen's global mouse position works even when the
 * widget never had focus. pointerInside() trusts either.
 */
let globalMouse = null; // {x, y, t} in physical px
let globalInside = false;

function domHovered() {
  try {
    return $("island").matches(":hover") || $("sh").matches(":hover");
  } catch {
    return false;
  }
}

function pointerInside() {
  if (domHovered()) return true;
  return Boolean(globalMouse && Date.now() - globalMouse.t < 1500 && globalInside);
}

function noteActivity() {
  if (ui.state === "compact") scheduleIdle();
}

function scheduleIdle() {
  clearTimer("idle");
  if (!(config.collapseMs > 0) || ui.state !== "compact") return;
  timers.idle = setTimeout(tryIdle, config.collapseMs);
}

function tryIdle() {
  const timerRunning = Boolean(timer?.running || appFocus(snapshot));
  if (mayDock({ ui, delayMs: config.collapseMs, pointerInside: pointerInside() || drag.active, timerRunning, stayWhileTimer: config.stayWhileTimer })) {
    dispatchHover("idle", () => ui.state === "compact" && !pointerInside());
  } else if (ui.state === "compact") {
    scheduleIdle();
  }
}

function startHoverOpen() {
  if (ui.state !== "compact" || hoverLatch || wakeLatch || !config.hoverPeek || drag.active) return;
  if (timers.hoverOpen) return;
  timers.hoverOpen = setTimeout(() => {
    timers.hoverOpen = 0;
    if (pointerInside() && !drag.active) dispatchHover("hover-open", () => pointerInside() && !hoverLatch && !wakeLatch);
  }, HOVER_OPEN_MS);
}

function pointerGone() {
  hoverLatch = false;
  wakeLatch = false;
  clearTimer("hoverOpen");
  clearTimer("wake");
  if (ui.state === "preview" && ui.source !== "user") {
    clearTimer("hoverClose");
    timers.hoverClose = setTimeout(() => dispatchHover("hover-close", () => !pointerInside()), HOVER_CLOSE_MS);
  }
  noteActivity();
}

function startWake() {
  if (ui.state !== "docked" || timers.wake) return;
  timers.wake = setTimeout(() => {
    timers.wake = 0;
    // Show the pill, not the glance, until the mouse has left the window once
    // (the island grows under the mouse, which can fire leave/enter on it).
    wakeLatch = true;
    dispatchHover("wake", () => ui.state === "docked");
  }, WAKE_MS);
}

/* ---------- mouse in the window ---------- */

$("island").addEventListener("pointerenter", (event) => {
  if (event.pointerType === "touch" || drag.active) return;
  clearTimer("hoverClose");
  if (ui.state === "preview" && ui.source === "announce") {
    clearTimer("announce");
    dispatch("watched");
    return;
  }
  noteActivity();
  startHoverOpen();
});

$("island").addEventListener("pointerleave", () => {
  // Still inside the window margin: the shadow area counts as the island,
  // so the way from the pill to the panel never closes anything.
  if (!domHovered()) pointerGone();
});

document.documentElement.addEventListener("pointerenter", () => {
  if (ui.state === "docked") startWake();
});

document.documentElement.addEventListener("pointerleave", () => {
  pointerGone();
});

document.addEventListener("pointermove", () => noteActivity(), { passive: true });

$("handle").addEventListener("click", () => {
  wakeLatch = true;
  dispatch("wake");
});

$("pill").addEventListener("click", () => {
  if (drag.suppressClick) return;
  const wasOpen = ui.state === "expanded";
  dispatch("pill");
  if (wasOpen) hoverLatch = true; // the mouse is still on the pill: do not peek again right away
  else requestKeyboard();
});

// A click on the glance (not on a button) opens the mini app.
$("peek").addEventListener("click", (event) => {
  if (ui.state !== "preview" || event.target.closest("button, a, label, textarea, input")) return;
  dispatch("open");
  requestKeyboard();
});

// Clicks inside the panel keep it open and count as activity.
$("island").addEventListener("pointerdown", () => noteActivity());

// Click outside the island, but still inside the widget window (its margin).
document.addEventListener("pointerdown", (event) => {
  if (!$("island").contains(event.target) && !$("handle").contains(event.target)) dispatch("outside");
});

// Click anywhere else on the screen: the widget window loses focus.
window.addEventListener("blur", () => {
  if (filePicking || drag.active) return; // a file dialog or a drag took focus, the user is still here
  hoverLatch = false;
  dispatch("outside");
});

window.addEventListener("focus", () => {
  // Back from the file dialog (it was closed or a file was chosen).
  setTimeout(() => {
    filePicking = false;
  }, 300);
});

/**
 * Seelen does not activate a widget window on click, so keys never arrive.
 * Ask for focus explicitly (what Seelen's own popups do). Keys stay an extra:
 * everything works with the mouse alone.
 */
let keyboardAsked = false;
function requestKeyboard() {
  if (!inSeelen) return;
  widget.focus().then(
    () => {
      keyboardAsked = true;
    },
    (error) => {
      if (!keyboardAsked) console.warn("[StudyHub] keyboard focus refused", error);
    },
  );
}

/* ---------- keyboard (an extra, once the widget has focus) ---------- */

const ACTION_KEYS = {
  f: () => toggleTimer(),
  o: () => openApp(),
  p: () => togglePin(),
  h: () => dispatch("dock"),
  m: () => moveToNextMonitor(),
};

document.addEventListener("keydown", (event) => {
  noteActivity();
  const typing = event.target.closest?.("textarea, input");
  if (event.key === "Escape") {
    if (typing && event.target.id === "paste-box") {
      hidePasteBox();
      event.preventDefault();
      return;
    }
    if (dispatch("escape")) event.preventDefault();
    return;
  }
  if (typing || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    // Arrows only resize from the pill, so they never fight scrolling in the panel.
    if (event.target !== $("pill") && event.target !== $("handle")) return;
    event.preventDefault();
    const inward = growDirection(placement()) === "up" ? "ArrowUp" : "ArrowDown";
    dispatch(event.key === inward ? "step-down" : "step-up");
    return;
  }
  const action = ACTION_KEYS[event.key.toLowerCase()];
  if (action && !event.repeat && ui.state !== "docked") {
    event.preventDefault();
    action();
  }
});

function togglePin() {
  dispatch("pin");
  showStatus(ui.pinned ? "Angeheftet: bleibt offen, bis du es schliesst." : "Nicht mehr angeheftet.");
}

/* ------------------------------------------------------------------ */
/* Placement: edge, monitor, free position                             */
/* ------------------------------------------------------------------ */

let monitors = [];
let previewEdge = null;

function placement() {
  const local = read(PLACE_KEY, {}) || {};
  const monitorId = config.monitorMode === "primary" ? null : local.monitorId;
  return normalizePlacement({ ...local, monitorId, edge: previewEdge || config.edge, offset: config.offset, gap: config.gap });
}

function currentMonitor() {
  return pickMonitor(monitors, placement().monitorId);
}

function savePlace(patch) {
  const local = read(PLACE_KEY, {}) || {};
  write(PLACE_KEY, { ...local, ...patch });
}

function moveToNextMonitor() {
  const next = nextMonitor(monitors, currentMonitor()?.id);
  if (!next) return;
  savePlace({ monitorId: next.id });
  resetForeground();
  if (config.monitorMode === "primary") showStatus("In Seelen ist «Hauptbildschirm» gewählt. Dort auf «Zuletzt gewählt» stellen.", true);
  lastFrame = null;
  layout();
  showStatus("Auf Bildschirm " + (monitors.indexOf(next) + 1) + " verschoben.");
}

function syncEdge() {
  const p = placement();
  const sh = $("sh");
  const grow = growDirection(p);
  sh.dataset.edge = p.edge;
  sh.dataset.grow = grow;
  const m = marginsFor(p.edge, grow);
  sh.style.padding = `${m.top}px ${m.right}px ${m.bottom}px ${m.left}px`;
  $("move-screen").hidden = monitors.length < 2;
  $("seelen-settings").hidden = !inSeelen;
}

/* ---------- drag (free position only) ---------- */

const drag = { start: null, active: false, suppressClick: false, settle: 0 };

$("pill").addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !inSeelen || placement().edge !== "free") return;
  drag.start = { x: event.screenX, y: event.screenY };
});

$("pill").addEventListener("pointermove", (event) => {
  if (!drag.start || drag.active || !(event.buttons & 1)) return;
  if (Math.hypot(event.screenX - drag.start.x, event.screenY - drag.start.y) < DRAG_THRESHOLD) return;
  drag.start = null;
  drag.active = true;
  drag.suppressClick = true;
  clearAllTimers();
  if (ui.state !== "compact") dispatch("outside");
  widget.window.startDragging().catch((error) => {
    console.warn("[StudyHub] dragging not allowed", error);
    showStatus("Ziehen erlaubt diese Seelen-Version nicht. Position in den Seelen-Einstellungen wählen.", true);
    endDrag();
  });
});

window.addEventListener("pointerup", () => {
  drag.start = null;
  setTimeout(() => {
    drag.suppressClick = false;
  }, 0);
});

function endDrag() {
  drag.active = false;
  drag.start = null;
  setTimeout(() => {
    drag.suppressClick = false;
  }, 250);
  scheduleIdle();
}

async function finishDrag() {
  try {
    const position = await widget.window.outerPosition();
    // Sizes in logical px, scaled by the monitor the window landed on
    // (Windows rescales a window that crosses to a screen with another DPI).
    const from = currentMonitor()?.scaleFactor || 1;
    const landed = monitorAt(monitors, position.x + 1, position.y + 1)?.scaleFactor || from;
    const logical = lastFrame ? { width: (lastFrame.right - lastFrame.left) / from, height: (lastFrame.bottom - lastFrame.top) / from } : { width: 0, height: 0 };
    const pill = lastCompact || logical;
    const px = (s) => ({ width: Math.round(s.width * landed), height: Math.round(s.height * landed) });
    const next = placementAfterDrag(placement(), monitors, position, px(logical), px(pill));
    savePlace({ monitorId: next.monitorId, anchorX: next.anchorX, anchorY: next.anchorY });
  } catch (error) {
    console.warn("[StudyHub] could not read the new position", error);
  }
  endDrag();
  lastFrame = null; // the window is where the user left it; place it properly from there
  layout();
}

/* ------------------------------------------------------------------ */
/* Layout and window                                                   */
/* ------------------------------------------------------------------ */

let lastFrame = null;
let lastSize = null;
let lastCompact = null; // the pill's window size in logical px, for a drag that started open
let moveGeneration = 0;
let shrinkHandle = null;
let lastCompactWidth = PILL_MIN;

/** The pill's natural width: what its words need, within limits, in 8 px steps. */
function compactWidth() {
  const pill = $("pill");
  const probe = pill.cloneNode(true);
  probe.removeAttribute("id");
  probe.classList.add("probe");
  pill.parentElement.append(probe);
  // + the island's 1 px border on both sides, + 2 px for subpixel text widths.
  const width = Math.ceil(probe.getBoundingClientRect().width) + 4;
  probe.remove();
  return Math.min(PILL_MAX, Math.max(PILL_MIN, Math.ceil(width / 8) * 8));
}

function layerHeight(el) {
  return Math.ceil(el.scrollHeight);
}

/**
 * Sets the island's size (CSS animates it) and moves the window: grow first,
 * shrink only after the animation, so nothing is ever clipped.
 */
function layout() {
  syncEdge();
  const lv = level(ui.state);
  const p = placement();
  const side = p.edge === "left" || p.edge === "right";
  const monitor = currentMonitor();
  const screenH = monitor ? (monitor.rect.bottom - monitor.rect.top) / (monitor.scaleFactor || 1) : window.screen?.availHeight || 900;
  document.documentElement.style.setProperty("--scroll-max", Math.max(160, Math.min(420, Math.round(screenH * 0.62) - 200)) + "px");

  const peekH = lv >= 1 ? layerHeight($("peek")) : 0;
  const panelH = lv >= 2 ? layerHeight($("panel")) : 0;
  $("peek").style.height = peekH + "px";
  $("panel").style.height = panelH + "px";

  let width;
  let height;
  if (lv < 0) {
    width = side ? DOCK_THIN : DOCK_LONG;
    height = side ? DOCK_LONG : DOCK_THIN;
  } else if (lv === 0) {
    width = side ? TAB_W : compactWidth();
    height = side ? TAB_H : PILL_H;
  } else {
    width = OPEN_WIDTH;
    height = PILL_H + peekH + panelH;
  }
  const sh = $("sh");
  sh.style.setProperty("--island-w", width + "px");
  sh.style.setProperty("--island-h", height + "px");
  if (lv === 0 && !side) lastCompactWidth = width;
  const m = marginsFor(p.edge, growDirection(p));
  const mx = m.left + m.right;
  const my = m.top + m.bottom;
  sizeWindow(
    { width: width + mx, height: height + my },
    { width: (side ? TAB_W : lastCompactWidth) + mx, height: (side ? TAB_H : PILL_H) + my },
  );
}

function sizeWindow(size, compact) {
  const generation = ++moveGeneration;
  clearTimeout(shrinkHandle);
  const prev = lastSize || size;
  // During a change the window holds both the old and the new shape.
  const union = { width: Math.max(prev.width, size.width), height: Math.max(prev.height, size.height) };
  lastSize = size;
  lastCompact = compact;
  applyWindow(union, compact);
  if (union.width !== size.width || union.height !== size.height) {
    shrinkHandle = setTimeout(() => {
      if (generation === moveGeneration) applyWindow(size, compact);
    }, reducedMotion() ? 0 : MOTION_MS + 40);
  }
}

function applyWindow(size, compact) {
  if (!inSeelen) {
    if (window.parent !== window) {
      window.parent.postMessage({ type: "studyhub:size", width: size.width, height: size.height, edge: placement().edge }, window.location.origin);
    }
    return;
  }
  if (!widgetReady || drag.active) return;
  const monitor = currentMonitor();
  if (!monitor) return;
  const frame = frameFor(placement(), monitor, size, compact);
  if (sameFrame(frame, lastFrame)) return;
  lastFrame = frame;
  widget.setPosition(frame).catch((error) => console.warn("[StudyHub] move failed", error));
}

/* ------------------------------------------------------------------ */
/* Desktop integration: layer, fullscreen, global mouse                */
/* ------------------------------------------------------------------ */

let fullscreenHere = false;
let foreground = FOREGROUND_START;
let onTop = null;
let layerBusy = false;
let layerWarned = false;

/**
 * desktop  behind other windows (Seelen's Desktop preset)
 * top      always above other windows
 * auto     above, but steps back while a fullscreen app has focus on the
 *          same monitor (games, videos, presentations)
 */
async function applyLayer() {
  if (!inSeelen || layerBusy) return;
  const wanted = wantsOnTop(config.layer, fullscreenHere);
  if (onTop === wanted) return;
  layerBusy = true;
  try {
    await widget.window.setAlwaysOnTop(wanted);
    onTop = wanted; // only after it worked, so a refused change is tried again next time
  } catch (error) {
    if (!layerWarned) {
      console.warn("[StudyHub] layer change refused", error);
      if (wanted) showStatus("Diese Seelen-Version lässt das Widget nicht über andere Fenster.", true);
    }
    layerWarned = true;
    return;
  } finally {
    layerBusy = false;
  }
  // Something changed while the call was on its way (fullscreen ended, setting changed).
  if (wantsOnTop(config.layer, fullscreenHere) !== onTop) applyLayer();
}

/** The companion changed screens: what was fullscreen on the old one no longer matters. */
function resetForeground() {
  foreground = { ...foreground, fullscreenHere: false, maximized: false };
  if (fullscreenHere) {
    fullscreenHere = false;
    applyLayer();
  }
}

function watchForeground() {
  try {
    subscribe(SeelenEvent.GlobalFocusChanged, ({ payload }) => {
      const own = widget?.windowId || 0;
      const seen = readForeground(foreground, payload, { ownHwnd: own, monitorId: currentMonitor()?.id || null });
      foreground = seen;
      if (seen.own) return;
      fullscreenHere = seen.fullscreenHere;
      if (seen.enteredFullscreen) dispatch("dock");
      applyLayer();
      if (config.dockOnMaximized && seen.maximizedHere && ui.state === "compact") dispatch("idle");
      // Another app took the foreground: that is a click outside, even if we
      // never had focus. A title change of the same app is not.
      if (own && seen.switched && !drag.active && !filePicking && !pointerInside()) dispatch("outside");
    });
  } catch (error) {
    console.warn("[StudyHub] focus events unavailable", error);
  }
}

let mouseFrame = 0;
function watchGlobalMouse() {
  try {
    subscribe(SeelenEvent.GlobalMouseMove, ({ payload }) => {
      if (!Array.isArray(payload)) return;
      globalMouse = { x: payload[0], y: payload[1], t: Date.now() };
      if (mouseFrame) return; // one check per frame is plenty
      mouseFrame = requestAnimationFrame(() => {
        mouseFrame = 0;
        onGlobalMouse();
      });
    });
  } catch (error) {
    console.warn("[StudyHub] global mouse unavailable", error);
  }
}

function onGlobalMouse() {
  if (!lastFrame || !globalMouse) return;
  const scale = currentMonitor()?.scaleFactor || 1;
  const wasInside = globalInside;
  globalInside = isNear(lastFrame, globalMouse, 0);
  if (ui.state === "docked") {
    // Stepped back behind a fullscreen app: waking would only resize a window nobody can see.
    if (onTop === false && config.layer === "auto" && fullscreenHere) {
      clearTimer("wake");
      return;
    }
    if (isNear(lastFrame, globalMouse, NEAR_PX * scale)) startWake();
    else clearTimer("wake");
    return;
  }
  if (globalInside) {
    noteActivity();
    clearTimer("hoverClose");
    if (!wasInside) startHoverOpen();
  } else if (wasInside) {
    pointerGone();
  }
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function emptyRow(el, message) {
  const li = document.createElement("li");
  li.className = "empty";
  li.textContent = message;
  el.append(li);
}

/** A row that opens the matching place in Study Hub. */
function entryRow(entry) {
  const days = daysFrom(entry);
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "row";
  button.title = entry.title + " · in Study Hub öffnen";
  button.addEventListener("click", () => openApp(entry.kind === "exam" ? "/exams" : "/homework"));
  const dot = document.createElement("span");
  dot.className = "row-dot" + (entry.kind === "exam" ? " exam" : "") + (days !== null && days < 0 ? " overdue" : "");
  const title = document.createElement("span");
  title.className = "row-title";
  title.textContent = entry.title;
  const due = document.createElement("span");
  due.className = "row-due" + (days !== null && days < 0 ? " overdue" : "");
  due.textContent = entry.kind === "exam" ? "Prüfung " + dayLabel(days) : dayLabel(days);
  button.append(dot, title, due);
  li.append(button);
  return li;
}

/** A checklist row the user can tick here; Study Hub takes it over later. */
function checkRow(item) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "row check" + (item.checked ? " is-checked" : "") + (item.pending ? " is-pending" : "");
  button.setAttribute("role", "checkbox");
  button.setAttribute("aria-checked", String(item.checked));
  button.addEventListener("click", () => toggleCheck(item.id));
  const box = document.createElement("span");
  box.className = "box";
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>';
  const title = document.createElement("span");
  title.className = "row-title";
  title.textContent = item.text;
  button.append(box, title);
  if (item.pending) {
    const mark = document.createElement("span");
    mark.className = "row-due";
    mark.textContent = "neu";
    button.append(mark);
  }
  li.append(button);
  return li;
}

function toggleCheck(id) {
  const item = snapshot?.checklist?.items?.find((i) => i.id === id);
  if (!item) return;
  const current = Object.hasOwn(pending, id) ? pending[id] : item.checked;
  const wanted = !current;
  if (wanted === item.checked) delete pending[id];
  else pending[id] = wanted;
  write(PENDING_KEY, pending);
  if (linked()) link.channel.send({ cmd: "check", id, kind: item.kind, checked: wanted });
  renderToday();
  renderPill();
  layout();
}

function renderToday() {
  const d = display();
  const list = $("today-list");
  list.replaceChildren();
  const rows = checklistRows(snapshot, pending);
  if (rows && d.sections.checklist) {
    const done = rows.filter((r) => r.checked).length;
    $("today-count").textContent = rows.length ? done + " von " + rows.length : "";
    if (rows.length) rows.forEach((row) => list.append(checkRow(row)));
    else emptyRow(list, "Heute steht nichts an.");
  } else {
    const due = dueToday(snapshot);
    $("today-count").textContent = due.length ? String(due.length) : "";
    if (due.length) due.forEach((entry) => list.append(entryRow(entry)));
    else emptyRow(list, "Heute ist nichts fällig.");
  }
  const changes = pendingChanges(snapshot, pending);
  $("sync").hidden = !changes.length;
  $("sync-text").textContent = changes.length === 1 ? "1 Änderung noch nicht in Study Hub" : changes.length + " Änderungen noch nicht in Study Hub";
}

function renderDeadlines() {
  const d = display();
  const list = $("deadline-list");
  list.replaceChildren();
  let entries = (snapshot?.deadlines || []).filter((e) => (daysFrom(e) ?? 1) > 0);
  if (!d.sections.exam) entries = entries.filter((e) => e.kind !== "exam");
  const exam = snapshot?.nextExam;
  if (d.sections.exam && exam && !entries.some((e) => e.kind === "exam" && e.title === exam.title && e.date === exam.date)) {
    entries = [...entries, { ...exam, kind: "exam" }];
  }
  $("open-count").textContent = snapshot ? snapshot.openHomeworkCount + " offen" : "";
  if (entries.length) entries.slice(0, 4).forEach((entry) => list.append(entryRow(entry)));
  else emptyRow(list, "Keine weiteren Fristen.");
}

function renderPill() {
  const content = pillContent({ snapshot, timer, pin: display().pillPin, pending });
  const sh = $("sh");
  sh.dataset.tone = content.tone;
  sh.classList.toggle("stale", isStale());
  const changed = $("pill-text").textContent !== content.text;
  $("pill-text").textContent = content.text;
  $("pill-side").textContent = content.side;
  $("pill-short").textContent = content.short;
  $("pill").title = content.side ? content.text + " · " + content.side : content.text;
  $("pill").setAttribute("aria-label", "Study Hub: " + $("pill").title);
  $("handle").setAttribute("aria-label", "Study Hub einblenden: " + $("pill").title);
  // A new message fades in; a ticking clock does not.
  if (changed && content.tone !== "live") {
    $("pill").classList.remove("swap");
    void $("pill").offsetWidth;
    $("pill").classList.add("swap");
  }
  return changed;
}

function render() {
  applyLook();
  const d = display();
  const start = snapshot?.startHere;
  const startDays = start ? daysFrom(start) : null;
  const overdue = startDays !== null && startDays < 0;

  // preview: the next thing
  $("next-label").textContent = start ? (overdue ? "Überfällig" : start.kind === "exam" ? "Prüfung" : "Als Nächstes") : "Als Nächstes";
  $("next-label").classList.toggle("overdue", overdue);
  $("next-title").textContent = start ? start.title : snapshot ? "Nichts Dringendes" : "Noch keine Daten";
  $("next-meta").textContent = start
    ? [start.date ? shortDate.format(new Date(start.date + "T00:00:00")) : null, dayLabel(startDays)].filter(Boolean).join(" · ")
    : snapshot
      ? "Keine offenen Aufgaben und keine Prüfung in Sicht."
      : "In Study Hub «Daten kopieren», dann hier Strg+V.";

  const rows = checklistRows(snapshot, pending);
  const cl = snapshot?.checklist;
  const done = rows ? rows.filter((r) => r.checked).length : cl?.done || 0;
  const total = rows ? rows.length : cl?.total || 0;
  const pct = total ? Math.round((done / total) * 100) : 0;
  $("ring").hidden = !cl || !total || !d.sections.checklist;
  $("ring-value").style.strokeDashoffset = String(94.25 * (1 - pct / 100));
  $("ring-text").textContent = total ? done + "/" + total : "";
  $("ring").setAttribute("aria-label", "Checkliste: " + done + " von " + total + " erledigt");
  $("live").hidden = !d.sections.focus;
  $("timer-progress").hidden = !d.sections.focus;

  for (const key of SECTIONS) {
    const block = document.querySelector('.panel [data-section="' + key + '"]');
    if (block) block.hidden = !d.sections[key] || !snapshot;
  }
  if (!d.sections.today && d.sections.checklist && snapshot) document.querySelector('.panel [data-section="today"]').hidden = false;

  renderToday();
  renderDeadlines();
  renderFocus();
  renderStamp();
  layout();
}

function renderFocus() {
  if (linked()) {
    renderLinkedFocus();
    return;
  }
  const app = appFocus(snapshot);
  const d = durations();
  let seconds;
  let running;
  let progress;
  const toggle = $("timer-toggle");
  const minutes = snapshot?.focus?.minutesToday;
  if (app) {
    seconds = app.remaining;
    running = true;
    const total = (app.durationMs || 0) / 1000;
    progress = total ? Math.min(100, ((total - seconds) / total) * 100) : 0;
    $("timer-mode").textContent = app.phase === "work" ? "Läuft in Study Hub" : "Pause in Study Hub";
    toggle.dataset.icon = "open";
    $("timer-toggle-label").textContent = "Timer in Study Hub öffnen";
    $("timer-reset").hidden = true;
  } else {
    seconds = timer.remaining;
    running = timer.running;
    const total = d[timer.mode];
    progress = ((total - timer.remaining) / total) * 100;
    $("timer-mode").textContent = timer.running
      ? timer.mode === "focus" ? "Fokus läuft" : "Pause läuft"
      : timer.mode === "focus"
        ? timer.remaining < total ? "Fokus pausiert" : minutes ? minutes + " Min heute" : "Bereit für " + Math.round(total / 60) + " Min"
        : "Pause, " + Math.round(total / 60) + " Min";
    toggle.dataset.icon = timer.running ? "pause" : "play";
    $("timer-toggle-label").textContent = timer.running ? "Timer pausieren" : timer.remaining < total ? "Fortsetzen" : "Fokus starten";
    $("timer-reset").hidden = !timer.running && timer.remaining === total && timer.mode === "focus";
  }
  toggle.title = $("timer-toggle-label").textContent + " (F)";
  $("focus-task").textContent = app?.task || snapshot?.focus?.task || "";
  $("timer-display").textContent = clock(seconds);
  $("live").classList.toggle("running", running);
  $("timer-progress").style.setProperty("--value", Math.round(progress) + "%");
  $("timer-progress").setAttribute("aria-valuenow", String(Math.round(progress)));
  // The docked bar fills with the running round.
  $("sh").style.setProperty("--progress", running ? Math.round(progress) + "%" : "0%");
  // Only a different message can change the pill's width.
  if (renderPill() && ui.state === "compact") layout();
}

function renderStamp() {
  const el = $("stamp");
  if (!snapshot) {
    el.textContent = "Keine Daten · v" + VERSION;
    el.classList.remove("stale");
    return;
  }
  const generated = Date.parse(snapshot.generatedAt);
  const stale = isStale();
  const sameDay = todayKey(new Date(generated)) === todayKey();
  el.textContent = (stale ? "Veraltet · " : "Stand ") + (sameDay ? timeOf(snapshot.generatedAt) : shortDate.format(new Date(generated)));
  el.title = "Daten von " + new Date(generated).toLocaleString("de-CH") + " · Widget v" + VERSION;
  el.classList.toggle("stale", stale);
}

function showStatus(message, error = false) {
  const el = $("status");
  el.textContent = message;
  el.classList.toggle("error", error);
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => {
    el.textContent = "";
    layout();
  }, 5000);
  layout();
}

async function openApp(path = "") {
  const url = config.appUrl + (path ? "#" + path : "");
  if (inSeelen) {
    try {
      await invoke(SeelenCommand.OpenFile, { path: url });
      return;
    } catch (error) {
      console.warn("[StudyHub] open_file failed, trying window.open", error);
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Opens Seelen's settings window, where position and behaviour live. */
async function openSeelenSettings() {
  try {
    await invoke(SeelenCommand.TriggerWidget, { payload: { id: SeelenSettingsWidgetId } });
    showStatus("Seelen-Einstellungen: Widgets › Study Hub.");
  } catch (error) {
    console.warn("[StudyHub] could not open Seelen settings", error);
    showStatus("Seelen-Einstellungen bitte selbst öffnen: Widgets › Study Hub.", true);
  }
}

/* ------------------------------------------------------------------ */
/* Study Hub's timer while linked                                      */
/* ------------------------------------------------------------------ */

function renderLinkedFocus() {
  const t = appTimer(snapshot);
  const d = durations();
  const toggle = $("timer-toggle");
  const button = timerButton(t);
  const minutes = snapshot?.focus?.minutesToday;
  let seconds;
  let progress = 0;
  if (t) {
    seconds = t.status === "running" || t.status === "paused" ? t.remaining : 0;
    const total = (t.durationMs || 0) / 1000;
    progress = total ? Math.min(100, ((total - seconds) / total) * 100) : 100;
    $("timer-mode").textContent = timerModeText(t);
  } else {
    seconds = d.focus;
    $("timer-mode").textContent = minutes ? minutes + " Min heute" : "Bereit für " + Math.round(d.focus / 60) + " Min";
  }
  toggle.dataset.icon = button.icon;
  $("timer-toggle-label").textContent = button.label;
  toggle.title = button.label + " (F)";
  $("timer-reset").hidden = !t;
  $("timer-reset").title = "Timer beenden";
  $("focus-task").textContent = snapshot?.focus?.task || "";
  $("timer-display").textContent = clock(seconds);
  $("live").classList.toggle("running", t?.status === "running");
  $("timer-progress").style.setProperty("--value", Math.round(progress) + "%");
  $("timer-progress").setAttribute("aria-valuenow", String(Math.round(progress)));
  $("sh").style.setProperty("--progress", t?.status === "running" ? Math.round(progress) + "%" : "0%");
  if (renderPill() && ui.state === "compact") layout();
}

/* ------------------------------------------------------------------ */
/* Own timer (used when not linked and Study Hub's timer is not running) */
/* ------------------------------------------------------------------ */

function saveTimer() {
  write(TIMER_KEY, { mode: timer.mode, remaining: timer.remaining, running: timer.running, endsAt: timer.endsAt });
}

function tick() {
  if (timer.running && Number.isFinite(timer.endsAt)) {
    timer.remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
    if (timer.remaining === 0) {
      const done = timer.mode;
      const next = done === "focus" ? "break" : "focus";
      timer = { mode: next, remaining: durations()[next], full: durations()[next], running: false, endsAt: null };
      saveTimer();
      renderFocus();
      const message = done === "focus" ? "Runde geschafft. Zeit für eine Pause." : "Pause vorbei. Bereit für die nächste Runde.";
      if (display().autoPeek) announce(message);
      else showStatus(message);
    }
    saveTimer();
  }
  const f = snapshot?.focus;
  if (f?.status === "running" && f.endsAt && f.endsAt <= Date.now() && announcedAppEnd !== f.endsAt) {
    announcedAppEnd = f.endsAt;
    if (display().autoPeek) announce(f.phase === "work" ? "Die Runde in Study Hub ist vorbei." : "Die Pause in Study Hub ist vorbei.");
  }
  renderFocus();
  if (!timer.running && !appFocus(snapshot) && !linked()) stopTicking();
}

function startTicking() {
  if (!timerInterval) timerInterval = setInterval(tick, 1000);
}

function stopTicking() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function toggleTimer() {
  if (linked()) {
    sendTimer(timerButton(appTimer(snapshot)).action);
    startTicking();
    return;
  }
  if (appFocus(snapshot)) {
    openApp("/focus");
    return;
  }
  if (timer.running) {
    timer.remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
    timer.running = false;
    timer.endsAt = null;
  } else {
    if (timer.remaining <= 0) timer.remaining = durations()[timer.mode];
    timer.running = true;
    timer.endsAt = Date.now() + timer.remaining * 1000;
    startTicking();
  }
  saveTimer();
  renderFocus();
}

function resetTimer() {
  if (linked()) {
    sendTimer("stop");
    return;
  }
  const d = durations();
  timer = { mode: "focus", remaining: d.focus, full: d.focus, running: false, endsAt: null };
  saveTimer();
  renderFocus();
  layout();
}

/* ------------------------------------------------------------------ */
/* Getting data in: paste, clipboard button, file                     */
/* ------------------------------------------------------------------ */

function tryAccept(value, source) {
  try {
    acceptSnapshot(value, source);
    hidePasteBox();
    return true;
  } catch (error) {
    announce(error instanceof SyntaxError ? NOT_STUDY_HUB : error.message, true);
    return false;
  }
}

function hidePasteBox() {
  if ($("paste-box").hidden) return;
  $("paste-box").hidden = true;
  $("paste").focus({ preventScroll: true });
  layout();
}

document.addEventListener("paste", (event) => {
  const value = event.clipboardData?.getData("text/plain");
  if (!value) return;
  event.preventDefault();
  tryAccept(value, "paste");
});

$("paste").addEventListener("click", async () => {
  try {
    const value = await navigator.clipboard.readText();
    if (value && tryAccept(value, "clipboard")) return;
  } catch {
    // No clipboard permission in this webview: fall back to Ctrl+V.
  }
  const box = $("paste-box");
  box.hidden = false;
  box.value = "";
  box.focus();
  layout();
});

$("paste-box").addEventListener("blur", () => {
  setTimeout(() => {
    if (document.activeElement !== $("paste-box")) {
      $("paste-box").hidden = true;
      layout();
    }
  }, 0);
});

$("file-label").addEventListener("click", () => {
  filePicking = true;
});

$("snapshot-file").addEventListener("change", async (event) => {
  filePicking = false;
  const file = event.target.files?.[0];
  if (file) tryAccept(await file.text(), "file");
  event.target.value = "";
});

$("file-label").addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    event.stopPropagation();
    filePicking = true;
    $("snapshot-file").click();
  }
});

$("sync-apply").addEventListener("click", () => {
  const changes = pendingChanges(snapshot, pending);
  if (!changes.length) return;
  openApp(widgetActionsPath(changes));
  showStatus("Study Hub übernimmt die Häkchen. Danach dort «Daten kopieren» und hier Strg+V.");
});

$("open-app").addEventListener("click", () => openApp());
$("timer-toggle").addEventListener("click", toggleTimer);
$("timer-reset").addEventListener("click", resetTimer);
$("link-state").addEventListener("click", () => {
  if (link.state === "error" || link.state === "offline") startLink();
  else setSheet(!link.sheet);
});
$("bridge-close").addEventListener("click", () => setSheet(false));
$("pin").addEventListener("click", togglePin);
$("dock").addEventListener("click", () => dispatch("dock"));
$("move-screen").addEventListener("click", moveToNextMonitor);
$("seelen-settings").addEventListener("click", openSeelenSettings);

/* ------------------------------------------------------------------ */
/* Refresh, preview, settings, startup                                 */
/* ------------------------------------------------------------------ */

/** Re-render on the chosen interval so "heute/morgen" and the stamp stay right. */
function scheduleRefresh() {
  clearInterval(refreshHandle);
  refreshHandle = setInterval(() => {
    const stored = loadSnapshot();
    if (inSeelen && stored && stored.generatedAt !== snapshot?.generatedAt) {
      snapshot = stored;
      prunePending();
    }
    // Watchdog: a hover glance must never outlive the hover (e.g. a lost pointerleave).
    if (ui.state === "preview" && ui.source === "hover" && !pointerInside()) dispatch("hover-close");
    render();
    if (appFocus(snapshot)) startTicking();
  }, display().refreshMinutes * 60000);
}

/** Once a day, show the glance when something is overdue or due today. */
function announceUrgentOncePerDay() {
  if (!snapshot || !display().autoPeek) return;
  const due = dueToday(snapshot);
  if (!due.length) return;
  const today = todayKey();
  if (read(ANNOUNCED_KEY, null) === today) return;
  write(ANNOUNCED_KEY, today);
  const overdue = due.filter((e) => (daysFrom(e) ?? 0) < 0).length;
  announce(overdue ? overdue + " überfällig, " + (due.length - overdue) + " heute fällig." : due.length + " heute fällig.");
}

const LEGACY_STATES = { mini: "preview", full: "expanded", hidden: "docked" };
const STATE_NAMES = ["docked", "compact", "preview", "expanded"];

// Preview inside Study Hub: the settings page sends its current data here.
if (!inSeelen) {
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (msg?.type !== "studyhub:snapshot") return;
    try {
      snapshot = validateSnapshot(msg.snapshot);
      alignIdleTimer();
      if (EDGES.includes(msg.edge)) previewEdge = msg.edge;
      if (msg.look && typeof msg.look === "object") {
        if (["soft", "strong", "none"].includes(msg.look.shadow)) config.shadow = msg.look.shadow;
        if (typeof msg.look.hoverPeek === "boolean") config.hoverPeek = msg.look.hoverPeek;
        if (Number.isFinite(msg.look.collapseMs) && msg.look.collapseMs >= 0) config.collapseMs = msg.look.collapseMs;
        applyLook();
      }
      const wanted = LEGACY_STATES[msg.state] || msg.state || (typeof msg.expanded === "boolean" ? (msg.expanded ? "expanded" : "compact") : null);
      if (STATE_NAMES.includes(wanted) && wanted !== ui.state) {
        ui = { ...ui, state: wanted, source: wanted === "compact" || wanted === "docked" ? null : "user" };
        clearAllTimers();
        lastChangeAt = Date.now();
        syncDom();
      }
      render();
      scheduleRefresh();
      if (ui.state === "compact") scheduleIdle();
      if (appFocus(snapshot)) startTicking();
    } catch (error) {
      showStatus(error.message, true);
    }
  });
}

window.addEventListener("beforeunload", () => {
  clearInterval(refreshHandle);
  clearInterval(linkAliveHandle);
  clearTimeout(link.retry);
  link.channel?.destroy();
  stopTicking();
  clearAllTimers();
});

const COLLAPSE = { 3: 3000, 5: 5000, 10: 10000, 30: 30000, never: 0 };

/** Reads the Seelen settings of this widget; unknown values fall back to the defaults. */
function applyConfig(raw) {
  try {
    const url = new URL(String(raw["app-url"] || DEFAULT_APP_URL));
    config.appUrl = ["https:", "http:"].includes(url.protocol) ? url.href.replace(/\/$/, "") : DEFAULT_APP_URL;
  } catch {
    config.appUrl = DEFAULT_APP_URL;
  }
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const offset = Number(raw["edge-offset"]);
  const gap = Number(raw["edge-gap"]);
  const before = JSON.stringify([config.edge, config.offset, config.gap, config.monitorMode]);
  config.edge = pick(raw.position, EDGES, "top");
  config.offset = Number.isFinite(offset) ? Math.min(100, Math.max(0, offset)) / 100 : 0.5;
  config.gap = Number.isFinite(gap) ? gap : 12;
  config.monitorMode = pick(raw.monitor, ["last", "primary"], "last");
  config.collapseMs = COLLAPSE[String(raw["collapse-after"])] ?? 3000;
  config.hoverPeek = raw["hover-preview"] !== false;
  config.stayWhileTimer = raw["stay-while-timer"] !== false;
  // Older installs had a single switch; it meant "always on top".
  config.layer = pick(raw.layer, ["auto", "top", "desktop"], raw["always-on-top"] === true ? "top" : "auto");
  config.dockOnMaximized = raw["dock-on-maximized"] === true;
  config.shadow = pick(raw.shadow, ["soft", "strong", "none"], "soft");
  config.motion = pick(raw.motion, ["system", "full", "reduced"], "system");
  const linkBefore = JSON.stringify([config.liveLink, config.appUrl]);
  config.liveLink = raw["live-link"] !== false;
  applyLook();
  if (widgetReady && linkBefore !== JSON.stringify([config.liveLink, config.appUrl])) startLink();
  applyLayer();
  if (ui.state === "compact") scheduleIdle();
  if (before !== JSON.stringify([config.edge, config.offset, config.gap, config.monitorMode]) && widgetReady) {
    lastFrame = null;
    layout();
  }
}

async function loadSettings() {
  if (!inSeelen) return;
  try {
    const apply = (instance) => applyConfig(instance.getCurrentWidgetConfig?.() || {});
    apply(await Settings.getAsync());
    await Settings.onChange(apply);
  } catch (error) {
    console.warn("[StudyHub] settings unavailable, using defaults", error);
  }
}

async function loadMonitors() {
  try {
    monitors = (await ConnectedMonitorList.getAsync()).all();
    await ConnectedMonitorList.onChange((list) => {
      monitors = list.all();
      // A monitor came or went: re-place from scratch, on the saved monitor
      // if it is back, else on the main one. Only the pill moves screens.
      lastFrame = null;
      resetForeground();
      if (ui.state !== "compact" && ui.state !== "docked") dispatch("outside");
      layout();
    });
  } catch (error) {
    console.warn("[StudyHub] monitors unavailable", error);
    monitors = [];
  }
}

function watchPerformance() {
  try {
    subscribe(SeelenEvent.StatePerformanceModeChanged, ({ payload }) => {
      performanceExtreme = payload === "Extreme";
      applyLook();
    });
  } catch (error) {
    console.warn("[StudyHub] performance events unavailable", error);
  }
}

function watchMoves() {
  widget.window
    .onMoved(() => {
      if (!drag.active) return;
      clearTimeout(drag.settle);
      drag.settle = setTimeout(finishDrag, 350);
    })
    .catch((error) => console.warn("[StudyHub] move events unavailable", error));
  // Crossing to a screen with another DPI, Windows resizes the window by its
  // own guess after our move. Place it again from scratch once that settled.
  let scaleHandle = 0;
  widget.window
    .onScaleChanged(() => {
      clearTimeout(scaleHandle);
      scaleHandle = setTimeout(() => {
        lastFrame = null;
        layout();
      }, 80);
    })
    .catch((error) => console.warn("[StudyHub] scale events unavailable", error));
}

async function start() {
  snapshot = loadSnapshot();
  timer = loadTimer();
  timer.full = durations()[timer.mode];
  pending = loadPending();
  prunePending();
  syncDom();
  render();
  if (timer.running || appFocus(snapshot)) startTicking();
  scheduleRefresh();
  if (!inSeelen) {
    document.documentElement.classList.add("preview");
    if (new URLSearchParams(window.location.search).has("link")) {
      config.appUrl = window.location.origin;
      startLink();
    }
    return;
  }
  try {
    await loadSettings();
    await loadMonitors();
    // Position is ours: edge + monitor + offset, not the last pixel rect.
    await widget.init({ saveAndRestoreLastRect: false });
    widgetReady = true;
    lastFrame = null;
    lastSize = null;
    layout();
    watchForeground();
    watchGlobalMouse();
    watchPerformance();
    watchMoves();
    applyLayer();
    startLink();
    linkAliveHandle = setInterval(checkLinkAlive, 30_000);
    window.addEventListener("online", () => {
      if (shouldReconnect(link.state) && !link.sheet) startLink();
    });
    // A trigger from Seelen (a shortcut, if your Seelen version can bind one
    // to this widget) toggles the mini app.
    widget.onTrigger(() => {
      dispatch("hotkey");
      if (ui.state === "expanded") requestKeyboard();
    });
    await widget.ready();
    console.info("[StudyHub] widget ready", VERSION);
    scheduleIdle();
    announceUrgentOncePerDay();
  } catch (error) {
    console.error("[StudyHub] widget start failed", error);
    announce("Widget konnte nicht starten: " + (error?.message || error), true);
  }
}

start();
