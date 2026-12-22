<script>
  /**
   * First start: the companion is a device of your Study Hub account, so it
   * asks to sign in once. After that it works offline and syncs when it can.
   */
  import { invoke } from '../native.js';
  import BrandMark from '../../../../src/lib/components/brand/BrandMark.svelte';

  export let cloud = null;
  export let cloudState = {};
  export let onSignedIn = () => {};

  let email = '';
  let password = '';
  let busy = false;
  let error = '';

  async function submit() {
    if (!cloud || busy) return;
    busy = true;
    error = '';
    try {
      await cloud.signIn(email.trim(), password);
      password = '';
      await onSignedIn();
    } catch (e) {
      const message = String(e?.message || '');
      error = /origin/i.test(message)
        ? 'Die Anmeldung von der Desktop-App ist auf dem Server noch nicht freigegeben (Neon Auth: Domain https://tauri.localhost).'
        : /fetch|network|offline/i.test(message)
          ? 'Keine Verbindung. Die erste Anmeldung braucht Internet.'
          : message || 'Anmeldung fehlgeschlagen.';
    } finally {
      busy = false;
    }
  }
</script>

<div class="sign-in">
  <BrandMark size={36} />
  <h2>Mit Study Hub verbinden</h2>
  <p>Melde dich mit deinem Study-Hub-Konto an. Die App zeigt dann deine Daten, teilt den Timer mit der Website und funktioniert auch offline weiter.</p>
  {#if cloud}
    <form on:submit|preventDefault={submit}>
      <label>
        <span>E-Mail</span>
        <input type="email" bind:value={email} autocomplete="username" required />
      </label>
      <label>
        <span>Passwort</span>
        <input type="password" bind:value={password} autocomplete="current-password" required />
      </label>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button class="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Anmelden …' : 'Anmelden'}</button>
    </form>
    <p class="aside">
      Noch kein Konto?
      <button class="link" type="button" on:click={() => invoke('open_external', { url: 'https://em-vs-study-hub.vercel.app/#/settings/data' })}>In Study Hub erstellen</button>
    </p>
  {:else if cloudState?.ready === false}
    <p class="aside">Verbindung wird vorbereitet …</p>
  {:else}
    <p class="error">Cloud-Sync ist in dieser Version nicht eingerichtet.</p>
  {/if}
</div>

<style>
  .sign-in {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 4px;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 800;
  }
  h2 {
    font-size: var(--text-lg);
  }
  p {
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 4px;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-2);
  }
  input {
    min-height: 38px;
    padding: 0 10px;
    border: 1px solid var(--rule-strong);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
  }
  input:focus {
    border-color: var(--accent);
    outline: 2px solid color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .error {
    color: var(--danger);
  }
  .aside {
    font-size: var(--text-xs);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
</style>
