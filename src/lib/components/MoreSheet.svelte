<script>
  /**
   * M2: Quick-Metrics Hub for Phone Mode "Mehr".
   * Top 2x2 live metric tiles for core non-dock study tools, clean hairline
   * utility rows below, and a thumb-reach footer pairing the Workspace switch
   * with Einstellungen.
   */
  import { onMount, onDestroy, tick as svelteTick } from 'svelte';
  import { appState, updateSettings } from '../stores/app.js';
  import { aiReady } from '../stores/ai.js';
  import { route, navigate } from '../router.js';
  import { syncProblem } from '../stores/ui.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey } from '../data/dates.js';
  import { formatMinutes } from '../data/planning.js';
  import { subscribePomodoro, STATUS, remainingMs } from '../services/pomodoroEngine.js';
  import { formatClock } from '../services/pomodoro.js';
  import { animateEntrance } from '../services/motion.js';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  export let open = false;
  export let onClose = () => {};

  let timer = null;
  let tick = Date.now();
  let hubEl = null;
  let cleanupMotion = () => {};

  function syncOpenMotion(isOpen) {
    if (!isOpen) return;
    svelteTick().then(() => {
      if (!open || !hubEl) return;
      cleanupMotion();
      cleanupMotion = animateEntrance(hubEl, ['.hub-tile', '.utility-row'], { leadY: 8, supportY: 6 });
    });
  }

  $: syncOpenMotion(open);

  onDestroy(() => cleanupMotion());

  onMount(() =>
    subscribePomodoro(({ state }) => {
      timer = state;
      tick = Date.now();
    }),
  );

  $: today = todayKey(new Date($clockNow));
  $: programs = $appState.programs || [];
  $: currentProgramId = $appState.settings.currentProgramId || programs[0]?.id;
  $: currentProgramIndex = Math.max(0, programs.findIndex((p) => p.id === currentProgramId));

  $: upcomingExams = ($appState.exams || []).filter((e) => e.date >= today).length;
  $: notesCount = ($appState.notes || []).length;
  $: modulesCount = ($appState.modules || []).filter((m) => !currentProgramId || m.programId === currentProgramId).length;
  $: linksCount = ($appState.links || []).length;
  $: focusedTodayMin = Number($appState.focusLog?.[today]) || 0;
  $: timerRunning = !!timer && (timer.status === STATUS.running || timer.status === STATUS.paused);
  $: focusMetric = timerRunning
    ? formatClock(remainingMs(timer, tick))
    : focusedTodayMin > 0
      ? `${formatMinutes(focusedTodayMin)} heute`
      : 'Bereit';

  $: tiles = [
    {
      href: '#/exams',
      label: 'Prüfungen',
      icon: 'exams',
      routes: ['exams'],
      metric: upcomingExams ? `${upcomingExams} anstehend` : 'Keine geplant',
      accent: upcomingExams > 0,
    },
    {
      href: '#/notes',
      label: 'Notizen',
      icon: 'notes',
      routes: ['notes', 'note'],
      metric: notesCount ? `${notesCount} ${notesCount === 1 ? 'Notiz' : 'Notizen'}` : 'Noch leer',
      accent: false,
    },
    {
      href: '#/focus',
      label: 'Fokus',
      icon: 'focus',
      routes: ['focus'],
      metric: focusMetric,
      live: timerRunning,
      accent: timerRunning,
    },
    {
      href: '#/modules',
      label: 'Module',
      icon: 'modules',
      routes: ['modules', 'module'],
      metric: modulesCount ? `${modulesCount} aktiv` : 'Noch keine',
      accent: false,
    },
  ];

  $: utilityPlaces = [
    {
      href: '#/links',
      label: 'Links',
      subtitle: linksCount ? `${linksCount} ${linksCount === 1 ? 'Link' : 'Links'} griffbereit` : 'Teams, OneNote & Websites',
      icon: 'links',
      routes: ['links'],
    },
    ...($aiReady
      ? [{ href: '#/assistant', label: 'Assistent', subtitle: 'Fragen zu Stoff & Planung', icon: 'sparkle', routes: ['assistant'] }]
      : []),
  ];

  function switchProgram(id) {
    if (id === currentProgramId) return;
    updateSettings({ currentProgramId: id });
    if ($route.name === 'module') {
      navigate('/modules');
      onClose();
    }
  }
</script>

<Sheet {open} title="Mehr" on:close={onClose}>
  <nav class="hub" aria-label="Weitere Bereiche" bind:this={hubEl}>
    <div class="hub-grid">
      {#each tiles as tile (tile.href)}
        <a
          class="hub-tile"
          href={tile.href}
          aria-current={tile.routes.includes($route.name) ? 'page' : undefined}
          on:click={onClose}
        >
          <span class="tile-top">
            <span class="tile-icon"><Icon name={tile.icon} size={18} /></span>
            {#if tile.live}<span class="tile-live" aria-hidden="true"></span>{/if}
          </span>
          <span class="tile-label">{tile.label}</span>
          <span class="tile-metric mono" class:accent={tile.accent}>{tile.metric}</span>
        </a>
      {/each}
    </div>

    <ul class="utility-list">
      {#each utilityPlaces as place (place.href)}
        <li>
          <a
            class="utility-row"
            href={place.href}
            aria-current={place.routes.includes($route.name) ? 'page' : undefined}
            on:click={onClose}
          >
            <span class="u-icon"><Icon name={place.icon} size={17} /></span>
            <span class="u-copy">
              <span class="u-title">{place.label}</span>
              <small>{place.subtitle}</small>
            </span>
            <span class="u-chev" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  {#if $syncProblem}
    <a class="sync" href="#/settings/data" on:click={onClose}>
      <span class="dot" aria-hidden="true"></span>
      <span>Sync-Fehler: {$syncProblem.title || 'Bitte prüfen'}</span>
    </a>
  {/if}

  <div class="hub-footer">
    {#if programs.length > 1}
      <div class="programs" role="group" aria-label="Workspace">
        <div
          class="programs-track"
          style:--prog-cols={programs.length}
          style:--prog-index={currentProgramIndex}
        >
          <span class="programs-thumb" aria-hidden="true"></span>
          {#each programs as program (program.id)}
            <button
              type="button"
              class:active={program.id === currentProgramId}
              aria-pressed={program.id === currentProgramId}
              on:click={() => switchProgram(program.id)}
            >
              <i style:background={program.accent} aria-hidden="true"></i>
              <span>{program.name}</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <a
      class="settings-btn"
      class:full={programs.length <= 1}
      href="#/settings"
      aria-current={['settings', 'widget', 'desktop'].includes($route.name) ? 'page' : undefined}
      on:click={onClose}
    >
      <Icon name="settings" size={17} />
      <span>Einstellungen</span>
    </a>
  </div>
</Sheet>

<style>
  .hub {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .hub-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .hub-tile {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-height: 84px;
    padding: 12px;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-card);
    background: var(--glass-surface);
    box-shadow: var(--glass-highlight);
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), transform 110ms var(--ease-out);
  }
  .hub-tile:active {
    background: var(--surface-2);
    transform: scale(0.965);
  }
  @media (hover: hover) and (pointer: fine) {
    .hub-tile:hover {
      background: var(--surface-2);
      border-color: var(--rule-strong);
    }
  }
  .hub-tile[aria-current='page'] {
    border-color: color-mix(in srgb, var(--accent) 28%, var(--glass-border));
    background: var(--accent-soft);
  }
  .tile-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
  }
  .tile-icon {
    display: grid;
    place-items: center;
    color: var(--ink-2);
  }
  .hub-tile[aria-current='page'] .tile-icon {
    color: var(--accent-strong);
  }
  .tile-live {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ok);
  }
  .tile-label {
    font-size: var(--text-sm);
    font-weight: 600;
    line-height: 1.2;
  }
  .hub-tile[aria-current='page'] .tile-label {
    color: var(--accent-strong);
  }
  .tile-metric {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .tile-metric.accent {
    color: var(--accent-strong);
  }

  .utility-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--rule-soft);
  }
  .utility-list li {
    position: relative;
  }
  .utility-list li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 44px;
    right: 4px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .utility-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 6px 4px;
    border-radius: var(--radius-control);
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .utility-row:active {
    background: var(--surface-sunken);
    transform: scale(0.985);
  }
  @media (hover: hover) and (pointer: fine) {
    .utility-row:hover {
      background: var(--surface-sunken);
    }
  }
  .u-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-inner);
    background: var(--surface-sunken);
    color: var(--ink-2);
  }
  .utility-row[aria-current='page'] .u-icon {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .u-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .u-title {
    font-size: var(--text-sm);
    font-weight: 550;
  }
  .utility-row[aria-current='page'] .u-title {
    color: var(--accent-strong);
  }
  .u-copy small {
    overflow: hidden;
    color: var(--ink-3);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .u-chev {
    display: grid;
    place-items: center;
    color: var(--ink-3);
    flex: none;
  }

  .sync {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    margin-top: 8px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--warn-soft);
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: none;
    transition: transform 110ms var(--ease-out);
  }
  .sync:active {
    transform: scale(0.985);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--warn);
    flex: none;
  }

  .hub-footer {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--rule-soft);
  }
  .programs {
    flex: 1;
    min-width: 0;
    padding: 3px;
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    box-shadow: inset 0 1px 2px rgb(20 19 17 / 0.04), 0 0 0 1px var(--glass-border);
  }
  .programs-track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--prog-cols, 2), minmax(0, 1fr));
  }
  .programs-thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: calc(100% / var(--prog-cols, 2));
    border-radius: var(--radius-chip);
    background: var(--surface);
    box-shadow: var(--glass-highlight), 0 1px 3px rgb(20 19 17 / 0.08), 0 0 0 0.5px var(--rule);
    transform: translate3d(calc(var(--prog-index, 0) * 100%), 0, 0);
    transition: transform 240ms var(--ease-out);
    pointer-events: none;
  }
  :global([data-theme='dark']) .programs-thumb {
    background: var(--seg-thumb);
  }
  .programs button {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--radius-chip);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 160ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .programs button:active {
    transform: scale(0.965);
  }
  @media (hover: hover) and (pointer: fine) {
    .programs button:hover:not(.active) {
      color: var(--ink);
    }
  }
  .programs button.active {
    color: var(--ink);
    font-weight: 600;
  }
  .programs i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: none;
  }
  .settings-btn {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 50px;
    padding: 0 14px;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-control);
    background: var(--glass-surface);
    box-shadow: var(--glass-highlight);
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 110ms var(--ease-out);
  }
  .settings-btn.full {
    flex: 1;
  }
  .settings-btn[aria-current='page'] {
    border-color: transparent;
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .settings-btn:active {
    background: var(--surface-sunken);
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .settings-btn:hover {
      background: var(--surface-sunken);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .hub-tile,
    .utility-row,
    .sync,
    .programs-thumb,
    .programs button,
    .settings-btn {
      transition: none;
    }
  }
</style>
