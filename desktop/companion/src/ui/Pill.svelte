<script>
  /**
   * The pill: one line about now (the running round, a session or lesson now,
   * or the next action). Appears when the pointer rests on the notch; a click
   * opens the expanded view. The timer button works without opening it.
   */
  import { islandContent } from '../logic.js';
  import { planningState } from '../../../../src/lib/stores/planning.js';
  import { todayChoice, choiceFor } from '../../../../src/lib/stores/viewPrefs.js';
  import { recommendNext } from '../../../../src/lib/data/today.js';
  import { todayKey } from '../../../../src/lib/data/dates.js';
  import {
    pausePomodoro,
    resumePomodoro,
    chooseBreak,
    startNextRound,
    dismissPomodoro,
    recommendedBreakType,
    getPomodoroPrefs,
    STATUS,
  } from '../../../../src/lib/services/pomodoroEngine.js';
  import { normalizeCycle } from '../../../../src/lib/services/pomodoro.js';
  import { completeReminder } from '../../../../src/lib/stores/app.js';
  import Icon from '../../../../src/lib/components/Icon.svelte';

  export let linked = true;
  /** Timer state from the engine (shared with the notch). */
  export let timer = null;
  export let nowDate = new Date();
  export let onExpand = () => {};
  /** Which kinds may take the line (prefs.content). */
  export let show = undefined;

  $: primary = linked ? recommendNext($planningState, nowDate, choiceFor($todayChoice, todayKey(nowDate))).primary : null;
  $: content = islandContent({ state: $planningState, timer, now: nowDate, linked, primary, show });
  $: ring = content.kind === 'timer' ? Math.max(0, Math.min(1, content.progress || 0)) : 0;

  function timerButton() {
    if (!timer) return;
    if (timer.status === STATUS.running) pausePomodoro();
    else if (timer.status === STATUS.paused) resumePomodoro();
    else if (timer.status === STATUS.workDone) chooseBreak(recommendedBreakType(timer, normalizeCycle(getPomodoroPrefs())));
    else if (timer.status === STATUS.breakDone) startNextRound();
  }
</script>

<div class="island pill tone-{content.tone}" class:paused={content.paused}>
  <button class="main" type="button" on:click={onExpand} aria-label={`${content.title}, ${content.detail}. Öffnen`} title={`${content.title}
${content.detail}${content.value ? ` · ${content.value}` : ""}
Klicken zum Öffnen`}>
    <span class="lead" aria-hidden="true">
      {#if content.kind === 'timer'}
        <svg viewBox="0 0 28 28" width="26" height="26">
          <circle class="track" cx="14" cy="14" r="11.5" />
          <circle class="arc" cx="14" cy="14" r="11.5" style:stroke-dashoffset={72.26 * (1 - ring)} />
        </svg>
      {:else if content.kind === 'reminder'}
        <Icon name={content.category === 'call' ? 'phone' : 'bell'} size={15} />
      {:else if content.kind === 'lesson'}
        <span class="dot live"></span>
      {:else if content.kind === 'session' || content.kind === 'timer-done'}
        <Icon name="focus" size={15} />
      {:else if content.kind === 'setup'}
        <span class="mark">S</span>
      {:else}
        <Icon name="today" size={15} />
      {/if}
    </span>
    <span class="text">
      <span class="title">{content.title}</span>
      <span class="detail">{content.detail}</span>
    </span>
    {#if content.value}<span class="value">{content.value}</span>{/if}
  </button>
  {#if content.kind === 'timer' || content.kind === 'timer-done'}
    <button class="action" type="button" on:click|stopPropagation={timerButton} aria-label={timer?.status === STATUS.running ? 'Pausieren' : 'Weiter'} title={timer?.status === STATUS.running ? 'Pausieren' : 'Weiter'}>
      <Icon name={timer?.status === STATUS.running ? 'pause' : 'play'} size={14} />
    </button>
    <button class="action stop" type="button" on:click|stopPropagation={dismissPomodoro} aria-label="Timer beenden" title="Timer beenden">
      <Icon name="stop" size={13} />
    </button>
  {:else if content.kind === 'reminder' && content.id}
    <button class="action" type="button" on:click|stopPropagation={() => completeReminder(content.id)} aria-label="Erinnerung erledigt" title="Erledigt">
      <Icon name="check" size={14} stroke={2.4} />
    </button>
  {/if}
</div>

<style>
  .pill {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 100%;
    padding: 0 6px 0 6px;
  }
  .main {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 10px;
    min-width: 0;
    height: 100%;
    padding: 0 6px 0 0;
    border: 0;
    border-radius: inherit;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: default;
  }
  .main:focus-visible,
  .action:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    border-radius: 999px;
  }
  .lead {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--c-fill);
    color: var(--ink-2);
  }
  .tone-accent .lead {
    color: var(--accent-strong);
  }
  svg {
    transform: rotate(-90deg);
  }
  .track,
  .arc {
    fill: none;
    stroke-width: 3;
  }
  .track {
    stroke: var(--c-track);
  }
  .arc {
    stroke: var(--accent);
    stroke-dasharray: 72.26;
    stroke-linecap: round;
    transition: stroke-dashoffset 900ms linear;
  }
  .paused .arc {
    stroke: var(--ink-3);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--ok) 20%, transparent);
  }
  .mark {
    color: var(--ink);
    font-size: 13px;
    font-weight: 750;
  }
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;
  }
  .title {
    overflow: hidden;
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detail {
    overflow: hidden;
    color: var(--ink-3);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .value {
    flex: none;
    color: var(--ink);
    font-size: 15px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .action {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--c-fill);
    color: var(--ink);
    transition: background-color 120ms ease;
  }
  .action:hover {
    background: var(--c-fill-hover);
  }
  .action.stop {
    width: 28px;
    height: 28px;
    margin-left: -2px;
    background: transparent;
    color: var(--ink-2);
  }
  .action.stop:hover {
    background: var(--c-fill-hover);
    color: var(--ink);
  }
  @media (prefers-reduced-motion: reduce) {
    .arc {
      transition: none;
    }
  }
</style>
