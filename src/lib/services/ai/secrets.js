/**
 * Secret vault for AI provider keys.
 *
 * Keys never enter app state, localStorage, backups or the cloud sync. They
 * are encrypted with AES-GCM under a device key that WebCrypto creates as
 * non-extractable: script can use it to decrypt, but can never read or export
 * the raw key material, so a copied browser profile or a leaked IndexedDB
 * dump holds only ciphertext. Both live in their own IndexedDB database.
 *
 * Study Hub has no server of its own, so the browser must hold the key to call
 * the provider; this is the strongest storage available to it.
 */

const DB_NAME = 'studyhub-secrets';
const DB_VERSION = 1;
const KEYS = 'keys'; // device CryptoKey
const SECRETS = 'secrets'; // {id, iv, data, hint, savedAt}
const DEVICE_KEY_ID = 'device';

let dbPromise = null;
let memoryFallback = null; // tests and browsers without IndexedDB

function hasIndexedDb() {
  try {
    return typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;
  } catch {
    return false;
  }
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS);
        if (!db.objectStoreNames.contains(SECRETS)) db.createObjectStore(SECRETS, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

async function tx(storeName, mode, fn) {
  const db = await openDb();
  const transaction = db.transaction(storeName, mode);
  const result = await fn(transaction.objectStore(storeName));
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  return result;
}

async function deviceKey() {
  const existing = await tx(KEYS, 'readonly', (store) => request(store.get(DEVICE_KEY_ID)));
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  await tx(KEYS, 'readwrite', (store) => request(store.put(key, DEVICE_KEY_ID)));
  return key;
}

function hintFor(secret) {
  return secret.length > 8 ? `…${secret.slice(-4)}` : '…';
}

function secretId(providerId) {
  return `ai:${providerId}`;
}

export async function saveSecret(id, value) {
  const secret = String(value || '').trim();
  if (!secret) return removeSecret(id);
  const record = { id, hint: hintFor(secret), savedAt: Date.now() };
  if (!hasIndexedDb()) {
    memoryFallback = memoryFallback || new Map();
    memoryFallback.set(record.id, { ...record, plain: secret });
    return { hint: record.hint };
  }
  const key = await deviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(secret));
  await tx(SECRETS, 'readwrite', (store) => request(store.put({ ...record, iv, data })));
  return { hint: record.hint };
}

export async function readSecret(id) {
  if (!hasIndexedDb()) return memoryFallback?.get(id)?.plain || '';
  try {
    const record = await tx(SECRETS, 'readonly', (store) => request(store.get(id)));
    if (!record) return '';
    const key = await deviceKey();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, key, record.data);
    return new TextDecoder().decode(plain);
  } catch {
    return '';
  }
}

export async function removeSecret(id) {
  if (!hasIndexedDb()) {
    memoryFallback?.delete(id);
    return { hint: '' };
  }
  await tx(SECRETS, 'readwrite', (store) => request(store.delete(id)));
  return { hint: '' };
}

/** Store (or replace) the key for a provider. An empty value removes it. */
export async function saveProviderKey(providerId, value) {
  return saveSecret(secretId(providerId), value);
}

/** The decrypted key, or '' when none is saved or it cannot be read. */
export async function readProviderKey(providerId) {
  return readSecret(secretId(providerId));
}

/** Whether a key is saved, with its last characters for display. */
export async function providerKeyInfo(providerId) {
  const id = secretId(providerId);
  if (!hasIndexedDb()) {
    const entry = memoryFallback?.get(id);
    return entry ? { saved: true, hint: entry.hint } : { saved: false, hint: '' };
  }
  try {
    const record = await tx(SECRETS, 'readonly', (store) => request(store.get(id)));
    return record ? { saved: true, hint: record.hint || '' } : { saved: false, hint: '' };
  } catch {
    return { saved: false, hint: '' };
  }
}

export async function removeProviderKey(providerId) {
  return removeSecret(secretId(providerId));
}
