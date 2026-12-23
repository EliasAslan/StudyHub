/**
 * The app's one entry point to the configured AI provider: reads the device
 * settings and the encrypted key, picks the adapter, and offers a plain text
 * completion for drafts plus the raw adapter for the assistant's tool loop.
 */

import { get } from 'svelte/store';
import { aiSettings, activeProvider } from '../../stores/ai.js';
import { AiError, createAdapter, describeAiError as describe } from './providers.js';
import { readProviderKey } from './secrets.js';

/** Tool support learned at runtime: "provider|model" -> boolean. */
const toolSupport = new Map();

export function rememberToolSupport(providerId, model, supported) {
  toolSupport.set(`${providerId}|${model}`, supported);
}

export function knownToolSupport(providerId, model) {
  const value = toolSupport.get(`${providerId}|${model}`);
  return typeof value === 'boolean' ? value : null;
}

/**
 * The active provider, its adapter and key. Throws AiError('no-key') when a
 * required key is missing, so no request leaves without one.
 */
export async function getConnection(settings = get(aiSettings), deps = {}) {
  const provider = activeProvider(settings);
  const key = provider.needsKey ? await readProviderKey(provider.id) : '';
  if (provider.needsKey === true && !key) throw new AiError('no-key');
  return { provider, key, model: provider.model, adapter: createAdapter(provider, deps) };
}

/** Only a rejected key counts here; a missing model or a rate limit does not. */
async function checkKey(adapter, key, model) {
  try {
    await adapter.chat({ key, model, messages: [{ role: 'user', content: 'Hi' }], maxTokens: 1 });
  } catch (error) {
    if (error?.code === 'auth') throw error;
  }
}

/** List models for the given (or active) settings. */
export async function checkAiConnection(settings = get(aiSettings), deps = {}) {
  try {
    const { adapter, key, model, provider } = await getConnection(settings, deps);
    const models = await adapter.listModels({ key });
    if (provider.openModelList) await checkKey(adapter, key, model);
    for (const m of models) {
      if (typeof m.tools === 'boolean') rememberToolSupport(adapter.provider.id, m.id, m.tools);
    }
    return { ok: true, models };
  } catch (error) {
    return {
      ok: false,
      models: [],
      error: error instanceof AiError
        ? error
        : new AiError('bad-response', { detail: String(error?.message || error || '').slice(0, 300) }),
    };
  }
}

/**
 * Plain completion for drafts and the read-only chat. Same result shape as
 * the old Ollama client: {text, aborted, error} where error is an AiError.
 */
export async function aiChat({ messages, json = false, signal, onToken } = {}, deps = {}) {
  let text = '';
  try {
    const { adapter, key, model } = await getConnection(undefined, deps);
    const reply = await adapter.chat({
      key,
      model,
      messages,
      json,
      signal,
      onToken: (delta) => {
        text += delta;
        onToken?.(delta);
      },
    });
    return { text: text || reply.content || '', aborted: false };
  } catch (error) {
    if (error?.code === 'aborted' || signal?.aborted) return { text, aborted: true };
    return {
      text,
      aborted: false,
      error: error instanceof AiError
        ? error
        : new AiError('bad-response', { detail: String(error?.message || error || '').slice(0, 300) }),
    };
  }
}

/** User-facing text for an AiError, named after the active provider. */
export function describeAiError(error, settings = get(aiSettings)) {
  return describe(error, activeProvider(settings).label);
}
