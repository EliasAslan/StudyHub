/**
 * Device-local AI configuration. Never written to app state, backups or the
 * cloud. API keys are not stored here either: they live encrypted in the
 * secret vault (services/ai/secrets.js), one per connection.
 *
 * Shape: { enabled, connections: [{id, type, name, baseUrl, model}], active,
 * auto, recent: [{id, model}], numCtx, confirmAll } plus `model` mirrored from
 * the active connection. `type` is a provider of the catalogue; there may be
 * several connections of one type, each with its own key. With `auto` the
 * connections are tried from top to bottom instead of only the active one.
 */

import { derived, get, writable } from 'svelte/store';
import { AI_PROVIDERS, DEFAULT_NUM_CTX, DEFAULT_PROVIDER, normalizeBaseUrl, providerById } from '../data/aiConfig.js';

export const AI_STORAGE_KEY = 'studyhub_ai_v1';
const MAX_CONNECTIONS = 20;
const MAX_RECENT = 4;

export const DEFAULT_AI_SETTINGS = Object.freeze({
  enabled: false,
  connections: [],
  active: '',
  auto: false,
  recent: [],
  numCtx: DEFAULT_NUM_CTX,
  confirmAll: false,
  model: '',
});

function storage() {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanConnection(raw) {
  const info = providerById(raw?.type);
  if (!info || !text(raw.id)) return null;
  const model = text(raw.model) || info.defaultModel;
  return {
    id: text(raw.id),
    type: info.id,
    name: text(raw.name).slice(0, 40),
    baseUrl: info.fixedUrl ? info.baseUrl : normalizeBaseUrl(raw.baseUrl, info.baseUrl),
    model: info.retiredModels?.includes(model) ? info.defaultModel : model,
  };
}

/**
 * Up to 2.19 there was one entry per provider and one of them was active.
 * Its key is stored under the provider's id, so the connection keeps that id.
 * Entries that need a key wait in `legacy`: only the vault knows which of them
 * were ever set up (see adoptSavedKeys in services/ai/client.js).
 */
function migrated(source) {
  const saved = isObject(source.providers) ? source.providers : null;
  // Before providers existed the settings held one Ollama address and model.
  const ollamaOnly = !saved && !source.provider && !!(text(source.model) || text(source.baseUrl));
  if (!saved && !source.provider && !ollamaOnly) return {};
  const entries = ollamaOnly ? { ollama: { baseUrl: source.baseUrl, model: source.model } } : saved || {};
  const active = ollamaOnly ? 'ollama' : providerById(source.provider) ? source.provider : DEFAULT_PROVIDER;
  const connections = [];
  const legacy = [];
  for (const info of AI_PROVIDERS) {
    const connection = cleanConnection({ ...(isObject(entries[info.id]) ? entries[info.id] : {}), id: info.id, type: info.id, name: '' });
    const touched = connection.model !== info.defaultModel || connection.baseUrl !== info.baseUrl;
    if (info.id === active) connections.unshift(connection);
    else if (info.needsKey !== true && touched) connections.push(connection);
    else if (info.needsKey) legacy.push(connection);
  }
  return { connections, active, ...(legacy.length ? { legacy } : {}) };
}

export function normalizeAiSettings(raw) {
  const source = isObject(raw) ? raw : {};
  const from = Array.isArray(source.connections) ? source : migrated(source);
  const numCtx = Math.floor(Number(source.numCtx));
  const seen = new Set();
  const connections = (from.connections || [])
    .map(cleanConnection)
    .filter((c) => c && !seen.has(c.id) && seen.add(c.id))
    .slice(0, MAX_CONNECTIONS);
  const current = connections.find((c) => c.id === from.active) || connections[0];
  const recent = (Array.isArray(source.recent) ? source.recent : [])
    .filter((r) => text(r?.model) && connections.some((c) => c.id === r.id))
    .map((r) => ({ id: r.id, model: text(r.model) }))
    .slice(0, MAX_RECENT);
  const legacy = (Array.isArray(from.legacy) ? from.legacy : []).map(cleanConnection).filter(Boolean);
  return {
    enabled: source.enabled === true,
    connections,
    active: current?.id || '',
    auto: source.auto === true && connections.length > 1,
    recent,
    ...(legacy.length ? { legacy } : {}),
    numCtx: Number.isFinite(numCtx) ? Math.min(32768, Math.max(1024, numCtx)) : DEFAULT_NUM_CTX,
    confirmAll: source.confirmAll === true,
    model: current?.model || '',
  };
}

export function loadAiSettings() {
  const store = storage();
  if (!store) return normalizeAiSettings({});
  try {
    const raw = store.getItem(AI_STORAGE_KEY);
    if (!raw) return normalizeAiSettings({});
    return normalizeAiSettings(JSON.parse(raw));
  } catch {
    return normalizeAiSettings({});
  }
}

export const aiSettings = writable(loadAiSettings());

export const aiReady = derived(aiSettings, ($settings) => $settings.enabled);

/** "NVIDIA", or its own name; a second one without a name is "NVIDIA 2". */
export function connectionLabel(connection, settings = get(aiSettings)) {
  if (connection.name) return connection.name;
  const { label } = providerById(connection.type);
  const position = settings.connections.filter((c) => c.type === connection.type).findIndex((c) => c.id === connection.id);
  return position > 0 ? `${label} ${position + 1}` : label;
}

/** The catalogue entry of a connection plus its address, model and label. */
export function connectionProvider(connection, settings = get(aiSettings)) {
  return {
    ...providerById(connection.type),
    label: connectionLabel(connection, settings),
    connectionId: connection.id,
    baseUrl: connection.baseUrl,
    model: connection.model,
    numCtx: settings.numCtx,
  };
}

/** The chosen connection (with `auto` the first one), or null when none is set up. */
export function activeProvider(settings = get(aiSettings)) {
  const connection = settings.auto ? settings.connections[0] : settings.connections.find((c) => c.id === settings.active);
  return connection ? connectionProvider(connection, settings) : null;
}

function persist(next) {
  const store = storage();
  if (!store) return;
  try {
    const { model, ...rest } = next;
    store.setItem(AI_STORAGE_KEY, JSON.stringify(rest));
  } catch {
    // Quota or private mode: the in-memory setting still works this session.
  }
}

/** Merge a patch. Turning the AI off keeps every connection. */
export function saveAiSettings(patch = {}) {
  const next = normalizeAiSettings({ ...get(aiSettings), ...patch });
  aiSettings.set(next);
  persist(next);
  return next;
}

/** Add a connection and return it. The first of a type uses the type as its id. */
export function addConnection(type, fields = {}) {
  const { connections } = get(aiSettings);
  const id = connections.some((c) => c.id === type) ? `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}` : type;
  const next = saveAiSettings({ connections: [...connections, { ...fields, id, type }] });
  return next.connections.find((c) => c.id === id) || null;
}

export function updateConnection(id, patch) {
  return saveAiSettings({ connections: get(aiSettings).connections.map((c) => (c.id === id ? { ...c, ...patch, id, type: c.type } : c)) });
}

/** The caller also removes the connection's key from the vault. */
export function removeConnection(id) {
  return saveAiSettings({ connections: get(aiSettings).connections.filter((c) => c.id !== id) });
}

/** The order is the order in which `auto` tries them. */
export function moveConnectionUp(id) {
  const connections = [...get(aiSettings).connections];
  const index = connections.findIndex((c) => c.id === id);
  if (index < 1) return;
  connections.splice(index - 1, 0, ...connections.splice(index, 1));
  saveAiSettings({ connections });
}

/** Use one model of one connection from now on. */
export function selectModel(id, model) {
  const { connections, recent } = get(aiSettings);
  return saveAiSettings({
    connections: connections.map((c) => (c.id === id ? { ...c, model } : c)),
    active: id,
    auto: false,
    recent: [{ id, model }, ...recent.filter((r) => r.id !== id || r.model !== model)],
  });
}

export function resetAiSettings() {
  const next = normalizeAiSettings({});
  aiSettings.set(next);
  const store = storage();
  if (store) {
    try {
      store.removeItem(AI_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return next;
}

/** Whether the connections in use answered last time, for the settings overview: '', 'ok' or 'error'. */
export const aiHealth = writable({ kind: '' });
