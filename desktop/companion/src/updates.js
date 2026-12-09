/**
 * In-app updates, one store for the whole companion: the settings page draws
 * it, Companion.svelte checks on start and every few hours, the tray names a
 * version found.
 *
 *   idle → checking → available | current | manual (link only) | error
 *   available → downloading → verifying → installing → restarting
 *
 * The check reads GitHub's release list: the newest "companion-v…" release and
 * its "…_x64-setup.exe" with size and SHA-256. update_install (lib.rs)
 * downloads that file with "companion://update" progress events, compares
 * size and checksum, and runs the installer in update mode, which restarts the
 * app. The numbers are worked out in logic.js (updateProgress).
 */
import { writable, get } from 'svelte/store';
import { invoke, listen, isNative } from './native.js';
import { isNewerVersion, updateProgress, describeUpdateError, pickUpdateAsset } from './logic.js';

const RELEASES = 'https://api.github.com/repos/EliasAslan/StudyHub/releases?per_page=20';
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

const IDLE = { state: 'idle', version: '', notes: '', date: null, url: '', asset: null, progress: null, error: '' };
export const update = writable({ ...IDLE });

let currentVersion = '';
let beforeInstall = async () => {};
let listening = false;

/** Called once by Companion.svelte. `save` runs before the installer replaces the app. */
export function initUpdates({ version = '', save } = {}) {
  currentVersion = version || currentVersion;
  if (save) beforeInstall = save;
  if (!listening) {
    listening = true;
    listen('companion://update', onProgress);
  }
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
        return { ...u, state: 'verifying', progress: u.progress ? { ...u.progress, secondsLeft: 0 } : u.progress };
      case 'install':
        return { ...u, state: 'installing' };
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

/** The release list; the browser preview with "?update" pretends a new one exists. */
async function fetchReleases() {
  if (!isNative && typeof location !== 'undefined' && new URLSearchParams(location.search).has('update')) {
    return [
      {
        tag_name: 'companion-v9.9.9',
        draft: false,
        prerelease: false,
        html_url: 'https://github.com/EliasAslan/StudyHub/releases',
        published_at: new Date().toISOString(),
        body: 'Vorschau-Update\n- Rechtsklick-Menüs\n- Updates in der App',
        assets: [
          {
            name: 'Study.Hub_9.9.9_x64-setup.exe',
            size: 24_000_000,
            digest: `sha256:${'0'.repeat(64)}`,
            browser_download_url: 'https://github.com/EliasAslan/StudyHub/releases/download/companion-v9.9.9/Study.Hub_9.9.9_x64-setup.exe',
          },
        ],
      },
    ];
  }
  const response = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

/**
 * Look for a newer version. `quiet`: a background check, which leaves an
 * error or "up to date" unannounced (what was found before stays).
 * @returns the state after the check
 */
export async function checkForUpdates({ quiet = false } = {}) {
  const before = get(update);
  if (updateBusy(before) || before.state === 'checking') return before;
  if (!quiet) update.set({ ...IDLE, state: 'checking' });
  let next;
  try {
    const releases = await fetchReleases();
    const latest = releases.find((r) => !r.draft && !r.prerelease && String(r.tag_name).startsWith('companion-v'));
    if (latest && isNewerVersion(latest.tag_name, currentVersion)) {
      const asset = pickUpdateAsset(latest);
      const verifiedAsset = asset && /^[a-f0-9]{64}$/i.test(asset.sha256 || '') ? asset : null;
      next = {
        ...IDLE,
        state: verifiedAsset ? 'available' : 'manual',
        version: latest.tag_name.replace('companion-v', ''),
        notes: latest.body || '',
        date: latest.published_at ? Date.parse(latest.published_at) : null,
        url: latest.html_url,
        asset: verifiedAsset,
      };
    } else next = { ...IDLE, state: 'current' };
  } catch {
    next = { ...IDLE, state: 'error', error: 'Keine Verbindung zu GitHub.' };
  }
  if (quiet && (next.state === 'error' || next.state === 'current') && before.state !== 'idle') next = before;
  update.set(next);
  const found = next.state === 'available' || next.state === 'manual';
  invoke('tray_update', { version: found ? next.version : null }).catch(() => {});
  return next;
}

/** Download and install; the app restarts into the new version when it worked. */
export async function installUpdate() {
  const u = get(update);
  if (updateBusy(u) || !u.asset) return;
  update.set({ ...u, state: 'downloading', progress: null, error: '' });
  try {
    await beforeInstall();
    await invoke('update_install', { asset: u.asset });
  } catch (error) {
    update.set({ ...u, state: 'error', progress: null, error: describeUpdateError(error?.message || error) });
  }
}
