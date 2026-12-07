/**
 * In-app updates, one store for the whole companion: the settings page draws
 * it, Companion.svelte checks on start and every few hours, the tray names a
 * version found.
 *
 *   idle → checking → available | current | manual (link only) | error
 *   available → downloading → verifying → installing → restarting
 *
 * The shell (update_check / update_install in lib.rs) does the work and sends
 * "companion://update" progress events; the numbers are worked out in
 * logic.js (updateProgress). If the release has no signed update files, or the
 * check fails, a look at GitHub's release list still finds a newer version and
 * offers its download page instead.
 */
import { writable, get } from 'svelte/store';
import { invoke, listen, isNative } from './native.js';
import { isNewerVersion, updateProgress, describeUpdateError } from './logic.js';

const RELEASES = 'https://api.github.com/repos/EliasAslan/StudyHub/releases?per_page=20';
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

const IDLE = { state: 'idle', version: '', notes: '', date: null, url: '', progress: null, error: '' };
export const update = writable({ ...IDLE });

let currentVersion = '';
let beforeInstall = async () => {};
let stopListening = null;

/** Called once by Companion.svelte. `save` runs before the installer replaces the app. */
export function initUpdates({ version = '', save } = {}) {
  currentVersion = version;
  if (save) beforeInstall = save;
  if (!stopListening) stopListening = listen('companion://update', onProgress);
}

export function setCurrentVersion(version) {
  currentVersion = version || currentVersion;
}

function onProgress(report) {
  update.update((u) => {
    switch (report?.phase) {
      case 'check':
        return { ...u, state: 'downloading', progress: null, error: '' };
      case 'download':
        return { ...u, state: 'downloading', progress: updateProgress(u.progress, report) };
      case 'verify':
        return { ...u, state: 'verifying' };
      case 'install':
        return { ...u, state: 'installing', progress: u.progress ? { ...u.progress, fraction: 1, secondsLeft: 0 } : u.progress };
      case 'restart':
        return { ...u, state: 'restarting' };
      default:
        return u;
    }
  });
}

/** True while a download or install runs: the page must not start another. */
export function updateBusy(u = get(update)) {
  return ['downloading', 'verifying', 'installing', 'restarting'].includes(u.state);
}

/**
 * Look for a newer version. `quiet`: a background check, which leaves an
 * error or "up to date" unannounced.
 * @returns the state after the check
 */
export async function checkForUpdates({ quiet = false } = {}) {
  const before = get(update);
  if (updateBusy(before) || before.state === 'checking') return before;
  if (!quiet) update.set({ ...IDLE, state: 'checking' });
  let next;
  try {
    const found = await invoke('update_check');
    next = found?.version
      ? { ...IDLE, state: 'available', version: found.version, notes: found.notes || '', date: found.date ? found.date * 1000 : null }
      : { ...IDLE, state: 'current' };
  } catch {
    next = await checkReleaseList();
  }
  if (quiet && (next.state === 'error' || next.state === 'current') && before.state !== 'idle') next = before;
  update.set(next);
  invoke('tray_update', { version: next.state === 'available' || next.state === 'manual' ? next.version : null }).catch(() => {});
  return next;
}

/** No signed update to install: is there a newer release to download by hand? */
async function checkReleaseList() {
  try {
    const response = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error(String(response.status));
    const releases = await response.json();
    const latest = releases.find((r) => !r.draft && !r.prerelease && String(r.tag_name).startsWith('companion-v'));
    if (latest && isNewerVersion(latest.tag_name, currentVersion)) {
      return { ...IDLE, state: 'manual', version: latest.tag_name.replace('companion-v', ''), notes: latest.body || '', url: latest.html_url };
    }
    return { ...IDLE, state: 'current' };
  } catch {
    return { ...IDLE, state: 'error', error: 'Keine Verbindung zu GitHub.' };
  }
}

/** Download and install; the app restarts into the new version when it worked. */
export async function installUpdate() {
  const u = get(update);
  if (updateBusy(u)) return;
  update.set({ ...u, state: 'downloading', progress: null, error: '' });
  try {
    await beforeInstall();
    await invoke('update_install');
    // Still here: nothing to install after all (or the preview).
    if (!isNative) return;
    if (get(update).state !== 'restarting') update.set({ ...IDLE, state: 'current' });
  } catch (error) {
    update.set({ ...u, state: 'error', progress: null, error: describeUpdateError(error?.message || error) });
  }
}

/** Forget a finished preview run or an error, back to what was found. */
export function resetUpdate() {
  update.set({ ...IDLE });
}
