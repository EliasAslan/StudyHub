/**
 * The model list and state of every AI connection, for the picker in the chat
 * and the settings. Kept in memory; a list is asked for again after a while.
 */

import { get, writable } from 'svelte/store';
import { aiHealth, aiSettings } from '../../stores/ai.js';
import { checkAiConnection, endRest } from './client.js';

const FRESH_MS = 5 * 60_000;

/** {[connectionId]: {status: 'checking'|'ok'|'error', models, error, at}} */
export const modelLists = writable({});

const running = new Map(); // connection id -> token of the newest check

function report() {
  const { connections, active, auto } = get(aiSettings);
  const lists = get(modelLists);
  const used = auto ? connections : connections.filter((c) => c.id === active);
  const states = used.map((c) => lists[c.id]?.status);
  const kind = states.includes('ok') ? 'ok' : states.length && states.every((s) => s === 'error') ? 'error' : '';
  aiHealth.set({ kind });
}

/** Ask one connection for its models. Without `force` a fresh answer is reused. */
export async function loadModels(id, { force = false } = {}) {
  const known = get(modelLists)[id];
  if (!force && known && (known.status === 'checking' || (known.status === 'ok' && Date.now() - known.at < FRESH_MS))) return known;
  if (force) endRest(id);
  const token = {};
  running.set(id, token);
  modelLists.update((all) => ({ ...all, [id]: { status: 'checking', models: known?.models || [], error: null, at: 0 } }));
  const result = await checkAiConnection(undefined, undefined, id);
  // A newer check started meanwhile, for example with another key.
  if (running.get(id) !== token) return get(modelLists)[id];
  const next = { status: result.ok ? 'ok' : 'error', models: result.models, error: result.error || null, at: Date.now() };
  modelLists.update((all) => ({ ...all, [id]: next }));
  report();
  return next;
}

export function loadAllModels() {
  return Promise.all(get(aiSettings).connections.map((c) => loadModels(c.id)));
}

export function forgetModels(id) {
  running.delete(id);
  modelLists.update(({ [id]: _gone, ...rest }) => rest);
  report();
}

/** "meta/llama-4:free" is known as "llama-4:free" where space is short. */
export function shortModelName(id, models = []) {
  const label = models.find((m) => m.id === id)?.label;
  return label && label !== id ? label : String(id || '').split('/').pop();
}
