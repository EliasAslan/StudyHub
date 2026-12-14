// Keeps an open tab working across deploys.
//
// Every deploy gives the route chunks new file names, and the service worker
// (skipWaiting + cleanupOutdatedCaches) drops the old ones at once. A tab that
// was opened before the deploy still runs the old code, so its next
// `import('./views/X.svelte')` asks for a file that no longer exists and the
// view fails with «Ansicht nicht geladen». Instead of showing that card, we
// load the new version: on the next page switch after an update, or right away
// when a chunk is missing. A short guard in sessionStorage stops reload loops
// when the network itself is down.

const GUARD_KEY = 'studyhub_update_reload';
const GUARD_MS = 30_000;

let updateReady = false;

function storage() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

/** Reloads the page unless we already did so in the last 30 s. Returns true if it reloads. */
export function reloadForNewVersion({ now = Date.now(), store = storage(), reload = () => location.reload() } = {}) {
  const last = Number(store?.getItem(GUARD_KEY) || 0);
  if (last && now - last < GUARD_MS) return false;
  try {
    store?.setItem(GUARD_KEY, String(now));
  } catch {
    /* private mode: reload anyway, the guard is only a safety net */
  }
  reload();
  return true;
}

/**
 * Wraps a route loader: on failure it tries once more (a flaky network), then
 * reloads the page to fetch the current version. Only if that is not allowed
 * (we just reloaded) does the error reach the «Ansicht nicht geladen» card.
 */
export async function loadView(loader, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), reload = reloadForNewVersion } = {}) {
  try {
    return await loader();
  } catch (first) {
    try {
      await wait(400);
      return await loader();
    } catch (err) {
      // Never resolves: the page is about to reload.
      if (reload()) return new Promise(() => {});
      throw err;
    }
  }
}

/** True once a newer version has taken over this tab (see watchForUpdates). */
export function hasPendingUpdate() {
  return updateReady;
}

/** Call once at start-up. */
export function watchForUpdates() {
  if (typeof window === 'undefined') return;
  // Vite reports CSS/JS preload failures of a chunk with this event.
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewVersion()) event.preventDefault();
  });
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
  // The very first install also fires controllerchange (clientsClaim); that is
  // not an update, so only count it when a worker already controlled the tab.
  if (!sw || !sw.controller) return;
  sw.addEventListener('controllerchange', () => {
    updateReady = true;
  });
}
