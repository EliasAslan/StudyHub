<script>
  /**
   * "Was ist neu": the website's and the desktop app's changelog, one tab
   * each. Used by the website's settings and the desktop app's settings.
   */
  import { WEB_CHANGELOG, APP_CHANGELOG, WEB_VERSION } from '../data/changelogs.js';
  import { compareVersions } from '../data/changelog.js';

  /** Which tab opens first: 'web' or 'app'. */
  export let initial = 'web';
  /** The installed desktop app version, when shown inside the app. */
  export let appVersion = '';
  /** Opens a link; the desktop app passes its own (system browser). */
  export let openLink = (url) => window.open(url, '_blank', 'noopener');

  const SHOWN = 3;
  const RELEASES = 'https://github.com/EliasAslan/StudyHub/releases';
  const APP_VERSION = APP_CHANGELOG[0]?.version || '';

  let tab = initial === 'app' ? 'app' : 'web';
  let showAll = false;

  $: list = tab === 'web' ? WEB_CHANGELOG : APP_CHANGELOG;
  $: visible = showAll ? list : list.slice(0, SHOWN);

  function badge(version) {
    if (tab === 'web') return version === WEB_VERSION ? { tone: 'now', text: 'aktuell' } : null;
    if (!appVersion) return version === APP_VERSION ? { tone: 'now', text: 'neueste' } : null;
    if (version === appVersion) return { tone: 'now', text: 'installiert' };
    if (compareVersions(version, appVersion) > 0) return { tone: 'new', text: 'neu verfügbar' };
    return null;
  }

  function pick(next) {
    tab = next;
    showAll = false;
  }
</script>

<div class="changelog">
  <div class="head">
    <div class="tabs" role="tablist" aria-label="Changelog">
      <button type="button" role="tab" aria-selected={tab === 'web'} class:on={tab === 'web'} on:click={() => pick('web')}>
        Webseite <span class="v">{WEB_VERSION}</span>
      </button>
      <button type="button" role="tab" aria-selected={tab === 'app'} class:on={tab === 'app'} on:click={() => pick('app')}>
        Desktop-App <span class="v">{appVersion || APP_VERSION}</span>
      </button>
    </div>
    <button class="btn btn-xs btn-ghost" type="button" on:click={() => openLink(RELEASES)}>Auf GitHub</button>
  </div>

  <ol class="versions">
    {#each visible as v (v.version)}
      {@const b = badge(v.version)}
      <li class="version">
        <div class="v-head">
          <h3>Version {v.version}</h3>
          {#if v.date}<span class="date">{v.date}</span>{/if}
          {#if b}<span class="badge {b.tone}">{b.text}</span>{/if}
        </div>
        <ul>
          {#each v.items as parts, i (i)}
            <li>{#each parts as p, j (j)}{#if p.bold}<strong>{p.text}</strong>{:else if p.code}<code>{p.text}</code>{:else}{p.text}{/if}{/each}</li>
          {/each}
        </ul>
      </li>
    {/each}
  </ol>

  {#if list.length > SHOWN}
    <button class="btn btn-xs btn-ghost more" type="button" on:click={() => (showAll = !showAll)}>
      {showAll ? 'Weniger anzeigen' : `Ältere Versionen (${list.length - SHOWN})`}
    </button>
  {/if}
</div>

<style>
  .changelog {
    display: flex;
    flex-direction: column;
    gap: var(--space-3, 12px);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .tabs {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface-2);
  }
  .tabs button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm, 13px);
    font-weight: 500;
    cursor: pointer;
    transition: color var(--motion-quick), background-color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .tabs button:hover:not(.on) {
    color: var(--ink);
  }
  .tabs button:active {
    transform: scale(0.97);
  }
  .tabs button.on {
    background: var(--seg-thumb);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
  }
  .v {
    color: var(--ink-3);
    font-size: var(--text-xs, 12px);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .more {
    align-self: flex-start;
  }
  .versions {
    display: flex;
    flex-direction: column;
    gap: var(--space-3, 12px);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .version {
    padding: 12px 14px;
    border: 1px solid var(--rule);
    border-radius: 12px;
  }
  .v-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    margin-bottom: 6px;
  }
  h3 {
    margin: 0;
    color: var(--ink);
    font-size: var(--text-sm, 14px);
    font-weight: 650;
  }
  .date {
    color: var(--ink-3);
    font-size: var(--text-xs, 12px);
    font-variant-numeric: tabular-nums;
  }
  .badge {
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 650;
  }
  .badge.now {
    background: var(--ok-soft, rgb(52 168 83 / 0.15));
    color: var(--ok, #2e8b57);
  }
  .badge.new {
    background: var(--accent-soft, rgb(66 133 244 / 0.15));
    color: var(--accent);
  }
  .version ul {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding-left: 18px;
    list-style: disc;
    color: var(--ink-2);
    font-size: var(--text-sm, 13px);
    line-height: 1.5;
  }
  .version ul li::marker {
    color: var(--ink-3);
  }
  strong {
    color: var(--ink);
    font-weight: 650;
  }
  code {
    padding: 0 4px;
    border-radius: 4px;
    background: var(--surface-2);
    font-size: 0.92em;
  }
  .tabs button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
