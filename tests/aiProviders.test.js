import { describe, expect, it, vi } from 'vitest';
import {
  AiError,
  anthropicAdapter,
  describeAiError,
  errorFromResponse,
  ollamaAdapter,
  openAiAdapter,
} from '../src/lib/services/ai/providers.js';
import { checkAiConnection } from '../src/lib/services/ai/client.js';
import { normalizeAiSettings } from '../src/lib/stores/ai.js';
import { providerById } from '../src/lib/data/aiConfig.js';
import { saveProviderKey, readProviderKey, providerKeyInfo, removeProviderKey } from '../src/lib/services/ai/secrets.js';

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function sseResponse(lines) {
  const chunks = lines.map((l) => new TextEncoder().encode(`${l}\n`));
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: {
      getReader() {
        let i = 0;
        return { read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }) };
      },
    },
  };
}

const freellm = { ...providerById('freellmapi') };

describe('error mapping', () => {
  it('maps auth, quota, rate limits, models and missing tool support', () => {
    expect(errorFromResponse(401).code).toBe('auth');
    expect(errorFromResponse(402).code).toBe('quota');
    expect(errorFromResponse(429, { code: 'quota_exceeded' }, 3600)).toMatchObject({ code: 'quota', retryAfter: 3600 });
    expect(errorFromResponse(429, { message: 'Too many requests' }, 20)).toMatchObject({ code: 'rate-limit', retryAfter: 20 });
    expect(errorFromResponse(404, { message: 'model x not found' }).code).toBe('model');
    expect(errorFromResponse(400, { code: 'model_not_found' }).code).toBe('model');
    expect(errorFromResponse(404, { message: 'Cannot GET /v1/models' })).toMatchObject({
      code: 'endpoint',
      status: 404,
      detail: 'Cannot GET /v1/models',
    });
    expect(errorFromResponse(404, { message: 'No endpoints found that support tool use.' }).code).toBe('tools-unsupported');
    expect(errorFromResponse(400, { message: 'Function calling is not enabled for this model' }).code).toBe('tools-unsupported');
    expect(errorFromResponse(400, { message: "This model's maximum context length is 8192 tokens" }).code).toBe('context');
    expect(errorFromResponse(503).code).toBe('server');
  });

  it('describes errors in German with the provider name and wait time', () => {
    expect(describeAiError(new AiError('rate-limit', { retryAfter: 30 }), 'FreeLLMAPI')).toMatch(/FreeLLMAPI.*30 Sekunden/);
    expect(describeAiError('no-key', 'OpenAI')).toMatch(/API-Schlüssel/);
    expect(describeAiError('unreachable-local', 'FreeLLMAPI')).toMatch(/DASHBOARD_ORIGINS/);
    expect(describeAiError(new AiError('endpoint', { status: 404, detail: 'Cannot GET /v1/models' }), 'FreeLLMAPI'))
      .toMatch(/Endpunkt nicht gefunden.*Cannot GET \/v1\/models/);
    expect(describeAiError(new AiError('bad-response', { detail: 'invalid JSON' }), 'FreeLLMAPI'))
      .toMatch(/invalid JSON/);
  });
});

describe('OpenAI-compatible adapter', () => {
  it('lists chat models with tool support and sends the key as a bearer token', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(200, {
        object: 'list',
        data: [
          { id: 'auto', supported_parameters: ['tools'], execution_status: 'ready' },
          { id: 'tiny', supported_parameters: ['temperature'], execution_status: 'exhausted' },
          { id: 'text-embedding-3-small' },
        ],
      }),
    );
    const models = await openAiAdapter(freellm, { fetchFn }).listModels({ key: 'secret-1' });
    expect(fetchFn.mock.calls[0][0]).toBe('http://localhost:3001/v1/models');
    expect(fetchFn.mock.calls[0][1].headers.Authorization).toBe('Bearer secret-1');
    expect(models).toEqual([
      { id: 'auto', label: 'auto', tools: true, ready: true, free: true },
      { id: 'tiny', label: 'tiny', tools: false, ready: false, free: true },
    ]);
  });

  it('strips the models/ prefix from Gemini ids', async () => {
    const fetchFn = async () => jsonResponse(200, { data: [{ id: 'models/gemini-2.5-flash' }] });
    const models = await openAiAdapter(providerById('gemini'), { fetchFn }).listModels({ key: 'k' });
    expect(models[0]).toMatchObject({ id: 'gemini-2.5-flash', tools: null });
  });

  it('sends tools, parses tool calls and round-trips tool results', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(200, {
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_overview', arguments: '{}' } }],
            },
          },
        ],
      }),
    );
    const adapter = openAiAdapter(freellm, { fetchFn });
    const reply = await adapter.chat({
      key: 'k',
      model: 'auto',
      tools: [{ name: 'get_overview', description: 'd', parameters: { type: 'object', properties: {} } }],
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: '', toolCalls: [{ id: 'c0', name: 'search', args: { query: 'x' } }] },
        { role: 'tool', toolCallId: 'c0', name: 'search', content: '{}' },
      ],
    });
    expect(reply.toolCalls).toEqual([{ id: 'c1', name: 'get_overview', args: {} }]);
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body.tools[0]).toMatchObject({ type: 'function', function: { name: 'get_overview' } });
    expect(body.stream).toBe(false);
    expect(body.messages[1].tool_calls[0]).toEqual({
      id: 'c0',
      type: 'function',
      function: { name: 'search', arguments: '{"query":"x"}' },
    });
    expect(body.messages[2]).toEqual({ role: 'tool', tool_call_id: 'c0', content: '{}' });
  });

  it('marks unreadable tool arguments instead of guessing', async () => {
    const fetchFn = async () =>
      jsonResponse(200, { choices: [{ message: { tool_calls: [{ id: 'c', function: { name: 'search', arguments: '{oops' } }] } }] });
    const reply = await openAiAdapter(freellm, { fetchFn }).chat({ key: 'k', model: 'm', messages: [], tools: [{ name: 'search', parameters: {} }] });
    expect(reply.toolCalls[0].args.__invalid).toBe('{oops');
  });

  it('streams plain text and skips usage-only chunks', async () => {
    const fetchFn = async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hal"}}]}',
        'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}]}',
        'data: {"choices":[],"usage":{"total_tokens":3}}',
        'data: [DONE]',
      ]);
    const tokens = [];
    const reply = await openAiAdapter(freellm, { fetchFn }).chat({ key: 'k', model: 'm', messages: [], onToken: (t) => tokens.push(t) });
    expect(reply.content).toBe('Hallo');
    expect(tokens).toEqual(['Hal', 'lo']);
  });

  it('throws typed errors for rate limits and unreachable local servers', async () => {
    const limited = async () => jsonResponse(429, { error: { message: 'slow down' } }, { 'retry-after': '12' });
    await expect(openAiAdapter(freellm, { fetchFn: limited }).chat({ key: 'k', model: 'm', messages: [] })).rejects.toMatchObject({
      code: 'rate-limit',
      retryAfter: 12,
    });
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(openAiAdapter(freellm, { fetchFn: offline }).listModels({ key: 'k' })).rejects.toMatchObject({
      code: 'unreachable-local',
    });
  });

  describe('tells blocked requests apart (page on https)', () => {
    const remote = { ...freellm, baseUrl: 'https://llm.example.org/v1' };
    const page = (protocol) => vi.stubGlobal('location', { origin: `${protocol}//hub.example`, protocol });

    it('names mixed content for a plain-http server on another machine', async () => {
      page('https:');
      try {
        const fetchFn = vi.fn(async () => {
          throw new TypeError('Failed to fetch');
        });
        const lan = { ...freellm, baseUrl: 'http://192.168.1.50:3001/v1' };
        await expect(openAiAdapter(lan, { fetchFn }).chat({ key: 'k', model: 'auto', messages: [] })).rejects.toMatchObject({
          code: 'mixed-content',
        });
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(describeAiError('mixed-content', 'FreeLLMAPI')).toMatch(/https.*http/);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('names CORS when the server answers a no-cors probe', async () => {
      page('https:');
      try {
        const fetchFn = vi.fn(async (url, init) => {
          if (init?.mode === 'no-cors') return { ok: false, status: 0, type: 'opaque' };
          throw new TypeError('Failed to fetch');
        });
        await expect(openAiAdapter(remote, { fetchFn }).chat({ key: 'k', model: 'auto', messages: [] })).rejects.toMatchObject({
          code: 'cors',
        });
        expect(fetchFn.mock.calls[1][0]).toBe('https://llm.example.org/v1/models');
        expect(describeAiError('cors', 'FreeLLMAPI')).toMatch(/DASHBOARD_ORIGINS=https:\/\/hub\.example/);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('stays "unreachable" when nothing answers', async () => {
      page('https:');
      try {
        const fetchFn = async () => {
          throw new TypeError('Failed to fetch');
        };
        await expect(openAiAdapter(remote, { fetchFn }).listModels({ key: 'k' })).rejects.toMatchObject({ code: 'unreachable' });
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});

describe('Ollama adapter', () => {
  it('sends native tools and reads object arguments', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(200, { message: { content: '', tool_calls: [{ function: { name: 'list_items', arguments: { type: 'exam' } } }] } }),
    );
    const adapter = ollamaAdapter({ ...providerById('ollama'), model: 'qwen3:8b' }, { fetchFn });
    const reply = await adapter.chat({ model: 'qwen3:8b', messages: [{ role: 'user', content: 'x' }], tools: [{ name: 'list_items', parameters: {} }] });
    expect(reply.toolCalls).toEqual([{ id: 'call_0', name: 'list_items', args: { type: 'exam' } }]);
    expect(fetchFn.mock.calls[0][0]).toBe('http://localhost:11434/api/chat');
  });

  it('recognises models without tool support', async () => {
    const fetchFn = async () => jsonResponse(400, { error: 'registry.ollama.ai/library/gemma:2b does not support tools' });
    const adapter = ollamaAdapter(providerById('ollama'), { fetchFn });
    await expect(adapter.chat({ model: 'gemma:2b', messages: [], tools: [{ name: 'x', parameters: {} }] })).rejects.toMatchObject({
      code: 'tools-unsupported',
    });
  });
});

describe('secret vault', () => {
  it('stores a key per provider, shows only a hint and removes it', async () => {
    await saveProviderKey('freellmapi', '  freellmapi-abcdef123456  ');
    expect(await readProviderKey('freellmapi')).toBe('freellmapi-abcdef123456');
    expect(await providerKeyInfo('freellmapi')).toEqual({ saved: true, hint: '…3456' });
    expect(await readProviderKey('openai')).toBe('');
    await removeProviderKey('freellmapi');
    expect(await providerKeyInfo('freellmapi')).toEqual({ saved: false, hint: '' });
  });
});

describe('Anthropic adapter', () => {
  const claude = { ...providerById('anthropic') };
  const tools = [{ name: 'search', description: 'd', parameters: { type: 'object', properties: {} } }];

  it('sends system, tools and headers its own way and returns raw blocks', async () => {
    const blocks = [
      { type: 'thinking', thinking: '', signature: 's' },
      { type: 'text', text: 'Moment' },
      { type: 'tool_use', id: 't1', name: 'search', input: { query: 'x' } },
    ];
    const fetchFn = vi.fn(async () => jsonResponse(200, { content: blocks, stop_reason: 'tool_use' }));
    const adapter = anthropicAdapter(claude, { fetchFn });
    const messages = [
      { role: 'system', content: 'Regeln' },
      { role: 'assistant', content: 'abgeschnittener Verlauf' },
      { role: 'user', content: 'hi' },
    ];
    const reply = await adapter.chat({ key: 'k', model: 'claude-opus-5-6', tools, messages });
    expect(reply).toMatchObject({ content: 'Moment', toolCalls: [{ id: 't1', name: 'search', args: { query: 'x' } }] });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toMatchObject({ 'x-api-key': 'k', 'anthropic-dangerous-direct-browser-access': 'true' });
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ system: 'Regeln', messages: [{ role: 'user', content: 'hi' }], tool_choice: { type: 'auto' } });
    expect(body.tools[0]).toEqual({ name: 'search', description: 'd', input_schema: tools[0].parameters });

    // Second step: Claude's blocks go back unchanged, both results in one turn.
    await adapter.chat({
      key: 'k',
      model: 'm',
      tools: [],
      knownTools: tools,
      messages: [
        ...messages,
        { role: 'assistant', content: 'Moment', toolCalls: reply.toolCalls, raw: reply.raw },
        { role: 'tool', toolCallId: 't1', name: 'search', content: '{}' },
        { role: 'tool', toolCallId: 't2', name: 'search', content: '[]' },
      ],
    });
    const next = JSON.parse(fetchFn.mock.calls[1][1].body);
    expect(next.messages[1]).toEqual({ role: 'assistant', content: blocks });
    expect(next.messages[2].content.map((b) => b.tool_use_id)).toEqual(['t1', 't2']);
    expect(next.tool_choice).toEqual({ type: 'none' });
    expect(next.tools).toHaveLength(1);
  });

  it('streams text, reports refusals and never runs a cut-off tool call', async () => {
    const stream = async () =>
      sseResponse([
        'event: content_block_delta',
        'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hm"}}',
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hallo"}}',
        'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}',
      ]);
    const tokens = [];
    const reply = await anthropicAdapter(claude, { fetchFn: stream }).chat({ key: 'k', model: 'm', messages: [], onToken: (t) => tokens.push(t) });
    expect(reply).toMatchObject({ content: 'Hallo', finishReason: 'end_turn' });
    expect(tokens).toEqual(['Hallo']);

    const refused = async () => jsonResponse(200, { content: [], stop_reason: 'refusal' });
    await expect(anthropicAdapter(claude, { fetchFn: refused }).chat({ key: 'k', model: 'm', messages: [] })).rejects.toMatchObject({ code: 'refusal' });

    const cut = async () => jsonResponse(200, { content: [{ type: 'tool_use', id: 't', name: 'search', input: {} }], stop_reason: 'max_tokens' });
    expect((await anthropicAdapter(claude, { fetchFn: cut }).chat({ key: 'k', model: 'm', messages: [], tools })).toolCalls).toEqual([]);
  });

  it('names an empty account and an unknown model', () => {
    expect(errorFromResponse(400, { message: 'Your credit balance is too low to access the Anthropic API.' }).code).toBe('quota');
    expect(errorFromResponse(404, { code: 'not_found_error', message: 'model: claude-x' }).code).toBe('model');
  });
});

describe('ChatGPT', () => {
  it('turns reasoning off only where tools need it', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { choices: [{ message: { content: 'x' } }] }));
    const effort = async (provider, model, tools) => {
      await openAiAdapter(providerById(provider), { fetchFn }).chat({ key: 'k', model, messages: [], tools });
      return JSON.parse(fetchFn.mock.calls.at(-1)[1].body).reasoning_effort;
    };
    const tools = [{ name: 'search', parameters: {} }];
    expect(await effort('openai', 'gpt-6-luna', tools)).toBe('none');
    expect(await effort('openai', 'gpt-6-luna')).toBeUndefined();
    expect(await effort('openai', 'gpt-6.1-sol', tools)).toBeUndefined();
    expect(await effort('groq', 'openai/gpt-oss-120b', tools)).toBeUndefined();
    const message = 'Function tools with reasoning_effort are not supported for gpt-6.1-sol in /v1/chat/completions';
    expect(errorFromResponse(400, { message }).code).toBe('tools-unsupported');
  });
});

describe('Groq and NVIDIA', () => {
  it('calls Groq directly and NVIDIA through the relay of this site', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { data: [{ id: 'a/chat' }, { id: 'a/llama-guard' }], choices: [{ message: { content: 'x' } }] }));
    await openAiAdapter(providerById('groq'), { fetchFn }).listModels({ key: 'k' });
    expect(fetchFn.mock.calls[0][0]).toBe('https://api.groq.com/openai/v1/models');
    const nvidia = openAiAdapter(providerById('nvidia'), { fetchFn });
    expect((await nvidia.listModels({ key: 'k' })).map((m) => m.id)).toEqual(['a/chat']);
    await nvidia.chat({ key: 'k', model: 'm', messages: [] });
    expect(fetchFn.mock.calls[2][0]).toBe('/api/ai-relay?provider=nvidia&path=%2Fchat%2Fcompletions');
    expect(JSON.parse(fetchFn.mock.calls[2][1].body).max_tokens).toBe(8192);
  });

  it('maps their special errors', () => {
    expect(errorFromResponse(410, { message: 'reached its end of life' }).code).toBe('model');
    expect(errorFromResponse(404, { message: "Function 'x': Not found for account 'y'" }).code).toBe('model');
    expect(errorFromResponse(413, { message: 'Request too large for model' }).code).toBe('context');
    expect(errorFromResponse(400, { code: 'tool_use_failed', message: 'tool call validation failed: not in request.tools' }).code).toBe('bad-request');
  });

  it('finds a wrong NVIDIA key although the model list is public', async () => {
    await saveProviderKey('nvidia', 'nvapi-wrong-key');
    const settings = normalizeAiSettings({ enabled: true, provider: 'nvidia', providers: {} });
    const answer = (status) => async (url) =>
      url.includes('completions') ? jsonResponse(status, { detail: 'x' }) : jsonResponse(200, { data: [{ id: 'm' }] });
    expect(await checkAiConnection(settings, { fetchFn: answer(401) })).toMatchObject({ ok: false, error: { code: 'auth' } });
    expect(await checkAiConnection(settings, { fetchFn: answer(429) })).toMatchObject({ ok: true });
    await removeProviderKey('nvidia');
  });
});
