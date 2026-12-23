/**
 * Device-local AI configuration. Never written to app state, backups or the
 * cloud. API keys are not stored here either: they live encrypted in the
 * secret vault (services/ai/secrets.js).
 *
 * Shape: { enabled, provider, providers: {id: {baseUrl, model}}, numCtx,
 * confirmAll } plus `baseUrl` and `model` mirrored from the active provider
 * for callers that only need those two.
 */

import { derived, get, writable } from 'svelte/store';
import {
  AI_PROVIDERS,
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  DEFAULT_NUM_CTX,
  DEFAULT_PROVIDER,
  normalizeBaseUrl,
  providerById,
} from '../data/aiConfig.js';

export const AI_STORAGE_KEY = 'studyhub_ai_v1';

function defaultProviders() {
  return Object.fromEntries(
    AI_PROVIDERS.map((p) => [p.id, { baseUrl: p.baseUrl, model: p.defaultModel }]),
  );
}

function withActive(settings) {
  const active = settings.providers[settings.provider];
  return { ...settings, baseUrl: active.baseUrl, model: active.model };
}

export const DEFAULT_AI_SETTINGS = Object.freeze(
  withActive({
    enabled: false,
    provider: DEFAULT_PROVIDER,
    providers: defaultProviders(),
    numCtx: DEFAULT_NUM_CTX,
    confirmAll: false,
  }),
);

function storage() {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function cleanModel(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export function normalizeAiSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const numCtx = Math.floor(Number(source.numCtx));
  const rawProviders =
    source.providers && typeof source.providers === 'object' && !Array.isArray(source.providers)
      ? source.providers
      : null;
  // Before providers existed the settings held one Ollama address and model.
  const legacyOllama = !rawProviders && !!(cleanModel(source.model, '') || String(source.baseUrl || '').trim());

  const providers = {};
  for (const p of AI_PROVIDERS) {
    const entry = (rawProviders && rawProviders[p.id]) || (legacyOllama && p.id === 'ollama' ? source : {}) || {};
    providers[p.id] = {
      baseUrl: p.fixedUrl ? p.baseUrl : normalizeBaseUrl(entry.baseUrl, p.baseUrl),
      model: cleanModel(entry.model, p.id === 'ollama' ? DEFAULT_MODEL : p.defaultModel),
    };
    if (p.retiredModels?.includes(providers[p.id].model)) providers[p.id].model = p.defaultModel;
  }
  const provider = providerById(source.provider)
    ? source.provider
    : legacyOllama
      ? 'ollama'
      : DEFAULT_PROVIDER;

  return withActive({
    enabled: source.enabled === true,
    provider,
    providers,
    numCtx: Number.isFinite(numCtx) ? Math.min(32768, Math.max(1024, numCtx)) : DEFAULT_NUM_CTX,
    confirmAll: source.confirmAll === true,
  });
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

/** The active provider's catalogue entry plus its saved address and model. */
export function activeProvider(settings = get(aiSettings)) {
  const info = providerById(settings.provider) || providerById(DEFAULT_PROVIDER);
  return { ...info, ...settings.providers[info.id], numCtx: settings.numCtx };
}

function persist(next) {
  const store = storage();
  if (!store) return;
  try {
    const { baseUrl, model, ...rest } = next;
    store.setItem(AI_STORAGE_KEY, JSON.stringify(rest));
  } catch {
    // Quota or private mode: the in-memory setting still works this session.
  }
}

/**
 * Merge a patch. `baseUrl` and `model` apply to the active provider (or to
 * `patch.provider` when it switches at the same time). Turning the AI off
 * keeps every provider setting.
 */
export function saveAiSettings(patch = {}) {
  const current = get(aiSettings);
  const { baseUrl, model, providers: providerPatch, ...rest } = patch;
  const provider = rest.provider || current.provider;
  const providers = { ...current.providers };
  for (const [id, entry] of Object.entries(providerPatch || {})) {
    providers[id] = { ...providers[id], ...entry };
  }
  if (baseUrl !== undefined || model !== undefined) {
    providers[provider] = {
      ...providers[provider],
      ...(baseUrl !== undefined ? { baseUrl } : {}),
      ...(model !== undefined ? { model } : {}),
    };
  }
  const next = normalizeAiSettings({ ...current, ...rest, provider, providers });
  aiSettings.set(next);
  persist(next);
  return next;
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

export { DEFAULT_BASE_URL };

/** Last connection check, for the settings overview: {kind: ''|'ok'|'error', text}. */
export const aiHealth = writable({ kind: '', text: '' });
