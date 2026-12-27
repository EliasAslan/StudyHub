<script>
  /**
   * Settings › Kalender verbinden: one card per provider (Google, Outlook).
   * Study Hub writes its entries into an own "Study Hub" calendar there and
   * reads busy times back for the week planner.
   */
  import { getState } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import {
    PROVIDERS,
    calendarLinks,
    calendarSyncing,
    calendarBusy,
    connect,
    disconnect,
    syncProvider,
    setInclude,
    setReminder,
    scheduleCalendarPush,
    mirroredCount,
    prepareSignIn,
  } from '../services/calendarSync/index.js';
  import { onMount } from 'svelte';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import CalendarToggles from './CalendarToggles.svelte';
  import { mirrorReminderOptions } from '../data/reminders.js';
  import GoogleLogo from './brand/GoogleLogo.svelte';
  import OutlookLogo from './brand/OutlookLogo.svelte';

  const ORDER = ['google', 'outlook'];
  const BRAND = {
    google: { account: 'Google-Konto' },
    outlook: { account: 'Microsoft-Konto' },
  };
  const INCLUDE = [
    { key: 'sessions', label: 'Lernzeiten und Termine' },
    { key: 'exams', label: 'Prüfungen' },
    { key: 'homework', label: 'Fristen' },
  ];

  let busy = {};

  function changeReminder(pid, key, raw) {
    const value = raw === 'default' || raw === 'none' ? raw : Number(raw);
    setReminder(pid, key, value);
    scheduleCalendarPush(getState, 1500);
  }

  onMount(prepareSignIn);
  let confirmRemove = null;

  /** "gerade eben", "vor 5 Min", "vor 2 Std", else a date. */
  function ago(ms, now) {
    if (!ms) return 'noch nie';
    const min = Math.round((now - ms) / 60000);
    if (min < 1) return 'gerade eben';
    if (min < 60) return `vor ${min} Min`;
    if (min < 24 * 60) return `vor ${Math.round(min / 60)} Std`;
    return new Intl.DateTimeFormat('de-CH', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));
  }

  function status(pid, link, syncing) {
    if (syncing) return { tone: 'busy', text: 'gleicht ab …' };
    if (link.lastError) return { tone: 'err', text: 'Problem' };
    if (link.needsConfirm) return { tone: 'wait', text: 'kurz bestätigen' };
    if (link.pending) return { tone: 'wait', text: 'Abgleich ausstehend' };
    return { tone: 'ok', text: 'verbunden' };
  }

  async function run(pid, fn, okText) {
    busy = { ...busy, [pid]: true };
    try {
      const result = await fn();
      if (okText) toast(typeof okText === 'function' ? okText(result) : okText);
    } catch (e) {
      toast(e?.message || 'Das hat nicht geklappt.');
    } finally {
      busy = { ...busy, [pid]: false };
    }
  }

  const summary = (r) =>
    r?.needsAuth
      ? 'Bitte erneut verbinden'
      : r && !r.skipped && !r.offline
        ? `Abgeglichen: ${r.created} neu, ${r.updated} geändert, ${r.removed} entfernt${r.pulledUpdates || r.pulledDeletes ? `; aus dem Kalender übernommen: ${r.pulledUpdates || 0} geändert, ${r.pulledDeletes || 0} gelöscht` : ''}`
        : 'Abgleich wartet auf eine Verbindung';

  $: busyDays =
    Object.values($calendarBusy?.byDate || {}).reduce((n, list) => n + (list?.length || 0), 0) +
    Object.values($calendarBusy?.allDay || {}).reduce((n, list) => n + (list?.length || 0), 0);
</script>

<div class="providers">
  {#each ORDER as pid (pid)}
    {@const provider = PROVIDERS[pid]}
    {@const link = $calendarLinks[pid]}
    {@const brand = BRAND[pid]}
    {@const st = link.connected ? status(pid, link, $calendarSyncing[pid]) : null}
    <article class="provider" class:connected={link.connected}>
      <header class="p-head">
        <span class="mark" aria-hidden="true">{#if pid === 'google'}<GoogleLogo />{:else}<OutlookLogo size={24} />{/if}</span>
        <div class="p-title">
          <h3>{provider.label}</h3>
          <p>{brand.account}</p>
        </div>
        {#if st}
          <span class="status {st.tone}"><i aria-hidden="true"></i>{st.text}</span>
        {/if}
      </header>

      {#if !provider.configured()}
        <p class="body-text">
          Diese Study-Hub-Seite ist noch nicht bei {pid === 'google' ? 'Google' : 'Microsoft'} registriert. Das macht einmal, wer Study Hub betreibt;
          danach steht hier «Verbinden». Bis dahin geht der Export als Datei unten.
        </p>
        <details class="tech">
          <summary>Für Betreiber</summary>
          <p>App-Kennung als <code>{pid === 'google' ? 'VITE_GOOGLE_CLIENT_ID' : 'VITE_MS_CLIENT_ID'}</code> setzen (Anleitung: <code>docs/CALENDAR_SETUP.md</code>).</p>
        </details>
      {:else if !link.connected}
        <ul class="what">
          <li><Icon name="upload" size={14} /> Lernzeiten, Prüfungen und Fristen der nächsten 2 Monate landen im Kalender «Study Hub».</li>
          <li><Icon name="clock" size={14} /> Termine aus deinen Kalendern (auch Feiertage und geteilte) erscheinen mit Titel, Erinnerungen und Gästen im Planer. Ein Klick darauf ändert oder löscht sie direkt dort. Änderungen und Löschungen im «Study Hub»-Kalender kommen beim nächsten Abgleich zurück.</li>
        </ul>
        <button class="btn btn-primary connect" type="button" disabled={busy[pid]} on:click={() => run(pid, () => connect(pid, getState), `${provider.label} verbunden`)}>
          <Icon name="links" size={15} /> {busy[pid] ? 'Verbinde …' : `Mit ${provider.label} verbinden`}
        </button>
      {:else}
        <dl class="facts">
          <div><dt>Zuletzt</dt><dd>{ago(link.lastPushAt, $clockNow)}</dd></div>
          <div><dt>Im Kalender</dt><dd>{mirroredCount(link)} {mirroredCount(link) === 1 ? 'Eintrag' : 'Einträge'}</dd></div>
          <div><dt>Termine gelesen</dt><dd>{busyDays} {busyDays === 1 ? 'Termin' : 'Termine'}</dd></div>
        </dl>
        {#if link.lastError}
          <p class="note err" role="alert"><Icon name="help" size={14} /> {link.lastError}</p>
        {:else if link.needsConfirm}
          <p class="note">{pid === 'google' ? 'Google merkt sich die Anmeldung im Browser nur kurz.' : 'Die Anmeldung ist abgelaufen.'} Ein Klick auf «Jetzt abgleichen» bestätigt sie.</p>
        {/if}

        <div class="chips" role="group" aria-label={`Was in ${provider.label} erscheint`}>
          {#each INCLUDE as opt (opt.key)}
            <label class="chip" class:on={link.include[opt.key]}>
              <input type="checkbox" checked={link.include[opt.key]} on:change={(e) => setInclude(pid, { [opt.key]: e.currentTarget.checked })} />
              {#if link.include[opt.key]}<Icon name="check" size={13} stroke={2.4} />{/if}
              {opt.label}
            </label>
          {/each}
        </div>

        <div class="reminders">
          <p class="r-head"><Icon name="bell" size={14} /> Erinnerung in {provider.label}</p>
          {#each INCLUDE.filter((o) => link.include[o.key]) as opt (opt.key)}
            <label class="r-row">
              <span>{opt.label}</span>
              <select class="select" value={String(link.reminders?.[opt.key] ?? 'default')} on:change={(e) => changeReminder(pid, opt.key, e.currentTarget.value)}>
                {#each mirrorReminderOptions(opt.key) as o (o.value)}<option value={String(o.value)}>{o.label}</option>{/each}
              </select>
            </label>
          {/each}
        </div>

        {#if pid === 'google'}
          <details class="cals">
            <summary>Welche Kalender in Study Hub erscheinen</summary>
            <CalendarToggles />
            {#if !$calendarBusy?.calendars?.google?.length}<p class="body-text">Erscheint nach dem nächsten Abgleich.</p>{/if}
          </details>
        {/if}

        <div class="actions">
          <button class="btn btn-sm" type="button" disabled={busy[pid] || $calendarSyncing[pid]} on:click={() => run(pid, () => syncProvider(pid, getState, { interactive: true }), summary)}>
            <Icon name="refresh" size={14} /> Jetzt abgleichen
          </button>
          {#if confirmRemove === pid}
            <span class="confirm">Einträge im Kalender «Study Hub» löschen?</span>
            <button class="btn btn-sm danger" type="button" disabled={busy[pid]} on:click={() => { confirmRemove = null; run(pid, () => disconnect(pid, { removeEvents: true }), 'Getrennt, Einträge entfernt'); }}>Löschen und trennen</button>
            <button class="btn btn-sm btn-ghost" type="button" on:click={() => (confirmRemove = null)}>Abbrechen</button>
          {:else}
            <button class="btn btn-sm btn-ghost" type="button" disabled={busy[pid]} on:click={() => run(pid, () => disconnect(pid), `${provider.label} getrennt; die Einträge bleiben dort`)}>Trennen</button>
            <button class="btn btn-sm btn-ghost danger-text" type="button" disabled={busy[pid]} on:click={() => (confirmRemove = pid)}>Einträge löschen …</button>
          {/if}
        </div>
      {/if}
    </article>
  {/each}
</div>
<p class="foot">Study Hub schreibt nur in seinen eigenen Kalender «Study Hub». Verschiebst oder löschst du dort einen Eintrag, übernimmt Study Hub das beim nächsten Abgleich; deine anderen Termine bleiben unberührt. Was beim Verbinden mit deinen Kalenderdaten passiert, steht im <a href="/datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>.</p>

<style>
  .providers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: var(--space-3);
  }
  .provider {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: var(--space-4);
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
  }
  .provider.connected {
    border-color: var(--rule-strong);
    background: var(--surface);
  }
  .p-head {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .mark {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-medium);
    background: #fff;
    box-shadow: 0 0 0 1px var(--rule);
  }
  .p-title {
    flex: 1;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: var(--text-base);
    font-weight: 500;
  }
  .p-title p {
    margin: 1px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
    white-space: nowrap;
  }
  .status i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
  .status.ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .status.wait,
  .status.busy {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .status.busy i {
    animation: pulse 1s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .status.busy i {
      animation: none;
    }
  }
  .status.err {
    background: var(--danger-soft);
    color: var(--danger);
  }
  @keyframes pulse {
    50% {
      opacity: 0.3;
    }
  }
  .body-text,
  .foot {
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
    line-height: 1.5;
  }
  .foot {
    margin-top: var(--space-3);
  }
  .reminders {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .r-head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .r-row {
    display: grid;
    grid-template-columns: 90px 1fr;
    align-items: center;
    gap: 8px;
    font-size: var(--text-sm);
  }
  .cals summary {
    display: inline-flex;
    align-items: center;
    padding: 4px 6px;
    margin-left: -6px;
    border-radius: 6px;
    cursor: pointer;
    font-size: var(--text-sm);
    color: var(--ink-2);
    transition: color var(--motion-quick), background-color var(--motion-quick);
  }
  .cals summary:hover {
    color: var(--ink);
    background: var(--surface-2);
  }
  .foot a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .tech summary {
    display: inline-flex;
    align-items: center;
    padding: 2px 6px;
    margin-left: -6px;
    border-radius: 6px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    cursor: pointer;
    transition: color var(--motion-quick), background-color var(--motion-quick);
  }
  .tech summary:hover {
    color: var(--ink);
    background: var(--surface-2);
  }
  .tech p {
    margin: 6px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .what {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .what li {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    line-height: 1.4;
  }
  .what :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--ink-3);
  }
  .connect {
    align-self: flex-start;
  }
  .facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    margin: 0;
  }
  .facts div {
    padding: 8px 10px;
    border-radius: var(--radius-1, 8px);
    background: var(--surface-2);
  }
  dt {
    color: var(--ink-3);
    font-size: 11px;
    font-weight: 600;
  }
  dd {
    margin: 2px 0 0;
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .note {
    display: flex;
    gap: 6px;
    align-items: flex-start;
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-1, 8px);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: var(--text-xs);
    line-height: 1.45;
  }
  .note.err {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 30px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    user-select: none;
    transition: background-color var(--motion-quick), border-color var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .chip:hover {
    background: var(--surface-2);
    border-color: var(--rule-strong);
    color: var(--ink);
  }
  .chip:active {
    transform: scale(0.97);
  }
  .chip.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .chip input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .chip:focus-within {
    outline: 2px solid var(--focus, var(--accent));
    outline-offset: 2px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-top: 10px;
    border-top: 1px solid var(--rule);
  }
  .confirm {
    flex-basis: 100%;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .btn.danger:not([disabled]) {
    background: var(--danger);
    border-color: var(--danger);
    color: var(--accent-ink);
  }
  .btn.danger:not([disabled]):hover {
    background: color-mix(in srgb, var(--danger) 88%, var(--ink));
    border-color: transparent;
  }
  .btn.danger-text:not([disabled]) {
    color: var(--danger);
  }
  .btn-ghost.danger-text:not([disabled]):hover {
    background: var(--danger-soft);
    color: var(--danger);
  }
  code {
    font-size: 11px;
  }
  @media (max-width: 520px) {
    .facts {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
