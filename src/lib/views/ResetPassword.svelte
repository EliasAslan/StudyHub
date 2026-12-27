<script>
  /**
   * Opened by the link of the "forgot password" mail: set a new password, or
   * ask for a new link when this one is used up. Stands alone like /connect.
   */
  import { explainAuthError, authErrorInfo, readResetLink, requestPasswordReset, setPasswordWithToken, MIN_PASSWORD, MAX_PASSWORD } from '../services/account.js';
  import { getNeonClient } from '../services/neonClient.js';
  import BrandMark from '../components/brand/BrandMark.svelte';
  import PasswordField from '../components/PasswordField.svelte';

  const { token } = readResetLink(location);
  // The token is as good as a password: keep it out of the address bar and history.
  history.replaceState(null, '', `${location.pathname}#/passwort`);

  let step = token ? 'set' : 'expired';
  let password = '';
  let mail = '';
  let busy = false;
  let error = '';

  async function run(action, next, fallback) {
    busy = true;
    error = '';
    try {
      await action();
      step = next;
    } catch (e) {
      if (step === 'set' && authErrorInfo(e).code === 'INVALID_TOKEN') step = 'expired';
      else error = explainAuthError(e, fallback);
    }
    busy = false;
  }

  const save = () => run(() => setPasswordWithToken(getNeonClient(), token, password), 'done', 'Das Passwort konnte nicht gespeichert werden.');
  const send = () =>
    run(() => requestPasswordReset(getNeonClient(), mail.trim(), `${location.origin}${location.pathname}`), 'sent', 'Die E-Mail konnte gerade nicht gesendet werden. Versuche es später erneut.');

  function openApp() {
    history.replaceState(null, '', `${location.pathname}#/settings/data`);
    location.reload();
  }
</script>

<svelte:head><title>Neues Passwort · Study Hub</title></svelte:head>

<main>
  <div class="card panel">
    <div class="brand"><BrandMark size={32} /><strong>Study Hub</strong></div>
    {#if step === 'set'}
      <h1>Neues Passwort wählen</h1>
      <form on:submit|preventDefault={save}>
        <PasswordField id="reset-password" label="Neues Passwort" bind:value={password} autocomplete="new-password" placeholder="Mindestens 8 Zeichen" minlength={MIN_PASSWORD} maxlength={MAX_PASSWORD} />
        <button class="btn btn-primary" type="submit" disabled={busy || password.length < MIN_PASSWORD}>{busy ? 'Bitte warten…' : 'Passwort speichern'}</button>
      </form>
    {:else if step === 'expired'}
      <h1>Link nicht mehr gültig</h1>
      <p>Der Link gilt eine Stunde und nur einmal. Hier bekommst du einen neuen.</p>
      <form on:submit|preventDefault={send}>
        <label class="field">
          <span>E-Mail</span>
          <input class="input" type="email" bind:value={mail} autocomplete="email" autocapitalize="none" spellcheck="false" required />
        </label>
        <button class="btn btn-primary" type="submit" disabled={busy || !mail.trim()}>{busy ? 'Bitte warten…' : 'Neuen Link senden'}</button>
      </form>
      <button class="btn btn-ghost" type="button" on:click={openApp}>Zu Study Hub</button>
    {:else if step === 'sent'}
      <h1>Schau in dein Postfach</h1>
      <p role="status">Falls ein Konto zu dieser Adresse gehört, erhältst du eine E-Mail mit einem neuen Link.</p>
    {:else}
      <h1>Passwort gespeichert</h1>
      <p role="status">Melde dich jetzt mit deinem neuen Passwort an.</p>
      <button class="btn btn-primary" type="button" on:click={openApp}>Zur Anmeldung</button>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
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
    width: min(420px, 100%);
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
  form {
    display: grid;
    gap: var(--space-3);
  }
</style>
