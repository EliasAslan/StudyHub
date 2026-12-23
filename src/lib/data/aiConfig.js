/**
 * Pure AI defaults, the provider catalogue and URL helpers. Kept separate from
 * the network clients so stores and the global capture UI never pull the
 * network services into the main bundle.
 */

export const DEFAULT_BASE_URL = 'http://localhost:11434';
export const DEFAULT_MODEL = 'qwen3:8b';
export const DEFAULT_NUM_CTX = 8192;

/**
 * Every provider speaks one of three protocols: `ollama` (native /api/chat),
 * `openai` (/chat/completions + /models) or `anthropic` (/messages + /models).
 * A new OpenAI-compatible service is one more entry here; the app tools never
 * change.
 *
 * `needsKey`: true = required, 'optional' = sent when present.
 * `fixedUrl`: the address is the provider's own and not shown for editing.
 * `relay`: the provider refuses browser requests (no CORS), so they pass
 *   through this site's own api/ai-relay.js, which only forwards them.
 * `openModelList`: /models answers without a valid key, so a connection check
 *   also sends a one-token chat request.
 * `retiredModels`: saved model ids that move to the default model.
 * `maxTokens`: sent as max_tokens where the provider's default is too short.
 */
export const AI_PROVIDERS = Object.freeze([
  {
    id: 'freellmapi',
    label: 'FreeLLMAPI',
    protocol: 'openai',
    baseUrl: 'http://localhost:3001/v1',
    defaultModel: 'auto',
    needsKey: true,
    hint: 'Freie Modelle über deinen FreeLLMAPI-Server. Schlüssel aus dessen Dashboard.',
  },
  {
    id: 'ollama',
    label: 'Ollama (lokal)',
    protocol: 'ollama',
    baseUrl: DEFAULT_BASE_URL,
    defaultModel: DEFAULT_MODEL,
    needsKey: false,
    hint: 'Läuft auf diesem Gerät. Es verlässt nichts den Computer.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/auto',
    needsKey: true,
    fixedUrl: true,
    hint: 'Viele Modelle, einige kostenlos (Endung „:free“).',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    needsKey: true,
    fixedUrl: true,
    hint: 'Schlüssel aus Google AI Studio.',
  },
  {
    id: 'openai',
    label: 'ChatGPT (OpenAI)',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    // OpenAI switches the old default off on 14.01.2027.
    retiredModels: ['gpt-4o-mini'],
    needsKey: true,
    fixedUrl: true,
    hint: 'Schlüssel aus platform.openai.com. Kostenpflichtig, nach Verbrauch; ein ChatGPT-Abo zählt hier nicht. „gpt-6-luna“ ist günstig und kann Einträge ändern.',
  },
  {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-opus-5-6',
    needsKey: true,
    fixedUrl: true,
    hint: 'Schlüssel aus der Claude Console (platform.claude.com). Kostenpflichtig, nach Verbrauch; „claude-haiku-5-5“ ist am günstigsten.',
  },
  {
    id: 'groq',
    label: 'Groq',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'openai/gpt-oss-120b',
    needsKey: true,
    fixedUrl: true,
    hint: 'Sehr schnelle offene Modelle. Schlüssel aus console.groq.com.',
  },
  {
    id: 'nvidia',
    label: 'NVIDIA',
    protocol: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    needsKey: true,
    fixedUrl: true,
    relay: true,
    openModelList: true,
    maxTokens: 8192,
    hint: 'Offene Modelle, Schlüssel aus build.nvidia.com. NVIDIA erlaubt keine Anfragen direkt aus dem Browser, deshalb leitet der Study-Hub-Server sie samt Schlüssel weiter. Er speichert nichts davon.',
  },
  {
    id: 'custom',
    label: 'Andere (OpenAI-kompatibel)',
    protocol: 'openai',
    baseUrl: 'http://localhost:8000/v1',
    defaultModel: '',
    needsKey: 'optional',
    hint: 'Jede Schnittstelle mit /chat/completions, z. B. LM Studio oder vLLM.',
  },
]);

export const DEFAULT_PROVIDER = 'freellmapi';

export function providerById(id) {
  return AI_PROVIDERS.find((p) => p.id === id) || null;
}

/** Trim, add a scheme when missing, and drop trailing slashes. */
export function normalizeBaseUrl(raw, fallback = DEFAULT_BASE_URL) {
  let value = String(raw || '').trim();
  if (!value) return fallback;
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  return value.replace(/\/+$/, '');
}

/** localhost, 127.0.0.1 and ::1 are treated as this device. */
export function isLoopbackUrl(raw) {
  try {
    const url = new URL(normalizeBaseUrl(raw));
    const host = url.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}
