<script>
  /**
   * The pill: one line about now (the running round, a session or lesson now,
   * or the next action). Appears when the pointer rests on the notch; a click
   * opens the expanded view. The timer button works without opening it.
   */
  import { islandContent } from '../logic.js';
  import BrandMark from '../../../../src/lib/components/brand/BrandMark.svelte';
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

<div class="island pill tone-{content.tone} kind-{content.kind}" class:paused={content.paused}>
  <button class="main" type="button" on:click={onExpand} aria-label={`${content.title}, ${content.detail}. Öffnen`} title={`${content.title}
${content.detail}${content.value ? ` · ${content.value}` : ""}
Klicken zum Öffnen`}>
    <span class="lead" aria-hidden="true">
      {#if content.kind === 'timer'}
        <svg viewBox="0 0 28 28" width="30" height="30">
          <circle class="track" cx="14" cy="14" r="11.5" />
          <circle class="arc" cx="14" cy="14" r="11.5" style:stroke-dashoffset={72.26 * (1 - ring)} />
        </svg>
      {:else if content.kind === 'lesson'}
        <span class="dot live"></span>
      {:else if content.kind === 'session' || content.kind === 'timer-done'}
        <Icon name="focus" size={17} />
      {:else if content.kind === 'setup'}
        <BrandMark size={24} />
      {:else}
        <Icon name="today" size={17} />
      {/if}
    </span>
    <span class="text">
      <span class="title">{content.title}</span>
      <span class="detail">{content.detail}</span>
    </span>
    {#if content.value}<span class="value">{content.value}</span>{/if}
    {#if content.kind !== 'timer' && content.kind !== 'timer-done'}<span class="chev" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>{/if}
  </button>
  {#if content.kind === 'timer' || content.kind === 'timer-done'}
    <button class="action" type="button" on:click|stopPropagation={timerButton} aria-label={timer?.status === STATUS.running ? 'Pausieren' : 'Weiter'} title={timer?.status === STATUS.running ? 'Pausieren' : 'Weiter'}>
      <Icon name={timer?.status === STATUS.running ? 'pause' : 'play'} size={16} />
    </button>
    <button class="action stop" type="button" on:click|stopPropagation={dismissPomodoro} aria-label="Timer beenden" title="Timer beenden">
      <Icon name="stop" size={14} />
    </button>
  {/if}
</div>

<style>
  /* Like a Dynamic Island: one calm line, large type, round controls. */
  .pill {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 100%;
    padding: 0 8px;
  }
  .main {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 12px;
    min-width: 0;
    height: calc(100% - 10px);
    padding: 0 10px 0 0;
    border: 0;
    border-radius: 999px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color 160ms ease;
  }
  /* The whole line is the button: it lights up a little under the pointer. */
  .main:hover {
    background: var(--c-fill);
  }
  .main:active {
    background: var(--c-fill-hover);
  }
  .main:focus-visible,
  .action:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .lead {
    display: grid;
    flex: none;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--accent) 22%, transparent);
    color: var(--accent-strong);
  }
  .kind-timer .lead {
    background: none;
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
    stroke-opacity: 1;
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
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--ok);
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--ok) 24%, transparent);
  }
  .mark {
    color: var(--ink);
    font-size: 15px;
    font-weight: 750;
  }
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    line-height: 1.25;
  }
  .title {
    overflow: hidden;
    color: var(--ink);
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detail {
    overflow: hidden;
    color: var(--ink-2);
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tone-warn .detail {
    color: var(--warn);
    font-weight: 550;
  }
  .value {
    flex: none;
    color: var(--ink);
    font-size: 18px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.01em;
  }
  /* Says "a click opens more". */
  .chev {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--c-fill);
    color: var(--ink-2);
    transition: transform 160ms ease, color 160ms ease;
  }
  .main:hover .chev {
    color: var(--ink);
    transform: translateY(1px);
  }
  .action {
    display: grid;
    flex: none;
    place-items: center;
    width: 38px;
    height: 38px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    cursor: pointer;
    transition: filter 120ms ease, transform 120ms ease;
  }
  .action:hover {
    filter: brightness(1.08);
  }
  .action:active {
    transform: scale(0.94);
  }
  .action.stop {
    background: var(--c-fill-hover);
    color: var(--ink);
  }
  .action.stop:hover {
    background: color-mix(in srgb, var(--danger, #ff453a) 30%, transparent);
  }
  @media (prefers-reduced-motion: reduce) {
    .arc,
    .chev,
    .action {
      transition: none;
    }
  }
</style>
