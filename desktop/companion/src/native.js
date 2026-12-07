/**
 * The bridge to the Tauri shell (src-tauri/src/lib.rs). In a normal browser
 * (development preview, end-to-end tests) a stand-in keeps everything in
 * localStorage under its own prefix, so the preview never touches the data of
 * a Study Hub tab on the same address.
 */

const tauri = typeof window !== 'undefined' ? window.__TAURI__ : undefined;

export const isNative = !!tauri?.core?.invoke;

const PREVIEW_PREFIX = 'companion-preview:';
const STORE_KEYS = ['studyhub_v1', 'studyhub_timer_v1', 'studyhub_pomodoro_prefs_v1', 'studyhub_pomodoro_history_v1', 'companion_prefs_v1'];

/** What the preview did, for tests: window geometry, mouse area, notifications, opened links. */
export const previewLog = { geometry: [], hit: [], notifications: [], opened: [], autostart: false, shown: false };
if (!isNative && typeof window !== 'undefined') window.__companionPreview = previewLog;

const preview = {
  store_read_all() {
    const out = {};
    for (const key of STORE_KEYS) {
      const text = localStorage.getItem(PREVIEW_PREFIX + key);
      if (text !== null) out[key] = text;
    }
    return out;
  },
  store_read_backup() {
    return null;
  },
  store_write({ key, value }) {
    if (!STORE_KEYS.includes(key)) throw new Error(`unknown store key: ${key}`);
    if (value === null || value === undefined) localStorage.removeItem(PREVIEW_PREFIX + key);
    else localStorage.setItem(PREVIEW_PREFIX + key, value);
  },
  store_location() {
    return 'Browser-Vorschau (localStorage)';
  },
  open_data_folder() {},
  window_geometry(args) {
    previewLog.geometry.push(args);
    document.documentElement.style.setProperty('--preview-w', `${args.width}px`);
    document.documentElement.style.setProperty('--preview-h', `${args.height}px`);
  },
  window_place({ placement }) {
    previewLog.geometry.push({ ...placement });
    document.documentElement.style.setProperty('--preview-w', `${placement.width}px`);
    document.documentElement.style.setProperty('--preview-h', `${placement.height}px`);
  },
  window_hit({ rect }) {
    previewLog.hit.push(rect || null);
  },
  window_show() {
    previewLog.shown = true;
  },
  window_hide() {
    previewLog.shown = false;
  },
  window_layer() {},
  monitors_list() {
    return [{ name: 'Vorschau', primary: true, width: 1920, height: 1080, scale: 1 }];
  },
  app_ready() {
    previewLog.ready = true;
  },
  notify({ title, body }) {
    previewLog.notifications.push({ title, body });
  },
  autostart_get() {
    return previewLog.autostart;
  },
  autostart_set({ enabled }) {
    previewLog.autostart = !!enabled;
  },
  open_external({ url }) {
    previewLog.opened.push(url);
  },
  app_info() {
    return { version: '1.0.0', updater: true, autostarted: false, preview: true };
  },
  // Preview: "?update" in the address pretends a 24 MB update exists and plays
  // its download (2 MB/s), so the progress view can be seen and tested.
  update_check() {
    if (!new URLSearchParams(location.search).has('update')) return null;
    return { version: '9.9.9', notes: 'Vorschau-Update\n- Rechtsklick-Menüs\n- Updates in der App', date: Math.floor(Date.now() / 1000) };
  },
  async update_install() {
    const total = 24_000_000;
    const step = 100;
    previewEmit('companion://update', { phase: 'check' });
    for (let t = step; ; t += step) {
      await new Promise((r) => setTimeout(r, step));
      const downloaded = Math.min(total, Math.round((t / 1000) * 2_000_000 * (0.8 + Math.random() * 0.4)));
      previewEmit('companion://update', { phase: 'download', downloaded, total, elapsedMs: t });
      if (downloaded >= total) break;
    }
    previewEmit('companion://update', { phase: 'verify' });
    await new Promise((r) => setTimeout(r, 600));
    previewEmit('companion://update', { phase: 'install', downloaded: total, total });
    await new Promise((r) => setTimeout(r, 1200));
    previewEmit('companion://update', { phase: 'restart' });
    previewLog.updated = true;
  },
  tray_update({ version }) {
    previewLog.trayUpdate = version || null;
  },
  app_quit() {},
};

export async function invoke(command, args = {}) {
  if (isNative) return tauri.core.invoke(command, args);
  const fn = preview[command];
  if (!fn) throw new Error(`unknown command: ${command}`);
  return fn(args);
}

/** Preview only: events the stand-in shell sends (see update_install). */
const previewListeners = new Map();
function previewEmit(event, payload) {
  for (const handler of previewListeners.get(event) || []) handler(payload);
}

/** Listen to an event from the shell; returns an unlisten function (async). */
export async function listen(event, handler) {
  if (!isNative) {
    const list = previewListeners.get(event) || new Set();
    list.add(handler);
    previewListeners.set(event, list);
    return () => list.delete(handler);
  }
  if (!tauri.event?.listen) return () => {};
  return tauri.event.listen(event, (e) => handler(e.payload));
}


/** The Study Hub website; `path` is a route such as '#/homework?id=…'. */
export const WEB_URL = 'https://em-vs-study-hub.vercel.app/';

/** Open a page of the website in the default browser. */
export function openWeb(path = '') {
  return invoke('open_external', { url: `${WEB_URL}${path}` }).catch(() => {});
}
