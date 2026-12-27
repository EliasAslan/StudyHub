/**
 * Reactive cloud/session state. The UI subscribes here; network work stays in
 * the service modules. Sync never blocks local use.
 */

import { writable, get } from 'svelte/store';
import { getNeonClient, isNeonConfigured } from '../services/neonClient.js';
import {
  syncState,
  mergeStates,
  uploadMergedData,
  getLastSyncedUid,
  clearLastSyncedUid,
} from '../services/cloudSync.js';
import * as account from '../services/account.js';
import {
  getSyncStatus,
  recordSyncSuccess,
  recordSyncFailure,
  translateSyncError,
  formatLastSynced,
} from '../services/syncStatus.js';
import { normalizeState } from '../data/entities.js';
import { saveRestorePoint, contentSignature } from '../services/restorePoints.js';
import { getState, replaceState, applyTheme, applyAccent, applyLook, setSyncHandler, markCloudSynced } from './app.js';

const configured = isNeonConfigured();

export const cloud = writable({
  configured,
  ready: false,
  session: null,
  email: null,
  name: '',
  syncing: false,
  lastSynced: formatLastSynced(getSyncStatus()),
  lastError: null,
  message: '',
  accountUid: getLastSyncedUid(),
  online: typeof navigator === 'undefined' || navigator.onLine !== false,
  syncPending: false,
  lastMerge: null,
});

let client = null;
let started = false;
let authSubscription = null;
let syncTimer = null;
let inFlight = null;
let syncAfterFlight = false;
let autoRetryCount = 0;
/** While the account is being deleted, nothing may be uploaded again. */
let syncPaused = false;

function isOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function onNetworkOnline() {
  patch({ online: true });
  if (get(cloud).session && get(cloud).syncPending) scheduleSync(700);
}

function onNetworkOffline() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
  patch({ online: false, syncPending: !!get(cloud).session, syncing: false });
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible' && get(cloud).session && isOnline()) scheduleSync(1200);
}

function patch(updates) {
  cloud.update((state) => ({ ...state, ...updates }));
}

/** The Neon client, for the live timer and the widget bridge. */
export function cloudClient() {
  return clientOrThrow();
}

function clientOrThrow() {
  if (!client) client = getNeonClient();
  return client;
}

function applySession(session) {
  const user = session?.user || null;
  patch({
    ready: true,
    session,
    email: user?.email || null,
    name: user?.user_metadata?.displayName || '',
    accountUid: getLastSyncedUid(),
  });
}

export async function initCloud() {
  if (started) return;
  started = true;
  if (!configured) {
    patch({ ready: true });
    return;
  }

  try {
    client = getNeonClient();
    patch({ online: isOnline() });
    window.addEventListener('online', onNetworkOnline);
    window.addEventListener('offline', onNetworkOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    // Listen before the first check: if that check fails (no network yet),
    // a later sign-in or session must still reach this store.
    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      applySession(session);
      // Token refreshes fire this too; only a real sign-in needs a sync.
      if (session && event === 'SIGNED_IN') scheduleSync(800);
      if (!session) clearPending();
    });
    authSubscription = listener?.subscription || null;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    applySession(data.session);

    // Coalesce rapid edits but push changes soon in the background.
    setSyncHandler(() => scheduleSync(3500));

    if (data.session) {
      patch({ syncPending: true });
      scheduleSync(500);
    }
  } catch (error) {
    patch({ ready: true, lastError: translateSyncError(error), message: '' });
  }
}

/**
 * Ask Neon for the current session again and apply it. For long-running
 * pages (the widget bridge) whose first check failed offline, or whose
 * token stopped working. Returns whether a session is active.
 */
export async function refreshSession() {
  if (!configured) return false;
  const { data, error } = await clientOrThrow().auth.getSession();
  if (error) throw error;
  applySession(data?.session || null);
  return !!data?.session;
}

export function stopCloud() {
  authSubscription?.unsubscribe?.();
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', onNetworkOnline);
    window.removeEventListener('offline', onNetworkOffline);
  }
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
  authSubscription = null;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
  started = false;
}

/** Forget queued work, e.g. after signing out. */
function clearPending() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
  syncAfterFlight = false;
  autoRetryCount = 0;
  patch({ syncPending: false, syncing: false });
}

export async function signIn(email, password) {
  const neon = clientOrThrow();
  const { error } = await neon.auth.signInWithPassword({ email, password });
  if (error) throw error;
  patch({ message: 'Angemeldet.' });
  scheduleSync(300);
}

export async function signUp(email, password) {
  const neon = clientOrThrow();
  const { data, error } = await neon.auth.signUp({ email, password });
  if (error) throw error;
  patch({
    message: data.session
      ? 'Konto erstellt und angemeldet.'
      : 'Konto erstellt. Bitte E-Mail bestätigen.',
  });
}

/** The address of this app without query and hash, e.g. https://…/ */
function appAddress() {
  return `${window.location.origin}${window.location.pathname}`;
}

export async function resetPassword(email) {
  await account.requestPasswordReset(clientOrThrow(), email, appAddress());
}

/** Read the session from the server, past the client's cache. */
async function reloadSession() {
  const { data, error } = await clientOrThrow().auth.getSession({ forceFetch: true });
  if (error) throw error;
  if (data?.session) applySession(data.session);
}

export async function saveAccountName(name) {
  await account.changeName(clientOrThrow(), name);
  await reloadSession();
}

export async function changeAccountPassword(input) {
  await account.changePassword(clientOrThrow(), input);
  // The password is changed by now: a failed refresh is not a failed change.
  await reloadSession().catch(() => {});
}

export function signOutOtherDevices() {
  return account.signOutOtherDevices(clientOrThrow());
}

export function canChangeEmail() {
  return account.emailChangeAvailable(clientOrThrow(), get(cloud).email);
}

/** Returns "changed", or "mail" while the new address waits to be confirmed. */
export async function changeAccountEmail(newEmail) {
  await account.requestEmailChange(clientOrThrow(), newEmail, `${appAddress()}#/settings/account`);
  await reloadSession().catch(() => {});
  return get(cloud).email?.toLowerCase() === newEmail.toLowerCase() ? 'changed' : 'mail';
}

export function canDeleteLogin() {
  return account.loginDeletionAvailable(clientOrThrow());
}

/**
 * Delete everything in the cloud and, where the server allows it, the login.
 * The data on this device stays. Returns what happened to the login:
 * "deleted", "mail" (confirm by link) or "kept".
 */
export async function deleteAccount(password, { withLogin }) {
  const neon = clientOrThrow();
  const { email, session } = get(cloud);
  syncPaused = true;
  clearPending();
  try {
    await inFlight?.catch(() => {});
    await account.confirmPassword(neon, email, password);
    await account.deleteCloudRows(neon, session?.user?.id);
    let login = 'kept';
    if (withLogin) login = await account.deleteLogin(neon, password).catch(() => 'kept');
    // Other devices still hold the data and would upload it again.
    if (login !== 'deleted') await account.signOutOtherDevices(neon).catch(() => {});
    // This device may join another account from now on.
    clearLastSyncedUid();
    // With the login gone the server may refuse; the session is over either way.
    await neon.auth.signOut().catch(() => {});
    clearPending();
    patch({ session: null, email: null, name: '', accountUid: null, lastError: null, message: '' });
    return login;
  } finally {
    syncPaused = false;
  }
}

export async function signOut() {
  const neon = clientOrThrow();
  const { error } = await neon.auth.signOut();
  if (error) throw error;
  clearPending();
  patch({ session: null, email: null, name: '', message: 'Abgemeldet. Lokale Daten bleiben.' });
}

export function scheduleSync(delay = 3500) {
  if (!configured || syncPaused || !get(cloud).session) return;
  patch({ syncPending: true });
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
  if (!isOnline()) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (get(cloud).session && isOnline()) runSync({ reason: 'auto' }).catch(() => {});
  }, delay);
}

async function applyMerged(result, { upload }) {
  // The fetch took a moment; edits made meanwhile must not be overwritten.
  // Merge the cloud into the *current* local state, not the one we started with.
  const local = getState();
  const fresh = mergeStates(local, result.cloudState);
  const merged = normalizeState(fresh.mergedState);
  // Keep a way back whenever the cloud changes what is on this device.
  if (contentSignature(local) !== contentSignature(merged)) saveRestorePoint(local, 'cloud');
  patch({ lastMerge: { at: Date.now(), overwritten: fresh.erasureCount || 0, level: result.cloudLevel || 1 } });
  replaceState(merged, { saveNow: true });
  applyTheme(merged.settings.theme);
  applyAccent(merged.settings.accent);
  applyLook(merged.settings.look);
  if (upload) {
    await uploadMergedData(clientOrThrow(), merged, { cloudTables: result.cloudTables, uid: result.uid });
  }
  return fresh;
}

/** Merge cloud + local, apply locally, and upload the merged result. */
export async function runSync({ reason = 'manual', upload = true } = {}) {
  if (!configured || syncPaused) return null;
  if (!isOnline()) {
    patch({ online: false, syncPending: !!get(cloud).session });
    if (reason === 'auto') return null;
    throw Object.assign(new Error('Du bist offline. Die Änderungen warten auf eine Internetverbindung.'), { code: 'OFFLINE' });
  }
  if (inFlight) {
    if (reason === 'auto') syncAfterFlight = true;
    return inFlight;
  }

  inFlight = (async () => {
    patch({ syncing: true, message: '', lastError: null });
    try {
      const neon = clientOrThrow();
      const result = await syncState(neon, getState());
      const applied = await applyMerged(result, { upload });
      const direction = upload ? 'upload' : 'download';
      const status = recordSyncSuccess(direction);
      markCloudSynced();
      autoRetryCount = 0;
      patch({
        syncing: false,
        online: isOnline(),
        syncPending: false,
        lastError: null,
        lastSynced: formatLastSynced(status),
        accountUid: getLastSyncedUid(),
        message: reason === 'auto' ? '' : 'Synchronisiert.',
      });
      return { ...result, ...applied };
    } catch (error) {
      const translated = translateSyncError(error);
      recordSyncFailure(error?.code || error?.status?.toString?.() || translated.code);
      const connectivityFailure = translated.code === 'OFFLINE' || translated.code === 'NETWORK';
      patch({
        syncing: false,
        online: isOnline(),
        syncPending: connectivityFailure,
        lastError: translated,
        message: '',
      });
      if (connectivityFailure && isOnline() && autoRetryCount < 5) {
        autoRetryCount += 1;
        scheduleSync(Math.min(5000 * 2 ** (autoRetryCount - 1), 60000));
      }
      throw error;
    } finally {
      inFlight = null;
      if (syncAfterFlight) {
        syncAfterFlight = false;
        scheduleSync(900);
      }
    }
  })();

  return inFlight;
}

/** Cloud-only refresh (merge, apply locally, no upload). */
export function loadCloud() {
  return runSync({ reason: 'manual', upload: false });
}
