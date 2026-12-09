<script>
  /**
   * In-app Dynamic Island notification bubble. Floats centred at the top edge
   * on an obsidian dark matte surface (crisp in both Light and Dark themes)
   * with Done, Snooze (+10m / +30m / 1h), queue stepper, hover-freeze grace
   * hairline, and upward swipe-to-dismiss in Phone Mode.
   */
  import { onDestroy } from 'svelte';
  import Icon from './Icon.svelte';
  import {
    liveAlerts,
    resolveAlertDone,
    snoozeAlert,
    dismissAlertBubble,
    openRemindersDrawer,
  } from '../stores/alerts.js';
  import { formatClockTime, SNOOZE_OPTIONS } from '../data/reminders.js';
  import { navigate } from '../router.js';

  let index = 0;
  let hovered = false;
  let focused = false;
  let feedback = null; // { kind: 'done' | 'snooze', label: string }
  let feedbackTimer = null;
  let autoTimer = null;
  let lastKey = null;

  // Swipe-up gesture state (Phone Mode)
  let dragStartY = null;
  let dragPointerId = null;
  let dragOffsetY = 0;

  $: alerts = $liveAlerts || [];
  $: if (index >= alerts.length) index = Math.max(0, alerts.length - 1);
  $: active = alerts[index] || null;
  $: paused = hovered || focused || !!feedback || dragStartY !== null;

  $: if (active?.key !== lastKey) {
    lastKey = active?.key || null;
    dragOffsetY = 0;
    scheduleAutoHide(active);
  }

  $: if (paused) {
    clearTimeout(autoTimer);
  } else if (active && !feedback) {
    scheduleAutoHide(active);
  }

  function scheduleAutoHide(alert) {
    clearTimeout(autoTimer);
    if (!alert || !alert.autoHideMs || alert.autoHideMs <= 0) return;
    if (paused) return;
    autoTimer = setTimeout(() => {
      if (!paused && active?.key === alert.key) {
        dismissAlertBubble(alert);
      }
    }, alert.autoHideMs);
  }

  function showFeedback(kind, label, afterFn) {
    clearTimeout(autoTimer);
    clearTimeout(feedbackTimer);
    feedback = { kind, label };
    feedbackTimer = setTimeout(() => {
      feedback = null;
      afterFn?.();
    }, 850);
  }

  function onDone(event) {
    event?.stopPropagation?.();
    if (!active) return;
    const target = active;
    showFeedback('done', 'Erledigt', () => resolveAlertDone(target));
  }

  function onSnooze(minutes, event) {
    event?.stopPropagation?.();
    if (!active) return;
    const target = active;
    const until = formatClockTime(Date.now() + minutes * 60_000);
    showFeedback('snooze', `Schlummert bis ${until}`, () => snoozeAlert(target, minutes));
  }

  function onDismiss(event) {
    event?.stopPropagation?.();
    if (!active) return;
    clearTimeout(autoTimer);
    dismissAlertBubble(active);
  }

  function onOpenBody() {
    if (!active || feedback) return;
    if (active.linkRoute) {
      navigate(active.linkRoute);
      dismissAlertBubble(active);
    } else {
      openRemindersDrawer();
    }
  }

  function stepAlert(delta, event) {
    event?.stopPropagation?.();
    if (alerts.length < 2) return;
    index = (index + delta + alerts.length) % alerts.length;
  }

  function onKeydown(event) {
    if (!active) return;
    if (event.key === 'Escape') {
      // Let dialogs/sheets above handle Escape first.
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      dismissAlertBubble(active);
    }
  }

  function onPointerDown(event) {
    if (event.target instanceof Element && event.target.closest('button')) return;
    dragStartY = event.clientY;
    dragPointerId = event.pointerId;
  }

  function onPointerMove(event) {
    if (dragStartY === null || event.pointerId !== dragPointerId) return;
    const dy = event.clientY - dragStartY;
    dragOffsetY = dy < 0 ? Math.max(-72, dy) : Math.min(10, dy * 0.2);
  }

  function onPointerUp(event) {
    if (dragStartY === null || event.pointerId !== dragPointerId) return;
    const shouldDismiss = dragOffsetY <= -32;
    dragStartY = null;
    dragPointerId = null;
    if (shouldDismiss && active) {
      dragOffsetY = 0;
      dismissAlertBubble(active);
    } else {
      dragOffsetY = 0;
    }
  }

  onDestroy(() => {
    clearTimeout(autoTimer);
    clearTimeout(feedbackTimer);
  });
</script>

<svelte:window on:keydown={onKeydown} />

{#if active || feedback}
  <div class="island-host" aria-live="polite" aria-atomic="true">
    <div
      class="island tone-{active?.tone || 'reminder'}"
      class:dragging={dragStartY !== null}
      class:confirmed={!!feedback}
      role="status"
      style:transform={dragOffsetY ? `translateY(${dragOffsetY}px)` : undefined}
      on:mouseenter={() => (hovered = true)}
      on:mouseleave={() => (hovered = false)}
      on:focusin={() => (focused = true)}
      on:focusout={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) focused = false;
      }}
      on:pointerdown={onPointerDown}
      on:pointermove={onPointerMove}
      on:pointerup={onPointerUp}
      on:pointercancel={onPointerUp}
    >
      {#if feedback}
        <div class="confirm-row">
          <span class="confirm-badge" class:snooze={feedback.kind === 'snooze'}>
            <Icon name={feedback.kind === 'done' ? 'check' : 'clock'} size={15} stroke={2.4} />
          </span>
          <span class="confirm-text">{feedback.label}</span>
        </div>
      {:else if active}
        <div class="top-row">
          <button
            class="body-trigger"
            type="button"
            on:click={onOpenBody}
          >
            <span class="medallion tone-{active.tone || 'reminder'}" aria-hidden="true">
              <Icon name={active.icon || 'bell'} size={17} stroke={2} />
            </span>
            <span class="copy">
              <span class="kicker">{active.kicker || 'Erinnerung'}</span>
              <span class="title">{active.title}</span>
              {#if active.body}
                <span class="note">{active.body}</span>
              {/if}
            </span>
          </button>

          <div class="top-controls">
            {#if alerts.length > 1}
              <div class="stepper" role="group" aria-label="Weitere Meldungen">
                <button type="button" class="step-btn" aria-label="Vorherige Meldung" on:click={(e) => stepAlert(-1, e)}>
                  <Icon name="chevronLeft" size={12} stroke={2.2} />
                </button>
                <span class="step-count">{index + 1}/{alerts.length}</span>
                <button type="button" class="step-btn" aria-label="Nächste Meldung" on:click={(e) => stepAlert(1, e)}>
                  <Icon name="chevronRight" size={12} stroke={2.2} />
                </button>
              </div>
            {/if}
            <button
              class="dismiss"
              type="button"
              aria-label="Meldung ausblenden"
              on:click={onDismiss}
            >
              <Icon name="x" size={13} stroke={2.2} />
            </button>
          </div>
        </div>

        <div class="actions" role="group" aria-label="Aktionen">
          <button class="done-btn" type="button" on:click={onDone}>
            <Icon name="check" size={14} stroke={2.4} />
            <span>Erledigt</span>
          </button>
          <div class="snooze-group" role="group" aria-label="Schlummern">
            {#each SNOOZE_OPTIONS as opt (opt.minutes)}
              <button
                class="snooze-btn"
                type="button"
                title="Schlummern: {opt.label}"
                on:click={(e) => onSnooze(opt.minutes, e)}
              >
                {opt.short}
              </button>
            {/each}
          </div>
        </div>

        {#if active.autoHideMs > 0}
          {#key active.key}
            <div
              class="grace-track"
              aria-hidden="true"
              style:--grace={`${active.autoHideMs}ms`}
              class:paused
            >
              <span class="grace-fill"></span>
            </div>
          {/key}
        {/if}
      {/if}
    </div>
  </div>
{/if}

<style>
  .island-host {
    position: fixed;
    top: calc(10px + env(safe-area-inset-top, 0px));
    left: 50%;
    z-index: 95;
    transform: translateX(-50%);
    width: min(416px, calc(100vw - 20px));
    pointer-events: none;
  }
  .island {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 13px 11px;
    border-radius: 24px;
    background: #141417;
    color: #f5f5f7;
    border: 1px solid rgb(255 255 255 / 0.11);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.13),
      0 18px 42px rgb(0 0 0 / 0.36),
      0 4px 12px rgb(0 0 0 / 0.24);
    pointer-events: auto;
    touch-action: pan-x;
    animation: island-enter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .island.dragging {
    transition: none;
  }
  .island.confirmed {
    padding: 13px 16px;
  }
  @keyframes island-enter {
    from {
      opacity: 0;
      transform: translateY(-14px) scale(0.94);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  .top-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .body-trigger {
    display: flex;
    align-items: flex-start;
    gap: 11px;
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .body-trigger:focus-visible {
    outline: 2px solid #f5f5f7;
    outline-offset: 3px;
    border-radius: 12px;
  }
  .medallion {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex: none;
    border-radius: 12px;
    background: rgb(255 255 255 / 0.09);
    color: #f5f5f7;
  }
  .medallion.tone-call {
    background: rgb(245 158 11 / 0.18);
    color: #fbbf24;
  }
  .medallion.tone-ok,
  .medallion.tone-timer {
    background: rgb(34 197 94 / 0.18);
    color: #4ade80;
  }
  .medallion.tone-warn,
  .medallion.tone-exam {
    background: rgb(239 68 68 / 0.18);
    color: #f87171;
  }
  .medallion.tone-homework {
    background: rgb(59 130 246 / 0.2);
    color: #60a5fa;
  }
  .medallion.tone-accent,
  .medallion.tone-schedule,
  .medallion.tone-reminder {
    background: rgb(129 140 248 / 0.2);
    color: #a5b4fc;
  }
  .copy {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    padding-top: 1px;
  }
  .kicker {
    color: #a1a1aa;
    font-size: 0.71875rem;
    font-weight: 550;
    letter-spacing: 0.01em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title {
    color: #f5f5f7;
    font-size: 0.90625rem;
    font-weight: 650;
    letter-spacing: -0.01em;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .note {
    color: #a1a1aa;
    font-size: 0.78125rem;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .top-controls {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 3px;
    border-radius: 9px;
    background: rgb(255 255 255 / 0.08);
  }
  .step-btn {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #d4d4d8;
    cursor: pointer;
  }
  .step-btn:hover {
    background: rgb(255 255 255 / 0.12);
    color: #ffffff;
  }
  .step-count {
    padding: 0 3px;
    color: #d4d4d8;
    font-size: 0.6875rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .dismiss {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.08);
    color: #a1a1aa;
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
  }
  .dismiss:hover {
    background: rgb(255 255 255 / 0.16);
    color: #ffffff;
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .done-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 14px;
    border: 0;
    border-radius: 12px;
    background: #f5f5f7;
    color: #141417;
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 650;
    cursor: pointer;
    transition: opacity 120ms ease, transform 90ms ease;
  }
  .done-btn:hover {
    opacity: 0.92;
  }
  .done-btn:active {
    transform: scale(0.97);
  }
  .snooze-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .snooze-btn {
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid rgb(255 255 255 / 0.11);
    border-radius: 11px;
    background: rgb(255 255 255 / 0.06);
    color: #e4e4e7;
    font: inherit;
    font-size: 0.78125rem;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease, transform 90ms ease;
  }
  .snooze-btn:hover {
    background: rgb(255 255 255 / 0.14);
    color: #ffffff;
  }
  .snooze-btn:active {
    transform: scale(0.97);
  }
  .done-btn:focus-visible,
  .snooze-btn:focus-visible,
  .dismiss:focus-visible,
  .step-btn:focus-visible {
    outline: 2px solid #f5f5f7;
    outline-offset: 2px;
  }
  .confirm-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    min-height: 34px;
  }
  .confirm-badge {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: rgb(34 197 94 / 0.22);
    color: #4ade80;
  }
  .confirm-badge.snooze {
    background: rgb(245 158 11 / 0.22);
    color: #fbbf24;
  }
  .confirm-text {
    color: #f5f5f7;
    font-size: 0.875rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .grace-track {
    position: absolute;
    right: 16px;
    bottom: 0;
    left: 16px;
    height: 2px;
    overflow: hidden;
    border-radius: 2px;
    background: rgb(255 255 255 / 0.08);
  }
  .grace-fill {
    display: block;
    width: 100%;
    height: 100%;
    background: rgb(255 255 255 / 0.42);
    transform-origin: left center;
    animation: grace-shrink var(--grace, 14000ms) linear forwards;
  }
  .grace-track.paused .grace-fill {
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
  @media (pointer: coarse) {
    .done-btn,
    .snooze-btn {
      min-height: 40px;
    }
    .dismiss {
      width: 34px;
      height: 34px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .island {
      animation: none;
      transition: none;
    }
    .grace-fill {
      animation: none;
      transform: scaleX(1);
    }
  }
</style>
