import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { addConnection, aiSettings, resetAiSettings, saveAiSettings, selectModel } from '../src/lib/stores/ai.js';
import { adoptSavedKeys, answeringProviders, chatOver, endRest } from '../src/lib/services/ai/client.js';
import { removeProviderKey, saveProviderKey } from '../src/lib/services/ai/secrets.js';

const says = (content) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });
const respond = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Answers by key; everything sent is kept. */
function server(byKey) {
  const sent = [];
  return {
    sent,
    async fetchFn(url, init) {
      const key = init.headers.Authorization?.replace('Bearer ', '') || init.headers['x-api-key'];
      sent.push({ url, key, body: JSON.parse(init.body) });
      return byKey[key]();
    },
  };
}

let first;
let second;
beforeEach(async () => {
  resetAiSettings();
  first = addConnection('groq');
  second = addConnection('groq');
  await saveProviderKey(first.id, 'key-one');
  await saveProviderKey(second.id, 'key-two');
  selectModel(first.id, 'llama');
});
afterEach(async () => {
  endRest(first.id);
  endRest(second.id);
  await removeProviderKey(first.id);
  await removeProviderKey(second.id);
  resetAiSettings();
});

const ask = [{ role: 'user', content: 'Hallo' }];

describe('several AI connections', () => {
  it('uses the second key of a provider with the same model when the first is used up', async () => {
    const { sent, fetchFn } = server({
      'key-one': () => respond(429, { error: { message: 'monthly quota exceeded', code: 'insufficient_quota' } }),
      'key-two': () => respond(200, says('Da bin ich.')),
    });
    const switches = [];
    const over = chatOver(answeringProviders(), { deps: { fetchFn }, onSwitch: (from, to, e) => switches.push([from.label, to.label, e.code]) });
    expect((await over.chat({ messages: ask })).content).toBe('Da bin ich.');
    expect(sent.map((s) => [s.key, s.body.model])).toEqual([['key-one', 'llama'], ['key-two', 'llama']]);
    expect(switches).toEqual([['Groq', 'Groq 2', 'quota']]);
    // The next question starts with the one that works.
    expect(answeringProviders().map((p) => p.connectionId)).toEqual([second.id, first.id]);
  });

  it('asks another provider only with "Automatisch"', async () => {
    const other = addConnection('openrouter');
    expect(answeringProviders().map((p) => p.connectionId)).toEqual([first.id, second.id]);
    saveAiSettings({ auto: true });
    expect(answeringProviders().map((p) => p.connectionId)).toEqual([first.id, second.id, other.id]);
  });

  it('does not repeat a request that is wrong itself, and names the first choice when all fail', async () => {
    const wrong = server({ 'key-one': () => respond(400, { error: { message: 'bad field' } }) });
    await expect(chatOver(answeringProviders(), { deps: wrong }).chat({ messages: ask })).rejects.toMatchObject({ code: 'bad-request' });
    expect(wrong.sent).toHaveLength(1);

    const down = server({ 'key-one': () => respond(401, {}), 'key-two': () => respond(402, {}) });
    await expect(chatOver(answeringProviders(), { deps: down }).chat({ messages: ask })).rejects.toMatchObject({ code: 'auth', providerLabel: 'Groq' });
  });

  it('hands a started conversation over without the ids and blocks of the first provider', async () => {
    const claude = addConnection('anthropic');
    await saveProviderKey(claude.id, 'key-claude');
    saveAiSettings({ auto: true, connections: [claude, first] });
    const { sent, fetchFn } = server({ 'key-claude': () => respond(529, {}), 'key-one': () => respond(200, says('ok')) });
    await chatOver(answeringProviders(), { deps: { fetchFn } }).chat({
      messages: [
        ...ask,
        { role: 'assistant', content: '', toolCalls: [{ id: 'toolu_1', name: 'search', args: {} }], raw: [{ type: 'thinking' }] },
        { role: 'tool', toolCallId: 'toolu_1', name: 'search', content: '{}' },
      ],
    });
    const [, call, result] = sent.at(-1).body.messages;
    expect(call.tool_calls[0].id).toBe('call_0');
    expect(result.tool_call_id).toBe('call_0');
    await removeProviderKey(claude.id);
  });

  it('takes over the keys saved before there were several connections', async () => {
    await saveProviderKey('gemini', 'key-old');
    saveAiSettings({ connections: undefined, provider: 'nvidia', providers: { gemini: { model: 'gemini-x' } } });
    await adoptSavedKeys();
    expect(get(aiSettings).connections.map((c) => [c.id, c.model])).toContainEqual(['gemini', 'gemini-x']);
    expect(get(aiSettings).connections.some((c) => c.id === 'openai')).toBe(false);
    expect(get(aiSettings).legacy).toBe(undefined);
    await removeProviderKey('gemini');
  });
});
