<script>
  /** One AI connection in the settings: name, address, key and model. */
  import { createEventDispatcher, onMount } from 'svelte';
  import { aiSettings, connectionProvider, moveConnectionUp, removeConnection, saveAiSettings, updateConnection } from '../stores/ai.js';
  import { isLoopbackUrl, normalizeBaseUrl } from '../data/aiConfig.js';
  import { forgetModels, loadModels, modelLists } from '../services/ai/models.js';
  import { describeAiError } from '../services/ai/client.js';
  import { providerKeyInfo, removeProviderKey, saveProviderKey } from '../services/ai/secrets.js';
  import Icon from './Icon.svelte';
  import NumberStepper from './NumberStepper.svelte';

  export let connection;
  export let open = false;
  export let first = false;

  const dispatch = createEventDispatcher();
  const id = connection.id;

  let keyInfo = { saved: false, hint: '' };
  let keyDraft = '';
  let editingKey = false;
  let confirmRemove = false;
  let nameDraft = connection.name;
  let baseDraft = connection.baseUrl;
  let modelDraft = connection.model;
  let numCtx = $aiSettings.numCtx;

  $: provider = connectionProvider(connection, $aiSettings);
  $: list = $modelLists[id] || { status: '', models: [], error: null };
  $: busy = list.status === 'checking';
  $: models = list.models;
  $: selectedModel = models.find((m) => m.id === connection.model);
  $: toolNote =
    selectedModel?.tools === false
      ? 'Dieses Modell kann keine Aktionen ausführen. Der Assistent beantwortet damit nur Fragen.'
      : selectedModel && selectedModel.ready === false
        ? 'Dieses Modell ist beim Anbieter gerade nicht bereit (kein Schlüssel oder Kontingent aufgebraucht).'
        : '';
  $: usable = models.filter((m) => m.tools !== false).length;
  $: statusText = busy
    ? 'Prüfe…'
    : list.status === 'ok'
      ? models.length
        ? `Verbunden · ${models.length} Modelle${usable < models.length ? `, ${usable} mit Aktionen` : ''}`
        : 'Verbunden'
      : list.status === 'error'
        ? list.error?.code === 'no-key'
          ? 'API-Schlüssel fehlt.'
          : describeAiError({ ...list.error, code: list.error?.code, providerLabel: provider.label })
        : '';

  onMount(async () => {
    loadModels(id);
    if (provider.needsKey) keyInfo = await providerKeyInfo(id);
  });

  function saveName() {
    updateConnection(id, { name: nameDraft });
  }

  function saveBase() {
    const value = normalizeBaseUrl(baseDraft, provider.baseUrl);
    baseDraft = value;
    if (value === connection.baseUrl) return;
    updateConnection(id, { baseUrl: value });
    loadModels(id, { force: true });
  }

  function saveModel() {
    const value = modelDraft.trim();
    if (value && value !== connection.model) updateConnection(id, { model: value });
  }

  async function saveKey() {
    const value = keyDraft.trim();
    if (!value) return;
    keyInfo = { saved: true, ...(await saveProviderKey(id, value)) };
    keyDraft = '';
    editingKey = false;
    loadModels(id, { force: true });
  }

  async function removeKey() {
    await removeProviderKey(id);
    keyInfo = { saved: false, hint: '' };
    loadModels(id, { force: true });
  }

  async function remove() {
    if (!confirmRemove) {
      confirmRemove = true;
      return;
    }
    await removeProviderKey(id);
    removeConnection(id);
    forgetModels(id);
  }
</script>

<li class="card" class:open>
  <div class="head">
    <button class="summary" type="button" aria-expanded={open} on:click={() => dispatch('toggle')}>
      <span class="dot" class:ok={list.status === 'ok'} class:error={list.status === 'error'} aria-hidden="true"></span>
      <span class="summary-text">
        <span class="name">{provider.label}</span>
        <span class="sub">{connection.model || 'Kein Modell gewählt'}</span>
      </span>
    </button>
    {#if !first}
      <button class="up" type="button" aria-label={`${provider.label} nach oben`} title="Nach oben" on:click={() => moveConnectionUp(id)}>
        <span aria-hidden="true">↑</span>
      </button>
    {/if}
  </div>
  {#if statusText}
    <p class="status" class:ok={list.status === 'ok'} class:error={list.status === 'error'} role="status">{statusText}</p>
  {/if}

  {#if open}
    <div class="form">
      {#if provider.hint}<p class="muted small">{provider.hint}</p>{/if}

      {#if !provider.fixedUrl}
        <label class="field">
          <span>Adresse</span>
          <input class="input mono" bind:value={baseDraft} on:change={saveBase} placeholder={provider.baseUrl} spellcheck="false" autocomplete="off" />
        </label>
      {/if}

      {#if provider.needsKey}
        <div class="field">
          <span id={`ai-key-${id}`}>API-Schlüssel{provider.needsKey === 'optional' ? ' (optional)' : ''}</span>
          {#if keyInfo.saved && !editingKey}
            <div class="key-row">
              <span class="key-saved mono">Gespeichert {keyInfo.hint}</span>
              <button class="btn btn-sm btn-ghost" type="button" on:click={() => (editingKey = true)}>Ändern</button>
              <button class="btn btn-sm btn-ghost" type="button" on:click={removeKey}>Entfernen</button>
            </div>
          {:else}
            <form class="key-row" on:submit|preventDefault={saveKey}>
              <input
                class="input mono"
                type="password"
                bind:value={keyDraft}
                aria-labelledby={`ai-key-${id}`}
                placeholder="Schlüssel einfügen"
                autocomplete="off"
                spellcheck="false"
              />
              <button class="btn btn-sm btn-primary" type="submit" disabled={!keyDraft.trim()}>Speichern</button>
              {#if editingKey}
                <button class="btn btn-sm btn-ghost" type="button" on:click={() => { editingKey = false; keyDraft = ''; }}>Abbrechen</button>
              {/if}
            </form>
          {/if}
        </div>
      {/if}

      <label class="field">
        <span>Modell</span>
        <input
          class="input mono"
          list={`ai-models-${id}`}
          bind:value={modelDraft}
          on:change={saveModel}
          placeholder={provider.defaultModel || 'Modellname'}
          spellcheck="false"
          autocomplete="off"
        />
        <datalist id={`ai-models-${id}`}>
          {#each models as m (m.id)}
            <option value={m.id}>{m.tools === false ? 'nur Fragen' : m.tools ? 'mit Aktionen' : ''}{m.ready === false ? ' · nicht bereit' : ''}</option>
          {/each}
        </datalist>
      </label>
      {#if toolNote}<p class="note">{toolNote}</p>{/if}

      <label class="field">
        <span>Name (optional)</span>
        <input class="input" bind:value={nameDraft} on:change={saveName} maxlength="40" placeholder="z. B. Schule" autocomplete="off" />
      </label>

      {#if provider.protocol === 'ollama'}
        <label class="field">
          <span>Kontextfenster</span>
          <NumberStepper
            bind:value={numCtx}
            min={1024}
            max={32768}
            step={1024}
            label="Kontextfenster"
            on:change={() => saveAiSettings({ numCtx: Number(numCtx) })}
          />
        </label>
      {/if}

      {#if !isLoopbackUrl(connection.baseUrl)}
        <p class="note">
          Datenschutzhinweis: Für Anfragen werden die dafür nötigen Study-Hub-Daten an {provider.label} gesendet.
        </p>
      {/if}

      <div class="actions">
        <button class="btn btn-sm" type="button" on:click={() => loadModels(id, { force: true })} disabled={busy}>
          {busy ? 'Prüfe…' : 'Verbindung testen'}
        </button>
        <button class="btn btn-sm btn-ghost" type="button" on:click={remove}>
          <Icon name="trash" size={14} /> {confirmRemove ? 'Wirklich löschen?' : 'Zugang löschen'}
        </button>
      </div>
    </div>
  {/if}
</li>

<style>
  .card {
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: color-mix(in srgb, var(--surface) 80%, transparent);
  }
  .card.open {
    border-color: var(--rule-strong);
  }
  .head {
    display: flex;
    align-items: center;
  }
  .summary {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    min-height: 48px;
    padding: 8px 12px;
    border: 0;
    background: transparent;
    color: var(--ink);
    text-align: left;
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .dot.ok {
    background: var(--ok);
  }
  .dot.error {
    background: var(--warn);
  }
  .summary-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .sub {
    overflow: hidden;
    color: var(--ink-3);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .up {
    display: grid;
    flex: none;
    place-items: center;
    width: 44px;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: var(--ink-3);
    font-size: 18px;
  }
  .up:hover {
    color: var(--ink);
  }
  .status {
    margin: -4px 12px 10px 32px;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .status.ok {
    color: var(--ok);
  }
  .status.error {
    color: var(--warn);
  }
  .form {
    display: grid;
    gap: 14px;
    padding: 12px;
    border-top: 1px solid var(--rule);
  }
  .key-row,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .key-row .input {
    flex: 1 1 220px;
  }
  .key-saved {
    flex: 1 1 auto;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .note {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
</style>
