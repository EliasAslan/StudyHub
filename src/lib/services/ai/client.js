/**
 * The app's one entry point to the configured AI provider: reads the device
 * settings and the encrypted key, picks the adapter, and offers a plain text
 * completion for drafts plus the raw adapter for the assistant's tool loop.
 */

import { get } from 'svelte/store';
import { aiSettings, activeProvider, connectionProvider, saveAiSettings } from '../../stores/ai.js';
import { AiError, createAdapter, describeAiError as describe } from './providers.js';
import { providerKeyInfo, readProviderKey } from './secrets.js';
import { withRetry } from './retry.js';

/** Tool support learned at runtime: "connection|model" -> boolean. */
const toolSupport = new Map();

export function rememberToolSupport(connectionId, model, supported) {
  toolSupport.set(`${connectionId}|${model}`, supported);
}

export function knownToolSupport(connectionId, model) {
  const value = toolSupport.get(`${connectionId}|${model}`);
  return typeof value === 'boolean' ? value : null;
}

/** Take over the providers of an older version that have a saved key. */
export async function adoptSavedKeys() {
  const { legacy } = get(aiSettings);
  if (!legacy) return;
  const saved = await Promise.all(legacy.map(async (c) => (await providerKeyInfo(c.id)).saved));
  const { connections } = get(aiSettings);
  const missing = legacy.filter((c, i) => saved[i] && !connections.some((known) => known.id === c.id));
  saveAiSettings({ connections: [...connections, ...missing], legacy: undefined });
}

async function connect(provider, deps) {
  if (!provider) throw new AiError('no-connection');
  const key = provider.needsKey ? await readProviderKey(provider.connectionId) : '';
  if (provider.needsKey === true && !key) throw new AiError('no-key');
  return { provider, key, model: provider.model, adapter: createAdapter(provider, deps) };
}

/**
 * The active connection, its adapter and key. Throws AiError('no-key') when a
 * required key is missing, so no request leaves without one.
 */
export async function getConnection(settings = get(aiSettings), deps = {}) {
  return connect(activeProvider(settings), deps);
}

function asAiError(error) {
  return error instanceof AiError ? error : new AiError('bad-response', { detail: String(error?.message || error || '').slice(0, 300) });
}

/** Only a rejected key counts here; a missing model or a rate limit does not. */
async function checkKey(adapter, key, model) {
  try {
    await adapter.chat({ key, model, messages: [{ role: 'user', content: 'Hi' }], maxTokens: 1 });
  } catch (error) {
    if (error?.code === 'auth') throw error;
  }
}

/** List the models of one connection (default: the active one). */
export async function checkAiConnection(settings = get(aiSettings), deps = {}, connectionId = '') {
  const chosen = settings.connections.find((c) => c.id === connectionId);
  try {
    const { adapter, key, model, provider } = await connect(chosen ? connectionProvider(chosen, settings) : activeProvider(settings), deps);
    const models = await adapter.listModels({ key });
    if (provider.openModelList) await checkKey(adapter, key, model);
    for (const m of models) {
      if (typeof m.tools === 'boolean') rememberToolSupport(provider.connectionId, m.id, m.tools);
    }
    return { ok: true, models };
  } catch (error) {
    return { ok: false, models: [], error: asAiError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Several connections                                                 */
/* ------------------------------------------------------------------ */

/** Failures another connection may not have. A refusal or a broken request would only repeat. */
const TRY_NEXT = new Set([
  'no-key', 'auth', 'quota', 'rate-limit', 'server', 'timeout', 'model', 'endpoint', 'bad-response',
  'unreachable', 'unreachable-local', 'cors', 'mixed-content', 'tools-unsupported',
]);
/** How long a connection that failed is asked last. */
const REST_SECONDS = { quota: 600, 'rate-limit': 60 };
const resting = new Map(); // "connection|model" -> time it may go first again

const restKey = (p) => `${p.connectionId}|${p.model}`;
/** A new key or a check by hand: give the connection its place back. */
export function endRest(connectionId) {
  for (const id of [...resting.keys()]) if (id.startsWith(`${connectionId}|`)) resting.delete(id);
}
const isResting = (p) => (resting.get(restKey(p)) || 0) > Date.now();

/**
 * Who may answer, in order. With `auto` every connection; otherwise the chosen
 * one and then others of the same provider, which have the same model under
 * another key.
 */
export function answeringProviders(settings = get(aiSettings)) {
  const active = activeProvider(settings);
  if (!active) return [];
  const all = settings.connections.map((c) => connectionProvider(c, settings));
  const twins = all.filter((p) => p.id === active.id && p.baseUrl === active.baseUrl && p.connectionId !== active.connectionId);
  const order = settings.auto ? all : [active, ...twins.map((p) => ({ ...p, model: active.model }))];
  return [...order.filter((p) => !isResting(p)), ...order.filter(isResting)];
}

/** Call ids and own blocks of one provider mean nothing to the next. */
function neutralMessages(messages) {
  const ids = [];
  let count = 0;
  return messages.map((m) => {
    if (m.toolCalls?.length) {
      const toolCalls = m.toolCalls.map((call) => {
        const id = `call_${count++}`;
        ids.push([call.id, id]);
        return { ...call, id };
      });
      const { raw, ...rest } = m;
      return { ...rest, toolCalls };
    }
    if (m.role !== 'tool') return m;
    const at = ids.findIndex(([old]) => old === m.toolCallId);
    return at < 0 ? m : { ...m, toolCallId: ids.splice(at, 1)[0][1] };
  });
}

/**
 * One chat function over several connections: the first that answers keeps the
 * conversation, and the next takes over when it fails. `onSwitch` hears why.
 */
export function chatOver(providers, { signal, onSwitch = () => {}, onWait = () => {}, deps = {} } = {}) {
  let index = 0;
  let switched = false;
  return {
    get provider() {
      return providers[index];
    },
    async chat(request) {
      let firstError = null;
      for (;;) {
        const provider = providers[index];
        let started = false;
        try {
          const { adapter, key, model } = await connect(provider, deps);
          const send = () =>
            adapter.chat({
              ...request,
              key,
              model,
              signal,
              messages: switched ? neutralMessages(request.messages) : request.messages,
              ...(request.onToken ? { onToken: (delta) => ((started = true), request.onToken(delta)) } : {}),
            });
          // Waiting is only worth it when nobody else can answer now.
          const last = index === providers.length - 1;
          return await (last ? withRetry(send, { signal, onWait: () => !started && onWait(provider) }) : send());
        } catch (raw) {
          const error = asAiError(raw);
          if (provider && !error.providerLabel) error.providerLabel = provider.label;
          if (error.code === 'aborted' || signal?.aborted) throw error;
          if (REST_SECONDS[error.code]) {
            resting.set(restKey(provider), Date.now() + Math.min(error.retryAfter ?? REST_SECONDS[error.code], 3600) * 1000);
          }
          if (error.code === 'tools-unsupported') rememberToolSupport(provider.connectionId, provider.model, false);
          // The user's first choice explains best what is wrong.
          firstError = firstError || error;
          if (started || !TRY_NEXT.has(error.code) || index >= providers.length - 1) throw TRY_NEXT.has(error.code) ? firstError : error;
          index += 1;
          switched = true;
          onSwitch(provider, providers[index], error);
        }
      }
    },
  };
}

/**
 * Plain completion for drafts and the read-only chat. Same result shape as
 * the old Ollama client: {text, aborted, error} where error is an AiError.
 */
export async function aiChat({ messages, json = false, signal, onToken, onSwitch } = {}, deps = {}) {
  let text = '';
  const over = chatOver(answeringProviders(), { signal, onSwitch, deps });
  try {
    const reply = await over.chat({
      messages,
      json,
      onToken: (delta) => {
        text += delta;
        onToken?.(delta);
      },
    });
    return { text: text || reply.content || '', aborted: false, provider: over.provider };
  } catch (error) {
    if (error?.code === 'aborted' || signal?.aborted) return { text, aborted: true, provider: over.provider };
    return { text, aborted: false, error: asAiError(error) };
  }
}

/** User-facing text for an AiError, named after the connection it came from. */
export function describeAiError(error, settings = get(aiSettings)) {
  return describe(error, error?.providerLabel || activeProvider(settings)?.label);
}
