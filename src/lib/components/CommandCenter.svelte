<script>
  /**
   * Phone mode quick-capture sheet, opened by the dock's central '+' button.
   * Focused on one job: creating things fast without duplicating Search or Today.
   * When a Focus timer is actively running, a single compact pill surfaces it.
   */
  import { onMount } from 'svelte';
  import { navigate } from '../router.js';
  import { subscribePomodoro, STATUS, remainingMs } from '../services/pomodoroEngine.js';
  import { formatClock } from '../services/pomodoro.js';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  export let open = false;
  export let onClose = () => {};
  export let onCapture = () => {};
  export let onPlan = () => {};

  const PRIMARY = [
    { id: 'homework', label: 'Hausaufgabe', hint: 'Mit Datum & Modul', icon: 'homework' },
    { id: 'plan', label: 'Lernzeit', hint: 'Block im Plan', icon: 'plan' },
    { id: 'note', label: 'Notiz', hint: 'Kurz festhalten', icon: 'notes' },
    { id: 'exam', label: 'Prüfung', hint: 'Termin & Stoff', icon: 'exams' },
  ];

  const SECONDARY = [
    { id: 'photo', label: 'Foto', icon: 'photo' },
    { id: 'link', label: 'Link', icon: 'links' },
    { id: 'module', label: 'Modul', icon: 'modules' },
  ];

  let timer = null;
  let tick = Date.now();

  onMount(() =>
    subscribePomodoro(({ state }) => {
      timer = state;
      tick = Date.now();
    }),
  );

  $: timerActive = !!timer && (timer.status === STATUS.running || timer.status === STATUS.paused);
  $: clock = timerActive ? formatClock(remainingMs(timer, tick)) : '';

  function run(id) {
    onClose();
    if (id === 'plan') onPlan();
    else onCapture(id);
  }

  function openFocus() {
    onClose();
    navigate('/focus');
  }
</script>

<Sheet {open} title="Neu erfassen" on:close={onClose}>
  <div class="capture">
    {#if timerActive}
      <button class="live-timer" type="button" on:click={openFocus}>
        <span class="live-dot" aria-hidden="true"></span>
        <span class="live-copy">
          <strong>{timer.status === STATUS.paused ? 'Fokus pausiert' : 'Fokus läuft'}</strong>
          <span class="mono">{clock}</span>
        </span>
        <span class="live-open">Öffnen</span>
      </button>
    {/if}

    <div class="primary-list" role="group" aria-label="Schnell erfassen">
      {#each PRIMARY as action, i (action.id)}
        <button
          class="capture-row"
          type="button"
          data-autofocus={i === 0 ? '' : undefined}
          on:click={() => run(action.id)}
        >
          <span class="row-icon"><Icon name={action.icon} size={19} /></span>
          <span class="row-copy">
            <span class="row-label">{action.label}</span>
            <span class="row-hint">{action.hint}</span>
          </span>
          <span class="row-chev" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>
        </button>
      {/each}
    </div>

    <div class="secondary-row" role="group" aria-label="Weitere Einträge">
      {#each SECONDARY as action (action.id)}
        <button class="secondary-btn" type="button" on:click={() => run(action.id)}>
          <Icon name={action.icon} size={16} />
          <span>{action.label}</span>
        </button>
      {/each}
    </div>
  </div>
</Sheet>

<style>
  .capture {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-bottom: 4px;
  }

  .live-timer {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 8px 12px;
    border: 0;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font: inherit;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 120ms var(--ease-out);
  }
  .live-timer:active {
    transform: scale(0.98);
  }
  .live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
    flex: none;
  }
  .live-copy {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex: 1;
    min-width: 0;
    font-size: var(--text-sm);
  }
  .live-copy strong {
    font-weight: 600;
  }
  .live-open {
    font-size: var(--text-xs);
    font-weight: 600;
    opacity: 0.85;
  }

  .primary-list {
    display: flex;
    flex-direction: column;
  }
  .capture-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 54px;
    padding: 8px 6px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .capture-row + .capture-row::before {
    content: '';
    position: absolute;
    top: 0;
    left: 54px;
    right: 6px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .capture-row:active {
    background: var(--surface-2);
    transform: scale(0.985);
  }

  .row-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 38px;
    height: 38px;
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--ink);
  }
  .row-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    gap: 1px;
  }
  .row-label {
    font-size: var(--text-base);
    font-weight: 550;
    line-height: 1.25;
  }
  .row-hint {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .row-chev {
    color: var(--ink-3);
    flex: none;
  }

  .secondary-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--rule-soft);
  }
  .secondary-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 11px;
    background: var(--surface-2);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .secondary-btn:active {
    background: var(--chrome-active);
    transform: scale(0.96);
  }

  @media (hover: hover) and (pointer: fine) {
    .capture-row:hover {
      background: var(--surface-soft);
    }
    .secondary-btn:hover {
      background: var(--chrome-hover);
      color: var(--ink);
    }
  }
</style>
