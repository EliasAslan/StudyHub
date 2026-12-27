/**
 * Safety copy of the app data in IndexedDB, written a moment after every
 * save. localStorage stays the working store (fast, synchronous); the
 * mirror is there when localStorage is cleared, full or damaged. Also
 * written when a localStorage save fails, so nothing typed is lost.
 */

const DB_NAME = 'studyhub_mirror_v1';
const STORE = 'data';
const KEY = 'state';
let dbPromise = null;
let timer = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB fehlt.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function writeMirror(state) {
  // The connector runs the store on a server, where there is nothing to keep.
  if (typeof window === 'undefined') return false;
  try {
    const json = JSON.stringify(state);
    const db = await openDb();
    const at = Date.now();
    await done(db.transaction(STORE, 'readwrite').objectStore(STORE).put({ json, at, bytes: json.length }, KEY));
    lastWrittenAt = at;
    return true;
  } catch (e) {
    console.warn('Safety copy not written:', e);
    return false;
  }
}

/** Debounced: the copy follows a couple of seconds behind the last save. */
export function scheduleMirror(state, delay = 2000) {
  clearTimeout(timer);
  timer = setTimeout(() => writeMirror(state), delay);
}

/** {state, at, bytes} or null. */
export async function readMirror() {
  try {
    const db = await openDb();
    const row = await done(db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY));
    if (!row?.json) return null;
    return { state: JSON.parse(row.json), at: row.at, bytes: row.bytes };
  } catch {
    return null;
  }
}

/** Approximate size of the main localStorage entry, in bytes (UTF-16 → ×2). */
export function localDataBytes(key = 'studyhub_v1') {
  try {
    return (localStorage.getItem(key) || '').length * 2;
  } catch {
    return 0;
  }
}

/** Browsers allow roughly 5 MB per site in localStorage. */
export const LOCAL_LIMIT_BYTES = 5 * 1024 * 1024;
