import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import {
  DEFAULT_AI_SETTINGS,
  aiSettings,
  activeProvider,
  normalizeAiSettings,
  saveAiSettings,
} from '../src/lib/stores/ai.js';
import { AI_PROVIDERS, DEFAULT_PROVIDER } from '../src/lib/data/aiConfig.js';

describe('AI settings normalization', () => {
  it('falls back to safe defaults: off, FreeLLMAPI, every provider prepared', () => {
    expect(normalizeAiSettings(null)).toEqual(DEFAULT_AI_SETTINGS);
    expect(normalizeAiSettings('nope')).toEqual(DEFAULT_AI_SETTINGS);
    expect(normalizeAiSettings({})).toEqual(DEFAULT_AI_SETTINGS);
    expect(DEFAULT_AI_SETTINGS.enabled).toBe(false);
    expect(DEFAULT_AI_SETTINGS.provider).toBe(DEFAULT_PROVIDER);
    expect(Object.keys(DEFAULT_AI_SETTINGS.providers)).toEqual(AI_PROVIDERS.map((p) => p.id));
  });

  it('moves the old single Ollama setting into the Ollama provider', () => {
    const next = normalizeAiSettings({ enabled: true, baseUrl: 'localhost:11434/', model: '  qwen3:8b ', numCtx: '4096' });
    expect(next).toMatchObject({
      enabled: true,
      provider: 'ollama',
      baseUrl: 'http://localhost:11434',
      model: 'qwen3:8b',
      numCtx: 4096,
    });
    expect(next.providers.ollama).toEqual({ baseUrl: 'http://localhost:11434', model: 'qwen3:8b' });
  });

  it('clamps the context window and rejects a blank model', () => {
    expect(normalizeAiSettings({ numCtx: 999999 }).numCtx).toBe(32768);
    expect(normalizeAiSettings({ numCtx: 1 }).numCtx).toBe(1024);
    expect(normalizeAiSettings({ numCtx: 'x' }).numCtx).toBe(DEFAULT_AI_SETTINGS.numCtx);
    expect(normalizeAiSettings({ model: '   ' }).model).toBe(DEFAULT_AI_SETTINGS.model);
  });

  it('only enables on a real true', () => {
    expect(normalizeAiSettings({ enabled: 'true' }).enabled).toBe(false);
    expect(normalizeAiSettings({ enabled: true }).enabled).toBe(true);
  });

  it('keeps fixed provider addresses and ignores unknown providers', () => {
    const next = normalizeAiSettings({
      provider: 'nope',
      providers: { openai: { baseUrl: 'https://evil.example', model: 'gpt-x' } },
    });
    expect(next.provider).toBe(DEFAULT_PROVIDER);
    expect(next.providers.openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(next.providers.openai.model).toBe('gpt-x');
  });

  it('moves the retired ChatGPT model to the new default, keeps any other', () => {
    const model = (m) => normalizeAiSettings({ providers: { openai: { model: m } } }).providers.openai.model;
    expect(model('gpt-4o-mini')).toBe('gpt-6-luna');
    expect(model('gpt-6-sol')).toBe('gpt-6-sol');
  });

  it('switching off keeps every provider configuration', () => {
    saveAiSettings({ enabled: true, provider: 'openrouter', model: 'meta/llama:free' });
    saveAiSettings({ provider: 'freellmapi', baseUrl: 'http://127.0.0.1:3001/v1', model: 'auto:smart' });
    const off = saveAiSettings({ enabled: false });
    expect(off.enabled).toBe(false);
    expect(off.providers.openrouter.model).toBe('meta/llama:free');
    expect(off.providers.freellmapi).toEqual({ baseUrl: 'http://127.0.0.1:3001/v1', model: 'auto:smart' });
    expect(activeProvider(get(aiSettings))).toMatchObject({ id: 'freellmapi', model: 'auto:smart', protocol: 'openai' });
    // Nothing secret in the settings object.
    expect(JSON.stringify(off)).not.toMatch(/key/i);
  });
});
