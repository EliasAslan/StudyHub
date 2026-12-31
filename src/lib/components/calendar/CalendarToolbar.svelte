<script>
  import { createEventDispatcher } from 'svelte';
  import Icon from '../Icon.svelte';
  import CalendarSyncChip from '../CalendarSyncChip.svelte';

  export let views = [];
  export let view = 'week';
  export let periodLabel = '';
  export let periodMeta = '';
  export let prevLabel = 'Zurück';
  export let nextLabel = 'Weiter';
  export let isAwayFromToday = false;
  export let zoom = 1;
  export let zoomMin = 1;
  export let zoomMax = 3;
  export let sideAvailable = true;
  export let sideOpen = false;
  export let menuOpen = false;
  export let fullDay = false;

  const dispatch = createEventDispatcher();

  $: activeIndex = Math.max(0, views.findIndex((v) => v.id === view));
  $: showZoom = view === 'day' || view === 'week';
</script>

<header class="cal-bar">
  <div class="bar-left">
    <button
      class="today-btn"
      class:away={isAwayFromToday}
      type="button"
      on:click={() => dispatch('today')}
    >
      Heute
    </button>
    {#if view !== 'agenda'}
      <div class="nav-pair" role="group" aria-label="Zeitraum wechseln">
        <button
          class="nav-btn"
          type="button"
          aria-label={prevLabel}
          title={prevLabel}
          on:click={() => dispatch('shift', -1)}
        >
          <Icon name="chevronLeft" size={16} />
        </button>
        <button
          class="nav-btn"
          type="button"
          aria-label={nextLabel}
          title={nextLabel}
          on:click={() => dispatch('shift', 1)}
        >
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    {/if}
    <h2 class="period" aria-live="polite">
      <span class="period-main">{periodLabel}</span>{#if periodMeta} <span class="kw">{periodMeta}</span>{/if}
    </h2>
  </div>

  <div class="bar-right">
    <div
      class="segmented views"
      role="group"
      aria-label="Ansicht"
      style={`--count:${views.length};--idx:${activeIndex};`}
    >
      <span class="seg-thumb" aria-hidden="true"></span>
      {#each views as v (v.id)}
        <button
          class="seg"
          class:active={view === v.id}
          type="button"
          aria-pressed={view === v.id}
          on:click={() => dispatch('view', v.id)}
        >
          {v.label}
        </button>
      {/each}
    </div>

    {#if showZoom}
      <div class="density-cluster" class:engaged={fullDay || Math.abs(zoom - 1) > 0.01}>
        <button
          class="density-btn full-day"
          class:active={fullDay}
          type="button"
          aria-label={fullDay ? '24 h, Nur meine Zeiten zeigen' : '24 h, Ganzen Tag zeigen'}
          title={fullDay ? 'Nur meine Zeiten zeigen' : 'Ganzen Tag zeigen (00–24 Uhr)'}
          on:click={() => dispatch('fullDay')}
        >24 h</button>
        <span class="density-sep" aria-hidden="true"></span>
        <div class="zoom" role="group" aria-label="Zeitachse zoomen">
          <button
            class="z-btn"
            type="button"
            aria-label="Verkleinern"
            title="Verkleinern (−)"
            disabled={zoom <= zoomMin}
            on:click={() => dispatch('zoom', -1)}
          >
            <Icon name="minus" size={13} />
          </button>
          <button
            class="zoom-val mono"
            type="button"
            title="Auf den Schultag einpassen"
            aria-label={`Zoom ${Math.round(zoom * 100)} %, zurücksetzen`}
            on:click={() => dispatch('zoomReset')}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            class="z-btn"
            type="button"
            aria-label="Vergrössern"
            title="Vergrössern (+)"
            disabled={zoom >= zoomMax}
            on:click={() => dispatch('zoom', 1)}
          >
            <Icon name="plus" size={13} />
          </button>
        </div>
      </div>
    {/if}

    {#if !sideOpen}
      <span class="sync-slot"><CalendarSyncChip /></span>
    {/if}

    {#if sideAvailable}
      <button
        class="tool-btn side-toggle"
        class:active={sideOpen}
        type="button"
        aria-pressed={sideOpen}
        aria-label="Seitenleiste zeigen"
        title={sideOpen ? 'Seitenleiste ausblenden' : 'Seitenleiste zeigen'}
        on:click={() => dispatch('toggleSide')}
      >
        <Icon name="sidebar" size={16} />
      </button>
    {/if}

    <div class="add-menu">
      <button
        class="add-btn"
        type="button"
        aria-label="Eintrag erfassen"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        on:click={() => dispatch('toggleMenu')}
      >
        <Icon name="plus" size={14} stroke={2.1} />
        <span>Erfassen</span>
      </button>
      {#if menuOpen}
        <div class="menu" role="menu">
          <button role="menuitem" type="button" on:click={() => dispatch('add', 'event')}>
            <Icon name="calendar" size={15} /> Termin
          </button>
          <button role="menuitem" type="button" on:click={() => dispatch('add', 'session')}>
            <Icon name="plan" size={15} /> Lernzeit planen
          </button>
          <button role="menuitem" type="button" on:click={() => dispatch('add', 'homework')}>
            <Icon name="homework" size={15} /> Hausaufgabe
          </button>
          <button role="menuitem" type="button" on:click={() => dispatch('add', 'exam')}>
            <Icon name="exams" size={15} /> Prüfung
          </button>
        </div>
      {/if}
    </div>
  </div>
</header>

<style>
  .cal-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 52px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--rule);
    background: var(--frame);
    flex: none;
  }
  .bar-left,
  .bar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .bar-left {
    flex: 1 1 auto;
  }
  .bar-right {
    flex: none;
  }
  .nav-pair {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }
  .nav-btn,
  .tool-btn,
  .z-btn {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .nav-btn:active,
  .tool-btn:active,
  .z-btn:active:not(:disabled),
  .density-btn:active,
  .zoom-val:active,
  .today-btn:active,
  .add-btn:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .nav-btn:hover,
    .tool-btn:hover,
    .z-btn:hover:not(:disabled) {
      background: var(--surface-2);
      color: var(--ink);
    }
    .today-btn:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
    .add-btn:hover {
      background: var(--accent-strong);
    }
  }
  .tool-btn.active {
    color: var(--accent-strong);
    background: var(--accent-soft);
  }
  .today-btn {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), border-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .today-btn.away {
    border-color: color-mix(in srgb, var(--accent) 36%, var(--rule));
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .period {
    margin: 0 0 0 6px;
    font-family: var(--font-display);
    font-size: 1.0625rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: var(--ink);
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .period .kw {
    margin-left: 6px;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 400;
    color: var(--ink-3);
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
  }

  /* Segmented control with compositor-only sliding thumb */
  .segmented.views {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--count, 4), minmax(0, 1fr));
    padding: 2px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--rule-soft);
    flex: none;
  }
  .seg-thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: calc((100% - 4px) / var(--count, 4));
    border-radius: 6px;
    background: var(--seg-thumb);
    box-shadow: var(--card-shadow);
    transform: translateX(calc(var(--idx, 0) * 100%));
    transition: transform 180ms var(--ease-out);
    pointer-events: none;
  }
  .seg {
    position: relative;
    z-index: 1;
    height: 24px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: color 140ms var(--ease-out);
  }
  .seg.active {
    color: var(--ink);
    font-weight: 600;
  }

  /* Quiet, recessed density cluster (24 h + zoom) */
  .density-cluster {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 28px;
    padding: 0 3px;
    border-radius: 7px;
    opacity: 0.72;
    transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .density-cluster.engaged,
  .density-cluster:focus-within {
    opacity: 1;
    background: var(--surface-2);
  }
  .density-btn {
    height: 22px;
    padding: 0 7px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: 0.72rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .density-btn.active {
    color: var(--accent-strong);
    background: var(--accent-soft);
    font-weight: 600;
  }
  .density-sep {
    width: 1px;
    height: 12px;
    margin: 0 2px;
    background: var(--rule);
    flex: none;
  }
  .zoom {
    display: inline-flex;
    align-items: center;
  }
  @media (hover: hover) and (pointer: fine) {
    .density-cluster:hover {
      opacity: 1;
      background: var(--surface-2);
    }
    .density-btn:hover,
    .zoom-val:hover {
      background: var(--surface);
      color: var(--ink);
    }
  }
  .z-btn {
    width: 22px;
    height: 22px;
    border-radius: 5px;
    color: var(--ink-3);
  }
  .z-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .zoom-val {
    min-width: 36px;
    height: 22px;
    padding: 0 4px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-3);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .density-cluster.engaged .zoom-val {
    color: var(--ink-2);
  }
  .density-btn:focus-visible,
  .zoom-val:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  /* Primary capture button */
  .add-menu {
    position: relative;
  }
  .add-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 11px 0 9px;
    border: 0;
    border-radius: 7px;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 40;
    display: flex;
    flex-direction: column;
    min-width: 196px;
    padding: 4px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    box-shadow: var(--shadow-2);
    transform-origin: top right;
    animation: cal-menu-in 120ms var(--ease-out);
  }
  @keyframes cal-menu-in {
    from {
      opacity: 0;
      transform: translateY(-3px) scale(0.97);
    }
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out);
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: var(--surface-2);
    outline: none;
  }

  .nav-btn:focus-visible,
  .tool-btn:focus-visible,
  .z-btn:focus-visible,
  .today-btn:focus-visible,
  .seg:focus-visible,
  .add-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  @media (prefers-reduced-motion: reduce) {
    .seg-thumb,
    .menu {
      transition: none;
      animation: none;
    }
  }
  @media (max-width: 1180px) {
    .cal-bar {
      padding: 8px 12px;
      gap: 8px;
    }
    .period {
      font-size: 0.9375rem;
    }
    .period .kw {
      display: none;
    }
    .sync-slot {
      display: none;
    }
    .add-btn span {
      display: none;
    }
    .add-btn {
      width: 28px;
      padding: 0;
      justify-content: center;
    }
  }
  @media (max-width: 1020px) {
    .zoom,
    .density-sep {
      display: none;
    }
  }
  /* A very narrow desktop window: the controls wrap instead of leaving the page. */
  @media (max-width: 420px) {
    .cal-bar {
      flex-wrap: wrap;
      padding: 8px;
    }
    .bar-right {
      gap: 4px;
    }
  }
</style>
