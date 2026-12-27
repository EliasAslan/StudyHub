<script>
  /** Settings › Konto: name, e-mail, password, other devices and deletion. */
  import {
    cloud,
    resetPassword,
    saveAccountName,
    changeAccountPassword,
    changeAccountEmail,
    canChangeEmail,
    canDeleteLogin,
    signOutOtherDevices,
    deleteAccount,
    signOut,
  } from '../stores/cloud.js';
  import { explainAuthError, MIN_PASSWORD, MAX_PASSWORD } from '../services/account.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import PasswordField from './PasswordField.svelte';

  const dates = new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });

  /** The action that is running, so only its button shows it. */
  let busy = '';
  /** One message per card: { card, tone, text }. */
  let notice = null;

  $: signedIn = !!$cloud.session;
  $: createdAt = $cloud.session?.user?.created_at;
  $: since = createdAt && !Number.isNaN(Date.parse(createdAt)) ? dates.format(new Date(createdAt)) : '';

  async function run(card, action, fallback) {
    busy = card;
    notice = null;
    try {
      const text = await action();
      if (text) notice = { card, tone: 'success', text };
      return true;
    } catch (error) {
      notice = { card, tone: 'error', text: explainAuthError(error, fallback) };
      return false;
    } finally {
      busy = '';
    }
  }

  /* ---------- Name ---------- */
  let name = '';
  let nameFrom = null;
  $: if ($cloud.name !== nameFrom) {
    nameFrom = $cloud.name;
    name = $cloud.name;
  }
  const saveName = () =>
    run('profile', async () => {
      await saveAccountName(name.trim());
      return 'Name gespeichert.';
    }, 'Der Name konnte nicht gespeichert werden.');

  /* ---------- E-Mail ---------- */
  /** closed, open, or unavailable when the sign-in service does not offer it. */
  let emailForm = 'closed';
  let newEmail = '';
  const openEmail = () =>
    run('profile', async () => {
      emailForm = (await canChangeEmail()) ? 'open' : 'unavailable';
    }, 'Das lässt sich gerade nicht prüfen. Versuche es später erneut.');
  const saveEmail = () =>
    run('profile', async () => {
      const result = await changeAccountEmail(newEmail.trim());
      emailForm = 'closed';
      newEmail = '';
      return result === 'changed'
        ? 'E-Mail geändert. Melde dich ab jetzt mit der neuen Adresse an.'
        : 'Ist die Adresse noch frei, bekommst du eine E-Mail mit einem Link zum Bestätigen. Bis dahin gilt die bisherige Adresse.';
    }, 'Die E-Mail konnte nicht geändert werden.');

  /* ---------- Passwort ---------- */
  let currentPassword = '';
  let newPassword = '';
  let revokeOthers = true;
  const savePassword = () =>
    run('password', async () => {
      await changeAccountPassword({ currentPassword, newPassword, revokeOtherSessions: revokeOthers });
      currentPassword = '';
      newPassword = '';
      return revokeOthers ? 'Passwort geändert. Andere Geräte melden sich neu an.' : 'Passwort geändert.';
    }, 'Das Passwort konnte nicht geändert werden.');
  const mailReset = () =>
    run('password', async () => {
      await resetPassword($cloud.email);
      return `Wir haben dir einen Link an ${$cloud.email} geschickt. Er gilt eine Stunde.`;
    }, 'Die E-Mail konnte gerade nicht gesendet werden. Versuche es später erneut.');

  /* ---------- Geräte ---------- */
  const endOthers = () =>
    run('devices', async () => {
      await signOutOtherDevices();
      return 'Alle anderen Geräte sind abgemeldet. Das kann dort ein paar Minuten dauern.';
    }, 'Die anderen Geräte konnten nicht abgemeldet werden.');
  const endThis = () =>
    run('devices', async () => {
      await signOut();
      toast('Abgemeldet. Deine Daten bleiben auf diesem Gerät.');
    }, 'Abmelden fehlgeschlagen.');

  /* ---------- Löschen ---------- */
  let deleteOpen = false;
  let deletePassword = '';
  /** Whether the login can go too; null while asking. */
  let loginGoes = null;
  const openDelete = () =>
    run('delete', async () => {
      loginGoes = await canDeleteLogin();
      deletePassword = '';
      deleteOpen = true;
    }, 'Das lässt sich gerade nicht prüfen. Versuche es später erneut.');
  async function doDelete() {
    const done = await run('dialog', async () => {
      const login = await deleteAccount(deletePassword, { withLogin: loginGoes });
      toast(
        login === 'deleted'
          ? 'Konto gelöscht. Die Daten auf diesem Gerät bleiben.'
          : login === 'mail'
            ? 'Cloud-Daten gelöscht. Bestätige den Link in deiner E-Mail, damit auch das Login gelöscht wird.'
            : 'Cloud-Daten gelöscht. Das Login besteht noch.',
      );
    }, 'Das Löschen hat nicht vollständig geklappt. Versuche es erneut.');
    deletePassword = '';
    if (done) deleteOpen = false;
  }
</script>

{#if !$cloud.configured}
  <section class="card section" id="settings-account" aria-labelledby="account-title">
    <h2 id="account-title">Profil</h2>
    <p class="muted small">Die Cloud ist nicht eingerichtet. Study Hub läuft hier ohne Konto.</p>
  </section>
{:else if !signedIn}
  <section class="card section" id="settings-account" aria-labelledby="account-title">
    <h2 id="account-title">Profil</h2>
    <p class="muted small">Du bist nicht angemeldet. Mit einem Konto gleichst du deine Daten zwischen Geräten ab.</p>
    <div class="buttons"><a class="btn btn-primary" href="#/settings/data">Anmelden oder Konto erstellen</a></div>
  </section>
{:else}
  <section class="card section" id="settings-account" aria-labelledby="account-title">
    <h2 id="account-title">Profil</h2>
    <div class="who">
      <span class="avatar" aria-hidden="true">{($cloud.name || $cloud.email || 'S').slice(0, 1).toUpperCase()}</span>
      <div>
        <strong>{$cloud.name || $cloud.email}</strong>
        {#if since}<span class="muted small">Konto seit {since}</span>{/if}
      </div>
    </div>
    <form class="line" on:submit|preventDefault={saveName}>
      <label class="field">
        <span>Name</span>
        <input class="input" bind:value={name} autocomplete="nickname" maxlength="60" placeholder="Wie heisst du?" />
      </label>
      <button class="btn" type="submit" disabled={!!busy || !name.trim() || name.trim() === $cloud.name}>Speichern</button>
    </form>
    <div class="line">
      <label class="field">
        <span>E-Mail</span>
        <input class="input" value={$cloud.email} readonly />
      </label>
      {#if emailForm === 'closed'}<button class="btn" type="button" aria-label="E-Mail ändern" disabled={!!busy} on:click={openEmail}>Ändern</button>{/if}
    </div>
    {#if emailForm === 'open'}
      <form class="line" on:submit|preventDefault={saveEmail}>
        <label class="field">
          <span>Neue E-Mail</span>
          <input class="input" type="email" bind:value={newEmail} autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="name@beispiel.ch" required />
        </label>
        <button class="btn btn-primary" type="submit" disabled={!!busy || !newEmail.trim()}>Ändern</button>
        <button class="btn btn-ghost" type="button" on:click={() => (emailForm = 'closed')}>Abbrechen</button>
      </form>
    {:else if emailForm === 'unavailable'}
      <p class="note" role="status">Unser Anmeldedienst (Neon) lässt das Ändern der E-Mail zurzeit nicht zu. Sobald er es anbietet, geht es hier.</p>
    {/if}
    <p class="muted small">Angemeldet wird immer mit der E-Mail. Den Namen siehst nur du.</p>
    {#if notice?.card === 'profile'}<p class="feedback {notice.tone}" role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>{/if}
  </section>

  <section class="card section" id="settings-password" aria-labelledby="password-title">
    <h2 id="password-title">Passwort ändern</h2>
    <form class="stack narrow" on:submit|preventDefault={savePassword}>
      <input class="sr-only" type="text" autocomplete="username" value={$cloud.email} readonly tabindex="-1" aria-hidden="true" />
      <PasswordField id="account-current-password" label="Aktuelles Passwort" bind:value={currentPassword} />
      <PasswordField id="account-new-password" label="Neues Passwort" bind:value={newPassword} autocomplete="new-password" placeholder="Mindestens 8 Zeichen" minlength={MIN_PASSWORD} maxlength={MAX_PASSWORD} />
      <label class="check"><input type="checkbox" bind:checked={revokeOthers} /> <span>Andere Geräte abmelden</span></label>
      <div class="buttons">
        <button class="btn btn-primary" type="submit" disabled={!!busy || !currentPassword || newPassword.length < MIN_PASSWORD}>{busy === 'password' ? 'Bitte warten…' : 'Passwort ändern'}</button>
        <button class="btn btn-ghost" type="button" disabled={!!busy} on:click={mailReset}>Aktuelles vergessen?</button>
      </div>
    </form>
    {#if notice?.card === 'password'}<p class="feedback {notice.tone}" role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>{/if}
  </section>

  <section class="card section" id="settings-devices" aria-labelledby="devices-title">
    <h2 id="devices-title">Angemeldete Geräte</h2>
    <p class="muted small">Beim Abmelden bleiben die Daten auf dem jeweiligen Gerät.</p>
    <div class="buttons">
      <button class="btn" type="button" disabled={!!busy} on:click={endOthers}>Alle anderen abmelden</button>
      <button class="btn btn-ghost" type="button" disabled={!!busy} on:click={endThis}>Dieses Gerät abmelden</button>
    </div>
    {#if notice?.card === 'devices'}<p class="feedback {notice.tone}" role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>{/if}
  </section>

  <section class="card section danger" id="settings-account-delete" aria-labelledby="delete-title">
    <h2 id="delete-title">Konto löschen</h2>
    <p class="muted small">Löscht alles, was von dir in der Cloud liegt, und trennt verbundene KI-Apps. Die Daten auf diesem Gerät bleiben.</p>
    <div class="buttons"><button class="btn btn-danger" type="button" disabled={!!busy} on:click={openDelete}>Konto löschen…</button></div>
    {#if notice?.card === 'delete'}<p class="feedback error" role="alert">{notice.text}</p>{/if}
  </section>
{/if}

<Modal open={deleteOpen} title="Konto löschen" on:close={() => busy !== 'dialog' && (deleteOpen = false)}>
  <form class="stack" id="delete-account" on:submit|preventDefault={doDelete}>
    <p>Alle Einträge von <strong>{$cloud.email}</strong> werden aus der Cloud gelöscht. Das lässt sich nicht rückgängig machen. Auf diesem Gerät bleiben deine Daten erhalten.</p>
    {#if loginGoes === false}
      <p class="note">Das Login (E-Mail und Passwort) kann Study Hub zurzeit nicht selbst löschen, weil unser Anmeldedienst das nicht zulässt. Es bleibt leer bestehen. Ganz löschen lassen kannst du es wie im <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a> beschrieben.</p>
    {/if}
    <PasswordField id="delete-account-password" label="Passwort zur Bestätigung" bind:value={deletePassword} />
    {#if notice?.card === 'dialog'}<p class="feedback error" role="alert">{notice.text}</p>{/if}
  </form>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" disabled={busy === 'dialog'} on:click={() => (deleteOpen = false)}>Abbrechen</button>
    <button class="btn btn-danger" type="submit" form="delete-account" disabled={!!busy || !deletePassword}>{busy === 'dialog' ? 'Löscht…' : loginGoes === false ? 'Cloud-Daten löschen' : 'Endgültig löschen'}</button>
  </svelte:fragment>
</Modal>

<style>
  .section {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: clamp(16px, 2.8vw, 26px);
    border-radius: var(--radius-soft);
    scroll-margin-top: 110px;
  }
  .section.danger {
    border-color: color-mix(in srgb, var(--danger) 28%, var(--rule));
  }
  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .who div {
    display: grid;
    min-width: 0;
  }
  .who strong {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .avatar {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    flex: none;
    border-radius: 14px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 750;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2);
    max-width: 520px;
  }
  .line .field {
    flex: 1 1 220px;
  }
  .line .btn {
    min-height: 40px;
  }
  :global(:root[data-phone]) .line .btn {
    min-height: 48px;
  }
  .input[readonly] {
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .narrow {
    max-width: 420px;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }
  .check input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
  }
  .note,
  .feedback {
    max-width: 720px;
    margin: 0;
    padding: 11px 13px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    font-size: var(--text-sm);
    line-height: 1.55;
  }
  .note {
    background: var(--surface-2);
  }
  .feedback.success {
    border-color: color-mix(in srgb, var(--ok) 36%, var(--rule));
    background: var(--ok-soft);
    color: var(--ok);
  }
  .feedback.error {
    border-color: color-mix(in srgb, var(--danger) 40%, var(--rule));
    background: var(--danger-soft);
    color: var(--danger);
  }
</style>
