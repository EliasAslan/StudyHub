/**
 * Provider adapters. Each adapter turns the app's neutral chat request into
 * one provider protocol and back, so the assistant and its tools never know
 * which service answers.
 *
 * Neutral messages: {role: 'system'|'user'|'assistant'|'tool', content,
 *   toolCalls?: [{id, name, args}], toolCallId?, name?}
 * Neutral reply:    {content, toolCalls: [{id, name, args}], finishReason}
 * Failures throw an AiError with a stable `code` (see describeAiError).
 *
 * Framework-free and fetch-injectable (deps.fetchFn) so tests never touch a
 * real server.
 */

import { isLoopbackUrl, normalizeBaseUrl } from '../../data/aiConfig.js';

export const REQUEST_TIMEOUT_MS = 90_000;

export class AiError extends Error {
  constructor(code, { status = 0, detail = '', retryAfter = null } = {}) {
    super(detail || code);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
    this.detail = detail;
    this.retryAfter = retryAfter;
  }
}

function resolveFetch(deps) {
  if (deps && typeof deps.fetchFn === 'function') return deps.fetchFn;
  if (typeof fetch === 'function') return fetch.bind(globalThis);
  return null;
}

/** One signal that fires on the caller's abort or after the timeout. */
function withTimeout(signal, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new AiError('timeout')), ms);
  const onAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    // Only the timer stops here: a streamed body is still read after the
    // request resolves, and the caller's abort must keep reaching it.
    done() {
      clearTimeout(timer);
    },
  };
}

function retryAfterSeconds(response) {
  const raw = response?.headers?.get?.('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  const at = Date.parse(raw);
  return Number.isFinite(at) ? Math.max(0, Math.round((at - Date.now()) / 1000)) : null;
}

async function readErrorBody(response) {
  try {
    const text = await response.text();
    try {
      const data = JSON.parse(text);
      const err = data?.error ?? data;
      if (typeof err === 'string') return { message: err, code: '' };
      return {
        message: String(err?.message || data?.message || data?.detail || text || ''),
        code: String(err?.code || err?.type || err?.status || ''),
      };
    } catch {
      return { message: text, code: '' };
    }
  } catch {
    return { message: '', code: '' };
  }
}

const TOOL_WORDS = /\btools?\b|function[_ ]?call|tool_choice|tool[_ ]use/i;
const CONTEXT_WORDS = /context length|context window|too long|maximum context|max_tokens|token limit|reduce the length/i;
const QUOTA_WORDS = /quota|insufficient|credit|billing|exceeded your|limit reached|monthly/i;

/** Map an HTTP failure to an AiError. Exported for tests. */
export function errorFromResponse(status, body = {}, retryAfter = null) {
  const message = String(body.message || '');
  const code = String(body.code || '');
  const detail = message.slice(0, 300);
  if (status === 401 || status === 403) return new AiError('auth', { status, detail });
  if (status === 402) return new AiError('quota', { status, detail });
  // NVIDIA answers 410 for models it has switched off.
  if (status === 410) return new AiError('model', { status, detail });
  // Groq: one request larger than the whole per-minute token limit.
  if (status === 413) return new AiError('context', { status, detail });
  if (status === 429) {
    const quota = /quota|insufficient/i.test(code) || QUOTA_WORDS.test(message);
    return new AiError(quota ? 'quota' : 'rate-limit', { status, detail, retryAfter });
  }
  // Anthropic reports an empty account as a plain 400.
  if (status === 400 && /credit balance/i.test(message)) return new AiError('quota', { status, detail });
  // Groq: the model wrote a broken tool call. It does support tools.
  if (status === 400 && code === 'tool_use_failed') return new AiError('bad-request', { status, detail });
  const toolsRefused = TOOL_WORDS.test(message) && /support|allow|enabled|invalid|unknown|not/i.test(message);
  if ((status === 400 || status === 404 || status === 422) && toolsRefused) {
    return new AiError('tools-unsupported', { status, detail });
  }
  // Anthropic names only the model, NVIDIA only the account.
  if (status === 404 && (/^model:/i.test(message) || /not found for account/i.test(message))) {
    return new AiError('model', { status, detail });
  }
  if (/model_not_found|model.*(not found|does not exist|unavailable)/i.test(`${code} ${message}`)) {
    return new AiError('model', { status, detail });
  }
  // A generic 404 is often a wrong base URL or unsupported route, not a missing model.
  if (status === 404) return new AiError('endpoint', { status, detail });
  if (status === 400 || status === 422) {
    if (CONTEXT_WORDS.test(message)) return new AiError('context', { status, detail });
    return new AiError('bad-request', { status, detail });
  }
  if (status >= 500) return new AiError('server', { status, detail, retryAfter });
  return new AiError('bad-response', { status, detail });
}

function networkError(error, base, signal) {
  if (error instanceof AiError) return error;
  if (signal?.reason instanceof AiError) return signal.reason;
  if (error?.name === 'AbortError') return new AiError('aborted');
  return new AiError(isLoopbackUrl(base) ? 'unreachable-local' : 'unreachable', {
    detail: String(error?.message || ''),
  });
}

/** The page's origin and scheme, or null outside a browser (tests, workers). */
function pageLocation() {
  return typeof location !== 'undefined' && location?.origin ? location : null;
}

/**
 * An https page may not call a plain-http server unless it runs on this
 * device: the browser blocks it before it leaves (mixed content). Exported
 * for tests.
 */
export function isMixedContent(base, page = pageLocation()) {
  return page?.protocol === 'https:' && /^http:/i.test(base) && !isLoopbackUrl(base);
}

/**
 * The browser hides why a request failed ("Failed to fetch"). Tell the
 * common causes apart: mixed content, a server that answers but refuses this
 * page (CORS: a no-cors request still gets through), or no answer at all.
 */
async function diagnoseNetworkError(error, base, signal, fetchFn) {
  const plain = networkError(error, base, signal);
  if (plain.code !== 'unreachable' && plain.code !== 'unreachable-local') return plain;
  const detail = plain.detail;
  if (isMixedContent(base)) return new AiError('mixed-content', { detail });
  if (!pageLocation() || !fetchFn) return plain;
  const probe = new AbortController();
  const timer = setTimeout(() => probe.abort(), 5000);
  try {
    await fetchFn(`${base}/models`, { method: 'GET', mode: 'no-cors', cache: 'no-store', signal: probe.signal });
    return new AiError(isLoopbackUrl(base) ? 'unreachable-local' : 'cors', { detail });
  } catch {
    return plain;
  } finally {
    clearTimeout(timer);
  }
}

function parseArgs(raw) {
  if (raw && typeof raw === 'object') return raw;
  const text = String(raw ?? '').trim();
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : { value };
  } catch {
    return { __invalid: text.slice(0, 500) };
  }
}

/* ------------------------------------------------------------------ */
/* OpenAI-compatible (FreeLLMAPI, OpenAI, OpenRouter, Gemini, Groq, …)  */
/* ------------------------------------------------------------------ */

// Ids that are plainly not chat models (embeddings, images, audio, safety).
const NON_CHAT = /embed|whisper|tts|dall-e|imagen|moderation|transcribe|aqa|veo|image-generation|-audio|orpheus|guard|rerank|retriever|reward/i;

// OpenAI models that take tools in /chat/completions only without reasoning.
// Newer ones refuse tools there altogether and fall back to answers only.
const TOOLS_NEED_NO_REASONING = /^gpt-(5\.[456]|6-(sol|luna))/;

function openaiHeaders(provider, key) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (provider.id === 'openrouter') headers['X-Title'] = 'Study Hub';
  return headers;
}

function cleanModelId(provider, id) {
  return provider.id === 'gemini' ? String(id).replace(/^models\//, '') : String(id);
}

function toOpenAiMessages(messages) {
  return messages.map((m) => {
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.args || {}) },
        })),
      };
    }
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    return { role: m.role, content: m.content };
  });
}

function toOpenAiTools(tools) {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

async function readSse(response, onToken) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let finishReason = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') return { content, toolCalls: [], finishReason };
      let data;
      try {
        data = JSON.parse(payload);
      } catch {
        continue;
      }
      if (data?.error) throw errorFromResponse(500, { message: data.error.message, code: data.error.code });
      // Usage-only chunks carry an empty choices list.
      const choice = data?.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta?.content;
      if (typeof delta === 'string' && delta) {
        content += delta;
        onToken?.(delta);
      }
      if (choice.finish_reason) finishReason = choice.finish_reason;
    }
  }
  return { content, toolCalls: [], finishReason };
}

export function openAiAdapter(provider, deps = {}) {
  const base = normalizeBaseUrl(provider.baseUrl, provider.baseUrl);
  // Relayed requests go to this site, so its address is what can be unreachable.
  const urlFor = (path) =>
    provider.relay ? `/api/ai-relay?provider=${provider.id}&path=${encodeURIComponent(path)}` : `${base}${path}`;

  async function call(path, { method = 'GET', key, body, signal, timeoutMs = REQUEST_TIMEOUT_MS }) {
    const fetchFn = resolveFetch(deps);
    if (!fetchFn) throw new AiError('unreachable');
    const timed = withTimeout(signal, timeoutMs);
    try {
      const response = await fetchFn(urlFor(path), {
        method,
        headers: openaiHeaders(provider, key),
        body: body ? JSON.stringify(body) : undefined,
        signal: timed.signal,
      });
      if (!response?.ok) {
        throw errorFromResponse(response?.status || 0, await readErrorBody(response), retryAfterSeconds(response));
      }
      return response;
    } catch (error) {
      if (provider.relay) throw networkError(error, base, timed.signal);
      throw await diagnoseNetworkError(error, base, timed.signal, fetchFn);
    } finally {
      timed.done();
    }
  }

  return {
    provider,
    async listModels({ key, signal } = {}) {
      const response = await call('/models', { key, signal, timeoutMs: 15_000 });
      let data;
      try {
        data = await response.json();
      } catch {
        throw new AiError('bad-response');
      }
      const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
      return list
        .map((m) => {
          const id = cleanModelId(provider, m?.id || m?.name || '');
          const params = Array.isArray(m?.supported_parameters) ? m.supported_parameters : null;
          const status = m?.execution_status || (m?.available === false ? 'unavailable' : 'ready');
          return {
            id,
            label: String(m?.name && m.name !== id ? m.name : id),
            tools: params ? params.includes('tools') : null,
            ready: status === 'ready',
            free: /:free$/.test(id) || provider.id === 'freellmapi',
          };
        })
        .filter((m) => m.id && !NON_CHAT.test(m.id));
    },

    async chat({ key, model, messages, tools, json = false, signal, onToken, maxTokens = provider.maxTokens }) {
      const stream = !!onToken && !tools?.length;
      const body = {
        model,
        messages: toOpenAiMessages(messages),
        stream,
        ...(maxTokens ? { max_tokens: maxTokens } : {}),
        ...(tools?.length ? { tools: toOpenAiTools(tools), tool_choice: 'auto' } : {}),
        ...(tools?.length && provider.id === 'openai' && TOOLS_NEED_NO_REASONING.test(model) ? { reasoning_effort: 'none' } : {}),
        ...(json && provider.id === 'openai' ? { response_format: { type: 'json_object' } } : {}),
      };
      const response = await call('/chat/completions', { method: 'POST', key, body, signal });
      if (stream && response.body?.getReader) {
        try {
          return await readSse(response, onToken);
        } catch (error) {
          throw networkError(error, base, signal);
        }
      }
      let data;
      try {
        data = await response.json();
      } catch {
        throw new AiError('bad-response');
      }
      if (data?.error) throw errorFromResponse(Number(data.error.code) || 400, data.error);
      const choice = data?.choices?.[0];
      if (!choice) throw new AiError('bad-response');
      const message = choice.message || {};
      const toolCalls = (message.tool_calls || [])
        .filter((c) => c?.function?.name)
        .map((c, i) => ({ id: c.id || `call_${i}`, name: c.function.name, args: parseArgs(c.function.arguments) }));
      const content = typeof message.content === 'string' ? message.content : '';
      if (content && onToken) onToken(content);
      return { content, toolCalls, finishReason: choice.finish_reason || '' };
    },
  };
}

/* ------------------------------------------------------------------ */
/* Anthropic (native /v1/messages)                                     */
/* ------------------------------------------------------------------ */

const ANTHROPIC_VERSION = '2023-06-01';
// Room for thinking plus the answer; every current Claude model allows it.
const ANTHROPIC_MAX_TOKENS = 16_000;

/** System text apart, tool results of one step together in one user turn. */
function toAnthropicMessages(messages) {
  const system = [];
  const turns = [];
  for (const m of messages) {
    if (m.role === 'system') {
      system.push(m.content);
      continue;
    }
    if (m.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: m.toolCallId, content: m.content };
      const last = turns.at(-1);
      if (last?.role === 'user' && Array.isArray(last.content)) last.content.push(block);
      else turns.push({ role: 'user', content: [block] });
      continue;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      // Claude wants its own blocks back unchanged (they include its thinking).
      const content = Array.isArray(m.raw)
        ? m.raw
        : [
            ...(m.content ? [{ type: 'text', text: m.content }] : []),
            ...m.toolCalls.map((call) => ({ type: 'tool_use', id: call.id, name: call.name, input: call.args || {} })),
          ];
      turns.push({ role: 'assistant', content });
      continue;
    }
    // Rejected: empty turns (an aborted answer) and a shortened history that starts with an answer.
    if (m.content && (turns.length || m.role === 'user')) turns.push({ role: m.role, content: m.content });
  }
  return { system: system.join('\n\n'), messages: turns };
}

function anthropicFinish(stopReason) {
  if (stopReason === 'refusal') throw new AiError('refusal');
  return stopReason || '';
}

async function readAnthropicSse(response, onToken) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let stopReason = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let data;
      try {
        data = JSON.parse(line.slice(5));
      } catch {
        continue;
      }
      if (data.type === 'error') {
        const type = data.error?.type || '';
        throw errorFromResponse(type === 'rate_limit_error' ? 429 : 500, { message: data.error?.message, code: type });
      }
      if (data.type === 'content_block_delta' && data.delta?.type === 'text_delta') {
        content += data.delta.text;
        onToken(data.delta.text);
      }
      if (data.type === 'message_delta' && data.delta?.stop_reason) stopReason = data.delta.stop_reason;
    }
  }
  return { content, toolCalls: [], finishReason: anthropicFinish(stopReason) };
}

export function anthropicAdapter(provider, deps = {}) {
  const base = normalizeBaseUrl(provider.baseUrl, provider.baseUrl);

  async function call(path, { method = 'GET', key, body, signal, timeoutMs = REQUEST_TIMEOUT_MS }) {
    const fetchFn = resolveFetch(deps);
    if (!fetchFn) throw new AiError('unreachable');
    const timed = withTimeout(signal, timeoutMs);
    try {
      const response = await fetchFn(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key || '',
          'anthropic-version': ANTHROPIC_VERSION,
          // Anthropic answers browsers only with this opt-in.
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: timed.signal,
      });
      if (!response?.ok) {
        throw errorFromResponse(response?.status || 0, await readErrorBody(response), retryAfterSeconds(response));
      }
      return response;
    } catch (error) {
      throw await diagnoseNetworkError(error, base, timed.signal, fetchFn);
    } finally {
      timed.done();
    }
  }

  return {
    provider,
    async listModels({ key, signal } = {}) {
      const response = await call('/models?limit=100', { key, signal, timeoutMs: 15_000 });
      const data = await response.json().catch(() => null);
      if (!Array.isArray(data?.data)) throw new AiError('bad-response');
      return data.data
        .filter((m) => m?.id)
        .map((m) => ({ id: m.id, label: m.display_name || m.id, tools: true, ready: true, free: false }));
    },

    async chat({ key, model, messages, tools, knownTools = [], signal, onToken, maxTokens = ANTHROPIC_MAX_TOKENS }) {
      const stream = !!onToken && !tools?.length;
      const turns = toAnthropicMessages(messages);
      // A conversation with tool calls needs their definitions even when no more calls are wanted.
      const defined = tools?.length ? tools : knownTools;
      const body = {
        model,
        max_tokens: maxTokens,
        ...(turns.system ? { system: turns.system } : {}),
        messages: turns.messages,
        stream,
        ...(defined.length
          ? {
              tools: defined.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
              tool_choice: { type: tools?.length ? 'auto' : 'none' },
            }
          : {}),
      };
      const response = await call('/messages', { method: 'POST', key, body, signal });
      if (stream && response.body?.getReader) {
        try {
          return await readAnthropicSse(response, onToken);
        } catch (error) {
          throw networkError(error, base, signal);
        }
      }
      const data = await response.json().catch(() => null);
      if (!Array.isArray(data?.content)) throw new AiError('bad-response');
      const finishReason = anthropicFinish(data.stop_reason);
      const content = data.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
      // A call cut off by the token limit may be incomplete: never run it.
      const toolCalls =
        finishReason === 'tool_use'
          ? data.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: parseArgs(b.input) }))
          : [];
      if (content && onToken) onToken(content);
      return { content, toolCalls, finishReason, raw: data.content };
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ollama (native /api)                                                */
/* ------------------------------------------------------------------ */

function toOllamaMessages(messages) {
  return messages.map((m) => {
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || '',
        tool_calls: m.toolCalls.map((call) => ({ function: { name: call.name, arguments: call.args || {} } })),
      };
    }
    if (m.role === 'tool') return { role: 'tool', content: m.content, tool_name: m.name };
    return { role: m.role, content: m.content };
  });
}

export function ollamaAdapter(provider, deps = {}) {
  const base = normalizeBaseUrl(provider.baseUrl);

  async function post(path, body, signal, timeoutMs = REQUEST_TIMEOUT_MS) {
    const fetchFn = resolveFetch(deps);
    if (!fetchFn) throw new AiError('unreachable-local');
    const timed = withTimeout(signal, timeoutMs);
    try {
      const response = await fetchFn(`${base}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: timed.signal,
      });
      if (!response?.ok) {
        const err = await readErrorBody(response);
        if (/does not support tools/i.test(err.message)) {
          throw new AiError('tools-unsupported', { status: response.status, detail: err.message });
        }
        throw errorFromResponse(response?.status || 0, err);
      }
      return response;
    } catch (error) {
      throw await diagnoseNetworkError(error, base, timed.signal, fetchFn);
    } finally {
      timed.done();
    }
  }

  return {
    provider,
    async listModels({ signal } = {}) {
      const response = await post('/api/tags', null, signal, 15_000);
      const data = await response.json().catch(() => null);
      if (!data) throw new AiError('bad-response');
      return (Array.isArray(data.models) ? data.models : [])
        .map((m) => String(m?.name || m?.model || ''))
        .filter(Boolean)
        .map((id) => ({ id, label: id, tools: null, ready: true, free: true }));
    },

    /** Ollama reports tool support per model in /api/show (newer versions). */
    async modelTools(model, { signal } = {}) {
      try {
        const response = await post('/api/show', { model }, signal, 10_000);
        const data = await response.json();
        return Array.isArray(data?.capabilities) ? data.capabilities.includes('tools') : null;
      } catch {
        return null;
      }
    },

    async chat({ model, messages, tools, json = false, signal, onToken }) {
      const stream = !!onToken && !tools?.length;
      const body = {
        model,
        messages: toOllamaMessages(messages),
        stream,
        ...(tools?.length
          ? {
              tools: tools.map((t) => ({
                type: 'function',
                function: { name: t.name, description: t.description, parameters: t.parameters },
              })),
            }
          : {}),
        ...(json ? { format: 'json' } : {}),
        options: { num_ctx: provider.numCtx || 8192 },
      };
      const response = await post('/api/chat', body, signal);
      if (stream && response.body?.getReader) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let content = '';
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of [...lines]) {
              if (!line.trim()) continue;
              let data;
              try {
                data = JSON.parse(line);
              } catch {
                continue;
              }
              if (data?.error) throw new AiError('bad-response', { detail: String(data.error) });
              const delta = data?.message?.content;
              if (typeof delta === 'string' && delta) {
                content += delta;
                onToken(delta);
              }
            }
          }
        } catch (error) {
          throw networkError(error, base, signal);
        }
        return { content, toolCalls: [], finishReason: 'stop' };
      }
      const data = await response.json().catch(() => null);
      if (!data?.message) throw new AiError('bad-response');
      const toolCalls = (data.message.tool_calls || [])
        .filter((c) => c?.function?.name)
        .map((c, i) => ({ id: `call_${i}`, name: c.function.name, args: parseArgs(c.function.arguments) }));
      const content = String(data.message.content || '');
      if (content && onToken) onToken(content);
      return { content, toolCalls, finishReason: data.done_reason || 'stop' };
    },
  };
}

export function createAdapter(provider, deps = {}) {
  if (provider.protocol === 'ollama') return ollamaAdapter(provider, deps);
  if (provider.protocol === 'anthropic') return anthropicAdapter(provider, deps);
  return openAiAdapter(provider, deps);
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

function waitText(seconds) {
  if (!seconds) return '';
  if (seconds < 90) return ` Versuch es in ${seconds} Sekunden wieder.`;
  if (seconds < 5400) return ` Versuch es in etwa ${Math.round(seconds / 60)} Minuten wieder.`;
  if (seconds < 172800) return ` Versuch es in etwa ${Math.round(seconds / 3600)} Stunden wieder.`;
  return ` Wieder verfügbar in etwa ${Math.round(seconds / 86400)} Tagen.`;
}

/** German, user-facing text for an AiError (or a bare code). */
export function describeAiError(error, providerLabel = 'Der Anbieter') {
  const code = typeof error === 'string' ? error : error?.code;
  const retry = typeof error === 'object' ? error?.retryAfter : null;
  const origin = typeof location !== 'undefined' ? location.origin : 'http://localhost:5173';
  switch (code) {
    case 'no-connection':
      return 'Es ist noch kein KI-Zugang eingerichtet. Füge einen unter Einstellungen → KI hinzu.';
    case 'no-key':
      return `Für ${providerLabel} fehlt ein API-Schlüssel. Trage ihn unter Einstellungen → KI ein.`;
    case 'auth':
      return `${providerLabel} lehnt den API-Schlüssel ab. Prüfe ihn in den Einstellungen.`;
    case 'rate-limit':
      return `${providerLabel} bremst gerade (zu viele Anfragen).${waitText(retry) || ' Warte kurz und versuch es nochmal.'}`;
    case 'quota':
      return `Das Kontingent bei ${providerLabel} ist aufgebraucht.${waitText(retry) || ' Wähle ein anderes Modell oder warte, bis es sich erneuert.'}`;
    case 'model':
      return 'Dieses Modell ist nicht verfügbar. Wähle im Assistenten ein anderes.';
    case 'endpoint':
      return `${providerLabel} hat den API-Endpunkt nicht gefunden (HTTP 404). Prüfe die Anbieter-Adresse und den API-Pfad.${typeof error === 'object' && error?.detail ? ` Antwort: ${error.detail.slice(0, 180)}` : ''}`;
    case 'tools-unsupported':
      return 'Dieses Modell kann keine Aktionen ausführen. Es beantwortet nur Fragen.';
    case 'refusal':
      return `${providerLabel} hat diese Anfrage aus Sicherheitsgründen abgelehnt. Formuliere sie anders oder wähle ein anderes Modell.`;
    case 'context':
      return 'Die Anfrage ist zu lang für dieses Modell. Starte einen neuen Chat oder wähle weniger Kontext.';
    case 'server':
      return `${providerLabel} hat einen Fehler gemeldet oder ist überlastet. Versuch es gleich nochmal.`;
    case 'timeout':
      return `${providerLabel} hat zu lange nicht geantwortet.`;
    case 'aborted':
      return 'Abgebrochen.';
    case 'unreachable-local':
      return `${providerLabel} ist nicht erreichbar. Läuft der Dienst? Falls ja, blockiert der Browser die Verbindung (CORS): erlaube die Adresse ${origin} beim Dienst (Ollama: OLLAMA_ORIGINS, FreeLLMAPI: DASHBOARD_ORIGINS).`;
    case 'mixed-content':
      return `Der Browser blockiert ${providerLabel}: Study Hub läuft über https, die Anbieter-Adresse über http. Das geht nur mit einem Server auf diesem Gerät (localhost). Gib dem Server eine https-Adresse (z. B. über einen Reverse-Proxy oder Tunnel) und trag sie unter Einstellungen → KI ein.`;
    case 'cors':
      return `${providerLabel} antwortet, erlaubt aber Study Hub keinen Zugriff (CORS). Trag beim Dienst die Adresse ${origin} ein (FreeLLMAPI: DASHBOARD_ORIGINS=${origin} in der .env, danach neu starten).`;
    case 'unreachable':
      return `${providerLabel} ist nicht erreichbar. Prüfe die Internetverbindung und die Adresse.${typeof location !== 'undefined' ? ` Läuft der Dienst, kann auch CORS schuld sein: Erlaube beim Dienst die Adresse ${origin} (FreeLLMAPI: DASHBOARD_ORIGINS).` : ''}`;
    case 'bad-request':
      return `${providerLabel} hat die Anfrage abgelehnt.${typeof error === 'object' && error?.detail ? ` (${error.detail})` : ''}`;
    case 'bad-response':
      return `${providerLabel} hat eine unerwartete Antwort geliefert${typeof error === 'object' && error?.status ? ` (HTTP ${error.status})` : ''}.${typeof error === 'object' && error?.detail ? ` Antwort: ${error.detail.slice(0, 220)}` : ' Prüfe die API-Adresse und das Antwortformat.'}`;
    default:
      return `${providerLabel} hat unerwartet geantwortet.${typeof error === 'object' && error?.detail ? ` Details: ${error.detail.slice(0, 220)}` : ' Prüfe Adresse und Modell.'}`;
  }
}
