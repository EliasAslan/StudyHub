<script>
  /**
   * Dynamic Island live notification bubble for the desktop companion stage.
   * Renders inside the exact same morphing shape container as notch/pill/expanded:
   * left icon medallion, quiet kicker + crisp title + 1-line note, Done & Snooze
   * controls, optional queue stepper (1/2), tactile confirmation micro-state,
   * and a bottom reading-grace hairline that freezes immediately on hover/focus.
   */
  import { onDestroy } from 'svelte';
  import Icon from '../../../../src/lib/components/Icon.svelte';
  import { SNOOZE_OPTIONS, formatClockTime } from '../../../../src/lib/data/reminders.js';

  export let alerts = [];
  export let paused = false;
  export let onDone = () => {};
  export let onSnooze = () => {};
  export let onDismiss = () => {};
  export let onOpen = () => {};

  let index = 0;
  let feedback = null; // { tone: 'ok' | 'snooze', text: string }
  let feedbackTimer = null;

  $: if (index >= alerts.length) index = Math.max(0, alerts.length - 1);
  $: current = alerts[index] || null;
  $: durationMs = Math.max(4000, current?.autoHideMs || 14000);

  function stepQueue(delta) {
    if (alerts.length < 2) return;
    index = (index + delta + alerts.length) % alerts.length;
  }

  function handleDone() {
    if (!current || feedback) return;
    const target = current;
    feedback = { tone: 'ok', text: 'Erledigt' };
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedback = null;
      onDone(target);
    }, 360);
  }

  function handleSnooze(minutes) {
    if (!current || feedback) return;
    const target = current;
    const until = formatClockTime(Date.now() + minutes * 60_000);
    feedback = { tone: 'snooze', text: `Schlummert bis ${until}` };
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedback = null;
      onSnooze(target, minutes);
    }, 420);
  }

  onDestroy(() => clearTimeout(feedbackTimer));
</script>

{#if current}
  <div class="bubble tone-{current.tone || 'accent'}" role="status" aria-live="polite">
    {#if feedback}
      <div class="confirm confirm-{feedback.tone}">
        <span class="confirm-icon" aria-hidden="true">
          <Icon name={feedback.tone === 'ok' ? 'check' : 'clock'} size={18} stroke={2.3} />
        </span>
        <span class="confirm-text">{feedback.text}</span>
      </div>
    {:else}
      <div class="top">
        <button class="main" type="button" on:click={() => onOpen(current)} title="Klicken für alle Meldungen">
          <span class="medallion" aria-hidden="true">
            <Icon name={current.icon || 'bell'} size={18} stroke={2} />
          </span>
          <span class="copy">
            <span class="kicker">{current.kicker}</span>
            <span class="title">{current.title}</span>
            {#if current.body}<span class="body">{current.body}</span>{/if}
          </span>
        </button>

        <div class="meta-controls">
          {#if alerts.length > 1}
            <div class="stepper" role="group" aria-label="Weitere Meldungen">
              <button class="step-btn" type="button" on:click|stopPropagation={() => stepQueue(-1)} aria-label="Vorherige Meldung">
                <Icon name="chevronLeft" size={12} />
              </button>
              <span class="step-count">{index + 1}/{alerts.length}</span>
              <button class="step-btn" type="button" on:click|stopPropagation={() => stepQueue(1)} aria-label="Nächste Meldung">
                <Icon name="chevronRight" size={12} />
              </button>
            </div>
          {/if}
          <button class="close" type="button" on:click|stopPropagation={() => onDismiss(current)} aria-label="Ausblenden" title="Ausblenden (Esc)">
            <Icon name="x" size={14} />
          </button>
        </div>
      </div>

      <div class="actions">
        <button class="btn-done" type="button" on:click|stopPropagation={handleDone}>
          <Icon name="check" size={14} stroke={2.4} />
          <span>Erledigt</span>
        </button>
        <div class="snooze-group" role="group" aria-label="Schlummern">
          {#each SNOOZE_OPTIONS as opt (opt.minutes)}
            <button
              class="btn-snooze"
              type="button"
              on:click|stopPropagation={() => handleSnooze(opt.minutes)}
              title={`In ${opt.label.replace('+', '')} erneut erinnern`}
            >
              {opt.short}
            </button>
          {/each}
        </div>
      </div>

      {#key current.key}
        <span
          class="grace-line"
          class:paused
          style:--grace={`${durationMs}ms`}
          aria-hidden="true"
        ></span>
      {/key}
    {/if}
  </div>
{/if}

<style>
  .bubble {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 100%;
    height: 100%;
    padding: 13px 14px 12px;
    color: var(--ink);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08);
    animation: bubble-enter 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes bubble-enter {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  .top {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }
  .main {
    display: flex;
    flex: 1;
    align-items: flex-start;
    gap: 11px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .main:focus-visible,
  .close:focus-visible,
  .step-btn:focus-visible,
  .btn-done:focus-visible,
  .btn-snooze:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .medallion {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    margin-top: 2px;
    border-radius: 13px;
    background: color-mix(in srgb, var(--accent) 18%, var(--c-fill));
    color: var(--accent-strong);
  }
  .tone-call .medallion {
    background: color-mix(in srgb, var(--ok) 20%, var(--c-fill));
    color: var(--ok);
  }
  .tone-ok .medallion {
    background: color-mix(in srgb, var(--ok) 20%, var(--c-fill));
    color: var(--ok);
  }
  .tone-warn .medallion {
    background: color-mix(in srgb, var(--warn) 22%, var(--c-fill));
    color: var(--warn);
  }
  .tone-schedule .medallion {
    background: color-mix(in srgb, var(--accent) 16%, var(--c-fill));
    color: var(--accent-strong);
  }
  .copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .kicker {
    color: var(--ink-3);
    font-size: 11.5px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.005em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title {
    color: var(--ink);
    font-size: 14.5px;
    font-weight: 650;
    line-height: 1.25;
    letter-spacing: -0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .body {
    color: var(--ink-2);
    font-size: 12.5px;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta-controls {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    margin-top: -2px;
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 4px;
    border-radius: 999px;
    background: var(--c-fill);
  }
  .step-count {
    color: var(--ink-2);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: 0 2px;
  }
  .step-btn {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--ink-2);
    cursor: pointer;
  }
  .step-btn:hover {
    background: var(--c-fill-hover);
    color: var(--ink);
  }
  .close {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--ink-3);
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .close:hover {
    background: var(--c-fill);
    color: var(--ink);
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 8px;
  }
  .btn-done {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 14px;
    border: 0;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
    transition: opacity 120ms ease, transform 100ms ease;
  }
  .tone-call .btn-done,
  .tone-ok .btn-done {
    background: var(--ok);
    color: #fff;
  }
  .btn-done:hover {
    opacity: 0.92;
  }
  .btn-done:active {
    transform: scale(0.96);
  }
  .snooze-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .btn-snooze {
    min-height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: var(--c-fill);
    color: var(--ink-2);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 120ms ease, color 120ms ease, transform 100ms ease;
  }
  .btn-snooze:hover {
    background: var(--c-fill-hover);
    color: var(--ink);
  }
  .btn-snooze:active {
    transform: scale(0.95);
  }
  .confirm {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 10px;
    animation: confirm-pop 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes confirm-pop {
    from {
      opacity: 0;
      transform: scale(0.94);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  .confirm-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--ok) 20%, var(--c-fill));
    color: var(--ok);
  }
  .confirm-snooze .confirm-icon {
    background: color-mix(in srgb, var(--accent) 20%, var(--c-fill));
    color: var(--accent-strong);
  }
  .confirm-text {
    font-size: 14px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .grace-line {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 0;
    height: 2px;
    border-radius: 2px 2px 0 0;
    background: color-mix(in srgb, var(--accent) 75%, transparent);
    transform-origin: left center;
    animation: grace-shrink var(--grace) linear forwards;
  }
  .tone-call .grace-line,
  .tone-ok .grace-line {
    background: color-mix(in srgb, var(--ok) 75%, transparent);
  }
  .tone-warn .grace-line {
    background: color-mix(in srgb, var(--warn) 80%, transparent);
  }
  .grace-line.paused {
    animation-play-state: paused;
  }
  @keyframes grace-shrink {
    from {
      transform: scaleX(1);
    }
    to {
      transform: scaleX(0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bubble,
    .confirm,
    .grace-line {
      animation: none;
    }
    .grace-line {
      opacity: 0.4;
    }
  }
</style>
