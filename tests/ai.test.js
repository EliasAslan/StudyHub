import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import {
  DEFAULT_AI_SETTINGS,
  activeProvider,
  addConnection,
  aiSettings,
  connectionLabel,
  moveConnectionUp,
  normalizeAiSettings,
  removeConnection,
  resetAiSettings,
  saveAiSettings,
  selectModel,
  updateConnection,
} from '../src/lib/stores/ai.js';

describe('AI settings normalization', () => {
  it('falls back to safe defaults: off and nothing set up', () => {
    expect(normalizeAiSettings(null)).toEqual(DEFAULT_AI_SETTINGS);
    expect(normalizeAiSettings('nope')).toEqual(DEFAULT_AI_SETTINGS);
    expect(normalizeAiSettings({})).toEqual(DEFAULT_AI_SETTINGS);
    expect(activeProvider(DEFAULT_AI_SETTINGS)).toBe(null);
  });

  it('moves the old single Ollama setting into a connection', () => {
    const next = normalizeAiSettings({ enabled: true, baseUrl: 'localhost:11434/', model: '  qwen3:8b ', numCtx: '4096' });
    expect(next).toMatchObject({ enabled: true, active: 'ollama', model: 'qwen3:8b', numCtx: 4096 });
    expect(next.connections).toEqual([{ id: 'ollama', type: 'ollama', name: '', baseUrl: 'http://localhost:11434', model: 'qwen3:8b' }]);
  });

  it('keeps the provider of 2.19 with its key id, and the others until the vault was asked', () => {
    const next = normalizeAiSettings({
      enabled: true,
      provider: 'nvidia',
      providers: { nvidia: { model: 'meta/llama' }, groq: { model: 'g' }, ollama: { baseUrl: 'http://localhost:11434', model: 'mistral' } },
    });
    expect(next.connections.map((c) => [c.id, c.model])).toEqual([['nvidia', 'meta/llama'], ['ollama', 'mistral']]);
    expect(next.active).toBe('nvidia');
    expect(next.legacy.find((c) => c.id === 'groq').model).toBe('g');
    // Saving and loading again changes nothing.
    expect(normalizeAiSettings(JSON.parse(JSON.stringify(next)))).toEqual(next);
  });

  it('clamps the context window', () => {
    expect(normalizeAiSettings({ numCtx: 999999 }).numCtx).toBe(32768);
    expect(normalizeAiSettings({ numCtx: 1 }).numCtx).toBe(1024);
    expect(normalizeAiSettings({ numCtx: 'x' }).numCtx).toBe(DEFAULT_AI_SETTINGS.numCtx);
  });

  it('only enables on a real true', () => {
    expect(normalizeAiSettings({ enabled: 'true' }).enabled).toBe(false);
    expect(normalizeAiSettings({ enabled: true }).enabled).toBe(true);
  });

  it('keeps fixed addresses, drops unknown types and moves the retired ChatGPT model', () => {
    const next = normalizeAiSettings({
      connections: [
        { id: 'a', type: 'openai', baseUrl: 'https://evil.example', model: 'gpt-4o-mini' },
        { id: 'b', type: 'nope', model: 'x' },
        { id: 'c', type: 'openai', model: 'gpt-6-sol' },
      ],
      active: 'b',
    });
    expect(next.connections.map((c) => [c.id, c.baseUrl, c.model])).toEqual([
      ['a', 'https://api.openai.com/v1', 'gpt-6-luna'],
      ['c', 'https://api.openai.com/v1', 'gpt-6-sol'],
    ]);
    expect(next.active).toBe('a');
  });
});

describe('several connections', () => {
  it('takes the same provider twice, each with its own id, name and model', () => {
    resetAiSettings();
    const one = addConnection('nvidia');
    const two = addConnection('nvidia');
    expect(one.id).toBe('nvidia');
    expect(two.id).not.toBe('nvidia');
    expect(connectionLabel(two)).toBe('NVIDIA 2');
    updateConnection(two.id, { name: 'Schule' });
    selectModel(two.id, 'meta/llama');
    expect(activeProvider()).toMatchObject({ id: 'nvidia', connectionId: two.id, label: 'Schule', model: 'meta/llama', relay: true });
    expect(get(aiSettings).recent).toEqual([{ id: two.id, model: 'meta/llama' }]);

    saveAiSettings({ auto: true });
    expect(activeProvider().connectionId).toBe('nvidia');
    moveConnectionUp(two.id);
    expect(activeProvider().connectionId).toBe(two.id);

    // Turning the AI off keeps everything, and nothing secret is in there.
    const off = saveAiSettings({ enabled: false });
    expect(off.connections).toHaveLength(2);
    expect(JSON.stringify(off)).not.toMatch(/key/i);

    removeConnection(two.id);
    expect(get(aiSettings)).toMatchObject({ auto: false, active: 'nvidia', recent: [] });
    resetAiSettings();
  });
});
