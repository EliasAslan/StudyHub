<script>
  /**
   * /connect: another app (Claude, ChatGPT, …) asks to use this Study Hub
   * account. The user signs in, picks read-only or read and write, and is
   * sent back to the app. Stands alone, without the app shell or the sync.
   */
  import { onMount } from 'svelte';
  import { ACCESS_LEVELS, authorizeResponse, readAuthorizeRequest } from '../data/connector.js';
  import { allowConnection, connectorErrorText } from '../services/connector.js';
  import { getNeonClient } from '../services/neonClient.js';
  import BrandMark from '../components/brand/BrandMark.svelte';

  // Another site must not show this page in a frame and lure clicks onto it.
  const framed = window.top !== window;
  const request = readAuthorizeRequest(new URLSearchParams(location.search));

  let email = null;
  let checking = true;
  let access = 'read';
  let busy = false;
  let error = '';
  let mail = '';
  let password = '';

  onMount(async () => {
    if (framed || request.error) return;
    try {
      const { data } = await getNeonClient().auth.getSession();
      email = data?.session?.user?.email || null;
    } catch {
      // Offline or signed out: the form below shows what is wrong.
    }
    checking = false;
  });

  async function signIn() {
    busy = true;
    error = '';
    try {
      const { data, error: failed } = await getNeonClient().auth.signInWithPassword({ email: mail.trim(), password });
      if (failed) throw failed;
      email = data?.user?.email || mail.trim();
      password = '';
    } catch {
      error = 'Anmeldung fehlgeschlagen. Prüfe E-Mail, Passwort und Internetverbindung.';
    }
    busy = false;
  }

  async function allow() {
    busy = true;
    error = '';
    try {
      const code = await allowConnection(request, access);
      location.replace(authorizeResponse(request, location.origin, { code }));
    } catch (e) {
      error = connectorErrorText(e);
      busy = false;
    }
  }

  function deny() {
    location.replace(authorizeResponse(request, location.origin, { error: 'access_denied' }));
  }
</script>

<svelte:head><title>Study Hub verbinden</title></svelte:head>

<main>
  <div class="card panel">
    <div class="brand"><BrandMark size={32} /><strong>Study Hub</strong></div>

    {#if framed}
      <h1>Seite nicht verfügbar</h1>
      <p>Öffne diese Seite direkt im Browser.</p>
    {:else if request.error}
      <h1>Verbinden geht so nicht</h1>
      <p>{request.error}</p>
      <a class="btn" href="/">Zu Study Hub</a>
    {:else}
      <h1>{request.clientName} mit Study Hub verbinden</h1>
      {#if checking}
        <p class="muted" role="status">Einen Moment…</p>
      {:else if !email}
        <p>Melde dich mit deinem Study-Hub-Konto an. {request.clientName} sieht dein Passwort nicht.</p>
        <form on:submit|preventDefault={signIn}>
          <label class="field">
            <span>E-Mail</span>
            <input class="input" type="email" bind:value={mail} autocomplete="email" autocapitalize="none" spellcheck="false" required />
          </label>
          <label class="field">
            <span>Passwort</span>
            <input class="input" type="password" bind:value={password} autocomplete="current-password" required />
          </label>
          <button class="btn btn-primary" type="submit" disabled={busy || !mail.trim() || !password}>{busy ? 'Bitte warten…' : 'Anmelden'}</button>
        </form>
        <p class="muted small">Noch kein Konto? Erstelle es in <a href="/#/settings/data">Study Hub</a> und starte danach das Verbinden neu.</p>
      {:else}
        <p>Angemeldet als <strong>{email}</strong>. Was darf {request.clientName}?</p>
        <fieldset>
          <legend class="sr-only">Zugriff</legend>
          {#each ACCESS_LEVELS as level (level.id)}
            <label class="level" class:on={access === level.id}>
              <input type="radio" name="access" value={level.id} bind:group={access} />
              <span><strong>{level.label}</strong><span class="muted small">{level.hint}</span></span>
            </label>
          {/each}
        </fieldset>
        {#if request.local}
          <p class="note">Das ist ein Programm auf diesem Computer. Erlaube es nur, wenn du das Verbinden gerade selbst gestartet hast.</p>
        {/if}
        <div class="actions">
          <button class="btn btn-primary" type="button" on:click={allow} disabled={busy}>{busy ? 'Verbinde…' : 'Erlauben'}</button>
          <button class="btn btn-ghost" type="button" on:click={deny} disabled={busy}>Abbrechen</button>
        </div>
        <p class="muted small">
          {request.clientName} bekommt die Einträge, die in deiner Cloud liegen und für deine Fragen nötig sind; Dateien
          nicht. Du kannst das jederzeit unter Einstellungen, KI-Assistent, ändern oder beenden.
          Danach geht es zurück zu <span class="mono">{new URL(request.redirectUri).host}</span>.
          <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>
        </p>
      {/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    {/if}
  </div>
</main>

<style>
  main {
    display: grid;
    place-items: center;
    min-height: 100dvh;
    padding: var(--space-4);
  }
  .panel {
    display: grid;
    gap: var(--space-4);
    width: min(440px, 100%);
    padding: var(--space-6, 28px);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  h1 {
    font-size: 1.35rem;
    line-height: 1.25;
  }
  form,
  fieldset {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    border: 0;
  }
  .level {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--rule);
    border-radius: 11px;
    cursor: pointer;
  }
  .level.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .level input {
    margin-top: 3px;
    accent-color: var(--accent);
  }
  .level span {
    display: grid;
    gap: 2px;
  }
  .note {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
  }
</style>
