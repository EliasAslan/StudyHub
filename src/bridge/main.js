/**
 * Widget bridge: a small page on Study Hub's own address that the Seelen
 * widget embeds in a hidden frame. It runs the app's data store, cloud sync
 * and timer engine (quietly) and talks to the widget with postMessage:
 *
 *   widget -> bridge  {type:'studyhub:bridge-cmd', cmd, ...}
 *     hello | refresh | timer {action} | check {id, kind, checked} | sign-out
 *   bridge -> widget  {type:'studyhub:bridge', status, mode, email, snapshot, keepDisplay, error}
 *     status: ready | needs-login | needs-consent | error
 *
 * Same browser as the app: it reads this browser's data directly and timer
 * changes reach open app tabs through 'storage' events. In Seelen's webview
 * (its own storage) it signs in to the cloud once and syncs like a device.
 * A widget on another origin must be allowed once here before any data is
 * sent, and data only ever goes to that one origin.
 */

import { get } from 'svelte/store';
import { appState, getState, updateHomework, toggleChecklistItem, flush } from '../lib/stores/app.js';
import { checklistForDay } from '../lib/data/checklist.js';
import { isEmptyDataset } from '../lib/services/cloudMap.js';
import { currentWidgetSnapshot } from '../lib/services/widgetSnapshot.js';
import {
  initPomodoro,
  setQuietMode,
  subscribePomodoro,
  getPomodoro,
  startPomodoro,
  pausePomodoro,
  resumePomodoro,
  chooseBreak,
  startNextRound,
  skipBreak,
  dismissPomodoro,
  getPomodoroPrefs,
  recommendedBreakType,
  STATUS,
} from '../lib/services/pomodoroEngine.js';
import { normalizeCycle } from '../lib/services/pomodoro.js';
import { BRIDGE_HEARTBEAT_MS, BRIDGE_SYNC_MS, bridgeMode, bridgeStatus, isAuthError, safeTargetOrigin } from './logic.js';

const ALLOWED_KEY = 'studyhub_bridge_allowed_v1';
const ui = document.getElementById('ui');

let cloud = null; // the cloud store module, loaded when configured
let parentOrigin = detectParentOrigin();
let status = 'starting';
let lastError = '';
let sendTimer = null;
let booted = false; // nothing is reported before the cloud had its chance to load

function detectParentOrigin() {
  try {
    if (window.parent === window) return window.location.origin;
    const ancestor = window.location.ancestorOrigins?.[0];
    if (ancestor) return safeTargetOrigin(ancestor);
    if (document.referrer) return safeTargetOrigin(new URL(document.referrer).origin);
  } catch {}
  return '';
}

function allowedOrigins() {
  try {
    return JSON.parse(localStorage.getItem(ALLOWED_KEY) || '[]');
  } catch {
    return [];
  }
}

function originAllowed() {
  if (!parentOrigin) return false;
  if (parentOrigin === window.location.origin) return true;
  return allowedOrigins().includes(parentOrigin);
}

function allowOrigin() {
  const list = new Set(allowedOrigins());
  list.add(parentOrigin);
  try {
    localStorage.setItem(ALLOWED_KEY, JSON.stringify([...list]));
  } catch {}
  update();
}

function session() {
  return cloud ? get(cloud.cloud).session : null;
}

function mode() {
  return bridgeMode({
    hasSession: !!session(),
    sameOrigin: window.parent === window || parentOrigin === window.location.origin,
    cloudConfigured: !!cloud,
    hasLocalData: !isEmptyDataset(getState()),
  });
}

function computeStatus() {
  return bridgeStatus({ originAllowed: originAllowed(), mode: mode() });
}

/** Send only to the verified parent origin; never to "*". */
function post(message) {
  if (!parentOrigin || window.parent === window) return;
  try {
    window.parent.postMessage({ type: 'studyhub:bridge', ...message }, parentOrigin);
  } catch (e) {
    console.warn('[bridge] could not reach the widget', e);
  }
}

function send() {
  clearTimeout(sendTimer);
  if (!booted) return;
  status = computeStatus();
  const base = { status, mode: mode(), email: cloud ? get(cloud.cloud).email : null, error: lastError || null };
  if (status !== 'ready') {
    post(base);
    return;
  }
  let snapshot = null;
  try {
    snapshot = currentWidgetSnapshot();
  } catch (e) {
    lastError = e?.message || 'Daten nicht lesbar.';
  }
  // Cloud mode has no widget look of this browser: the widget keeps its own.
  post({ ...base, snapshot, keepDisplay: mode() === 'cloud' });
}

function scheduleSend(delay = 400) {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(send, delay);
}

function update() {
  renderUi();
  send();
}

/* ---------- commands from the widget ---------- */

function timerAction(action) {
  const current = getPomodoro();
  let a = action;
  if (a === 'toggle') {
    if (!current) a = 'start';
    else if (current.status === STATUS.running) a = 'pause';
    else if (current.status === STATUS.paused) a = 'resume';
    else if (current.status === STATUS.workDone) a = 'break';
    else a = 'next';
  }
  if (a === 'start') startPomodoro({ minutes: normalizeCycle(getPomodoroPrefs()).workMinutes });
  else if (a === 'pause') pausePomodoro();
  else if (a === 'resume') resumePomodoro();
  else if (a === 'break') chooseBreak(recommendedBreakType(current, normalizeCycle(getPomodoroPrefs())));
  else if (a === 'next') startNextRound();
  else if (a === 'skip') skipBreak();
  else if (a === 'stop') dismissPomodoro();
}

function check({ id, kind, checked }) {
  if (typeof id !== 'string') return;
  const state = getState();
  if (kind === 'homework' || (state.homework || []).some((h) => h.id === id)) {
    const hw = (state.homework || []).find((h) => h.id === id);
    if (hw && hw.done !== !!checked) updateHomework(id, { done: !!checked });
  } else {
    const item = checklistForDay(state).items.find((i) => i.id === id);
    if (item && item.checked !== !!checked) toggleChecklistItem(item);
  }
  flush();
}

window.addEventListener('message', async (event) => {
  if (event.source !== window.parent || event.origin !== parentOrigin) return;
  const msg = event.data;
  if (msg?.type !== 'studyhub:bridge-cmd') return;
  if (msg.cmd === 'show-ui') {
    renderUi();
  }
  if (!originAllowed()) {
    send();
    return;
  }
  try {
    if (msg.cmd === 'hello') send();
    else if (msg.cmd === 'refresh') {
      await syncNow();
      send();
    } else if (msg.cmd === 'timer') timerAction(msg.action);
    else if (msg.cmd === 'check') check(msg);
    else if (msg.cmd === 'sign-out' && cloud) {
      await cloud.signOut();
      update();
    }
  } catch (e) {
    lastError = e?.message || 'Das hat nicht geklappt.';
    send();
  }
});

/* ---------- the small UI shown when the widget makes the frame visible ---------- */

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderUi() {
  status = computeStatus();
  ui.hidden = false;
  if (status === 'needs-consent') {
    ui.innerHTML = `
      <h1>Widget verbinden?</h1>
      <p>Ein Widget möchte deine Study-Hub-Daten anzeigen und den Timer steuern.</p>
      <p>Herkunft: <code>${esc(parentOrigin || 'unbekannt')}</code></p>
      <div class="row"><button class="primary" id="allow" ${parentOrigin ? '' : 'disabled'}>Verbinden</button></div>`;
    ui.querySelector('#allow')?.addEventListener('click', allowOrigin);
    return;
  }
  if (status === 'needs-login') {
    if (!cloud) {
      ui.innerHTML = `<h1>Keine Daten</h1><p>Cloud-Sync ist für diese Installation nicht eingerichtet.</p>`;
      return;
    }
    ui.innerHTML = `
      <h1>Mit Study Hub anmelden</h1>
      <p>Einmal anmelden: Das Widget zeigt dann deine Daten live und teilt den Timer mit der App.</p>
      <form id="login">
        <label>E-Mail <input name="email" type="email" autocomplete="username" required /></label>
        <label>Passwort <input name="password" type="password" autocomplete="current-password" required /></label>
        <div class="row"><button class="primary" type="submit">Anmelden</button></div>
        <p class="err" id="err">${esc(lastError)}</p>
      </form>`;
    ui.querySelector('#login')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      try {
        lastError = '';
        await cloud.signIn(String(form.get('email') || ''), String(form.get('password') || ''));
        await cloud.runSync({ reason: 'manual' }).catch(() => {});
      } catch (err) {
        lastError = err?.message || 'Anmeldung fehlgeschlagen.';
      }
      update();
    });
    return;
  }
  const email = cloud ? get(cloud.cloud).email : null;
  ui.innerHTML = `
    <h1>Verbunden</h1>
    <p>${mode() === 'cloud' ? `Live über die Cloud${email ? ` als ${esc(email)}` : ''}.` : 'Mit den Daten in diesem Browser.'}</p>
    ${mode() === 'cloud' ? '<div class="row"><button id="out">Abmelden</button></div>' : ''}`;
  ui.querySelector('#out')?.addEventListener('click', async () => {
    await cloud.signOut().catch(() => {});
    update();
  });
}

/* ---------- keeping the session and the data fresh ---------- */

/**
 * Pull the cloud (new homework, exams …): on the widget's request and every
 * few minutes. Without a session, ask Neon again first: after a start
 * without network (Windows login) the first check failed, and a token that
 * expired shows up here as an auth error.
 */
let syncing = null;
function syncNow() {
  if (!cloud || !booted || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve();
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      if (!session()) await cloud.refreshSession();
      if (session()) await cloud.runSync({ reason: 'auto' });
    } catch (e) {
      if (isAuthError(e)) await cloud.refreshSession().catch(() => {});
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/* ---------- start ---------- */

setQuietMode(true);
initPomodoro();
subscribePomodoro(({ reason }) => {
  if (reason !== 'tick' && reason !== 'subscribe') scheduleSend(150);
});
appState.subscribe(() => scheduleSend(500));
// Heartbeat: the widget treats a long silence as a lost link and reconnects.
setInterval(send, BRIDGE_HEARTBEAT_MS);
setInterval(() => syncNow().then(send), BRIDGE_SYNC_MS);
window.addEventListener('online', () => syncNow().then(send));

(async () => {
  try {
    const neon = await import('../lib/services/neonClient.js');
    if (neon.isNeonConfigured()) {
      cloud = await import('../lib/stores/cloud.js');
      await cloud.initCloud();
      cloud.cloud.subscribe(() => scheduleSend(300));
      const live = await import('../lib/stores/liveLink.js');
      live.startLiveLink();
    }
  } catch (e) {
    lastError = e?.message || '';
  }
  booted = true;
  update();
})();
