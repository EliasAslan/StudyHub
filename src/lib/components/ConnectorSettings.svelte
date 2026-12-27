<script>
  /**
   * Settings › KI: use Study Hub inside Claude, ChatGPT and other MCP apps.
   * Shows the address to add there and the connections of this account.
   */
  import { cloud } from '../stores/cloud.js';
  import { ACCESS_LEVELS } from '../data/connector.js';
  import { connectorErrorText, listConnections, removeConnection, setConnectionAccess } from '../services/connector.js';

  const address = `${location.origin}/mcp`;
  const dates = new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });

  let connections = null;
  let error = '';
  let busy = false;
  let copied = false;
  let loadedFor = null;

  $: uid = $cloud.session?.user?.id || null;
  $: if (uid !== loadedFor) {
    loadedFor = uid;
    connections = null;
    if (uid) load();
  }

  async function load() {
    try {
      connections = await listConnections();
      error = '';
    } catch (e) {
      error = connectorErrorText(e);
    }
  }

  /** Change something, then show what the server has now. */
  async function run(change) {
    busy = true;
    try {
      await change();
      await load();
    } catch (e) {
      await load();
      error = connectorErrorText(e);
    }
    busy = false;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      // No clipboard access: the address can be selected by hand.
    }
  }
</script>

<p class="muted small">
  Frag Claude nach deinen Hausaufgaben oder lass dir Prüfungen eintragen. Das läuft über dein normales Abo dort, ohne
  API-Schlüssel. Beim Verbinden wählst du «Nur lesen» oder «Lesen und schreiben».
</p>

{#if !uid}
  <p class="info">Dafür brauchst du ein Study-Hub-Konto. <a href="#/settings/data">Anmelden</a></p>
{:else}
  <div class="field">
    <span id="connector-address">Adresse zum Einfügen</span>
    <div class="address">
      <input class="input mono" readonly value={address} aria-labelledby="connector-address" on:focus={(e) => e.target.select()} />
      <button class="btn btn-sm" type="button" on:click={copy}>{copied ? 'Kopiert' : 'Kopieren'}</button>
    </div>
  </div>

  <details>
    <summary>Claude (jedes Abo, auch gratis)</summary>
    <p>
      In Claude im Browser: Einstellungen, Connectors, eigenen Connector hinzufügen, Adresse einfügen und verbinden.
      Danach geht es auch in der Handy-App.
    </p>
  </details>
  <details>
    <summary>ChatGPT (nur mit bestimmten Abos)</summary>
    <p>
      In ChatGPT im Browser: Plugins, Plus-Knopf, «Add custom MCP server», Adresse einfügen. Laut OpenAI kann Pro nur
      lesen; Schreiben geht mit Business, Enterprise und Edu. Fehlt der Knopf, erlaubt dein Abo es nicht.
    </p>
  </details>
  <details>
    <summary>Gemini (zurzeit nur in den USA)</summary>
    <p>
      Google erlaubt eigene Apps in Gemini erst in den USA, ab 18 Jahren und auf Englisch. Dort: Settings, Connected
      Apps, «Add a custom app», Adresse einfügen.
    </p>
  </details>

  {#if connections?.length}
    <ul aria-label="Verbundene Apps">
      {#each connections as c (c.id)}
        <li>
          <div class="who">
            <strong>{c.client_name}</strong>
            <span class="muted small">Zuletzt benutzt: {dates.format(new Date(c.last_used_at || c.connected_at))}</span>
          </div>
          <select
            class="select"
            aria-label={`Zugriff von ${c.client_name}`}
            value={c.access}
            disabled={busy}
            on:change={(e) => run(() => setConnectionAccess(c.id, e.target.value))}
          >
            {#each ACCESS_LEVELS as level (level.id)}<option value={level.id}>{level.label}</option>{/each}
          </select>
          <button class="btn btn-sm btn-ghost" type="button" disabled={busy} on:click={() => run(() => removeConnection(c.id))}>Trennen</button>
        </li>
      {/each}
    </ul>
    <p class="muted small">
      Nach einem Wechsel auf «Lesen und schreiben» kann es nötig sein, in der anderen App einen neuen Chat zu beginnen.
    </p>
  {:else if connections}
    <p class="muted small">Noch keine App verbunden.</p>
  {/if}
  <p class="muted small">
    Verbundene Apps sehen nur Einträge, die in deiner Cloud liegen, keine Dateien. Was sie abfragen, geht an den Anbieter
    der App. Vor dem Löschen und vor dem Überschreiben von Notizen ist die App angewiesen, dich zu fragen.
  </p>
{/if}
{#if error}<p class="error small" role="alert">{error}</p>{/if}

<style>
  .address {
    display: flex;
    gap: var(--space-2);
  }
  .address .input {
    flex: 1;
    min-width: 0;
  }
  details {
    border-bottom: 1px solid var(--rule);
    padding: var(--space-2) 0;
    font-size: var(--text-sm);
  }
  summary {
    cursor: pointer;
  }
  details p {
    margin-top: var(--space-2);
    color: var(--ink-2);
  }
  ul {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: 9px 11px;
    border: 1px solid var(--rule);
    border-radius: 11px;
  }
  .who {
    display: grid;
    flex: 1 1 210px;
  }
  li .select {
    width: auto;
  }
  .info {
    font-size: var(--text-sm);
  }
</style>
