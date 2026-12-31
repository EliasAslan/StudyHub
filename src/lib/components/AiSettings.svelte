<script>
  /**
   * Settings › KI: on/off, the connections, and how changes are confirmed.
   * Everything stays on this device; keys are stored encrypted in the secret
   * vault and never in app data, backups or the cloud.
   */
  import { onMount } from 'svelte';
  import { addConnection, aiSettings, saveAiSettings } from '../stores/ai.js';
  import { AI_PROVIDERS, DEFAULT_PROVIDER, providerById } from '../data/aiConfig.js';

  let type = DEFAULT_PROVIDER;
  let openId = $aiSettings.connections.length === 1 ? $aiSettings.connections[0].id : '';

  $: ai = $aiSettings;
  $: several = ai.connections.length > 1;

  onMount(async () => {
    if (ai.legacy) (await import('../services/ai/client.js')).adoptSavedKeys();
  });

  function add() {
    openId = addConnection(type)?.id || '';
  }
</script>

<label class="check-row">
  <input type="checkbox" checked={ai.enabled} on:change={(e) => saveAiSettings({ enabled: e.target.checked })} />
  KI-Assistent verwenden
</label>

{#if !ai.enabled}
  <p class="muted small">
    Aktiviert kann der Assistent deine Einträge lesen, anlegen und ändern (vor kritischen Aktionen fragt er nach).
    Schlüssel bleiben verschlüsselt auf diesem Gerät — Ausschalten pausiert den Assistenten nur; zum Entfernen löschst du den jeweiligen Zugang.
  </p>
{:else}
  {#if ai.connections.length}
    <!-- The AI services are only loaded where the assistant is on. -->
    {#await import('./AiConnectionCard.svelte') then { default: Card }}
      <ul class="connections" aria-label="KI-Zugänge">
        {#each ai.connections as connection, index (connection.id)}
          <svelte:component
            this={Card}
            {connection}
            first={index === 0}
            open={openId === connection.id}
            on:toggle={() => (openId = openId === connection.id ? '' : connection.id)}
          />
        {/each}
      </ul>
    {/await}
  {/if}

  <form class="add" on:submit|preventDefault={add}>
    <label class="field">
      <span>Anbieter</span>
      <select class="select" bind:value={type}>
        {#each AI_PROVIDERS as p (p.id)}
          <option value={p.id}>{p.label}</option>
        {/each}
      </select>
    </label>
    <button class="btn" type="submit">Zugang hinzufügen</button>
  </form>
  <p class="muted small">
    {ai.connections.some((c) => c.type === type)
      ? `Du kannst ${providerById(type).label} mehrmals hinzufügen, jeweils mit eigenem Schlüssel.`
      : providerById(type).hint}
  </p>

  {#if several}
    <label class="check-row">
      <input type="checkbox" checked={ai.auto} on:change={(e) => saveAiSettings({ auto: e.target.checked })} />
      Automatisch wechseln
    </label>
    <p class="muted small">
      Study Hub nimmt den obersten Zugang und geht zum nächsten, wenn einer nicht antwortet oder aufgebraucht ist.
      Ausgeschaltet gilt das Modell, das du im Chat wählst; dann springen nur Zugänge desselben Anbieters ein.
    </p>
  {/if}

  <label class="check-row">
    <input type="checkbox" checked={ai.confirmAll} on:change={(e) => saveAiSettings({ confirmAll: e.target.checked })} />
    Vor jeder Änderung fragen
  </label>
  <p class="muted small">
    Sonst fragt der Assistent nur vor dem Löschen, vor dem Überschreiben von Notizen und bei mehr als drei Änderungen
    auf einmal. Jede Änderung lässt sich im Chat rückgängig machen.
  </p>
  <p class="muted small">
    Einstellungen und Schlüssel bleiben auf diesem Gerät. Die Schlüssel liegen verschlüsselt im Browser, nicht in
    Backups und nicht in der Cloud.
  </p>
{/if}

<style>
  .check-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    padding: 9px 11px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: color-mix(in srgb, var(--surface) 80%, transparent);
    font-size: var(--text-sm);
  }
  /* The same compact switch as the other settings rows. */
  .check-row input[type='checkbox'] {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    appearance: none;
    cursor: pointer;
    transition: background var(--motion), border-color var(--motion);
  }
  .check-row input[type='checkbox']::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background var(--motion);
  }
  .check-row input[type='checkbox']:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .check-row input[type='checkbox']:checked::before {
    background: var(--accent);
    transform: translateX(14px);
  }
  .check-row input[type='checkbox']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .check-row input[type='checkbox'],
    .check-row input[type='checkbox']::before {
      transition: none;
    }
  }
  .connections {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .add {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2);
  }
  .add .field {
    flex: 1 1 200px;
  }
</style>
