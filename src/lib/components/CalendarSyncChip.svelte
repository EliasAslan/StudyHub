<script>
  /**
   * Kalender page header: how the link to Google / Outlook stands, with one
   * click to sync now, or a quiet way to connect when nothing is linked.
   */
  import { getState } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { navigate } from '../router.js';
  import { toast } from '../stores/toast.js';
  import { PROVIDERS, calendarLinks, calendarSyncing, syncAll, connectedProviders } from '../services/calendarSync/index.js';
  import Icon from './Icon.svelte';

  $: connected = connectedProviders($calendarLinks);
  $: syncing = connected.some((p) => $calendarSyncing[p]);
  $: problem = connected.find((p) => $calendarLinks[p].lastError);
  $: confirm = connected.some((p) => $calendarLinks[p].needsConfirm);
  $: waiting = confirm || connected.some((p) => $calendarLinks[p].pending);
  $: last = Math.max(0, ...connected.map((p) => $calendarLinks[p].lastPushAt || 0));
  $: names = connected.map((p) => (p === 'google' ? 'Google' : PROVIDERS[p].label)).join(' + ');
  $: tone = syncing ? 'busy' : problem ? 'err' : waiting ? 'wait' : 'ok';
  $: detail = syncing
    ? 'gleicht ab …'
    : problem
      ? 'Problem beim Abgleich'
      : confirm
        ? 'zum Abgleichen kurz bestätigen'
        : waiting
          ? 'Abgleich ausstehend'
          : ago(last, $clockNow);

  function ago(ms, now) {
    if (!ms) return 'noch nicht abgeglichen';
    const min = Math.round((now - ms) / 60000);
    if (min < 1) return 'gerade abgeglichen';
    if (min < 60) return `vor ${min} Min abgeglichen`;
    if (min < 24 * 60) return `vor ${Math.round(min / 60)} Std abgeglichen`;
    return 'länger nicht abgeglichen';
  }

  function openSettings() {
    navigate('/settings/schedule');
    setTimeout(() => document.getElementById('settings-calendars')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
  }

  async function syncNow() {
    const results = await syncAll(getState, { interactive: true });
    const failed = Object.values(results).find((r) => r?.error || r?.needsAuth);
    toast(failed ? failed.error || 'Bitte in den Einstellungen erneut verbinden.' : 'Kalender abgeglichen');
  }
</script>

{#if connected.length}
  <div class="sync {tone}" role="status">
    <button class="state" type="button" on:click={openSettings} title="Kalender-Verbindungen öffnen">
      <i aria-hidden="true"></i>
      <span class="names">{names}</span>
      <span class="detail">{detail}</span>
    </button>
    <button class="refresh" type="button" on:click={syncNow} disabled={syncing} aria-label="Jetzt abgleichen" title="Jetzt abgleichen">
      <Icon name="refresh" size={15} />
    </button>
  </div>
{:else}
  <button class="btn btn-ghost connect" type="button" on:click={openSettings} title="Google Kalender oder Outlook verbinden">
    <Icon name="links" size={15} /> Kalender verbinden
  </button>
{/if}

<style>
  .sync {
    display: inline-flex;
    align-items: stretch;
    border: 1px solid var(--rule);
    border-radius: 999px;
    background: var(--surface);
    overflow: hidden;
  }
  .state {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .state:hover,
  .refresh:hover:not(:disabled) {
    background: var(--surface-2);
  }
  .state i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
  }
  .wait .state i,
  .busy .state i {
    background: var(--warn);
  }
  .busy .state i {
    animation: pulse 1s ease-in-out infinite;
  }
  .err .state i {
    background: var(--danger);
  }
  .names {
    font-weight: 650;
  }
  .detail {
    color: var(--ink-3);
  }
  .err .detail {
    color: var(--danger);
  }
  .refresh {
    display: grid;
    place-items: center;
    width: 34px;
    border: 0;
    border-left: 1px solid var(--rule);
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
  }
  .busy .refresh :global(svg) {
    animation: spin 1s linear infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.3;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 720px) {
    .detail {
      display: none;
    }
  }
</style>
