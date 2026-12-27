<script>
  import { toasts, dismissToast, pauseToasts, resumeToasts } from '../stores/toast.js';
  import Icon from './Icon.svelte';

  let expanded = false;
  let host;

  $: visible = $toasts.slice(-5);
  $: extraCount = Math.max(0, $toasts.length - 1);

  function onEnter() {
    expanded = true;
    pauseToasts();
  }

  function onLeave() {
    if (host?.contains(document.activeElement)) return;
    expanded = false;
    resumeToasts();
  }

  function onFocusIn() {
    expanded = true;
    pauseToasts();
  }

  function onFocusOut(event) {
    if (host?.contains(event.relatedTarget)) return;
    expanded = false;
    resumeToasts();
  }

  $: if ($toasts.length === 0 && expanded) {
    expanded = false;
    resumeToasts();
  }
</script>

<div
  class="toasts"
  class:expanded
  class:empty={!visible.length}
  role="region"
  aria-label="Meldungen"
  aria-live="polite"
  aria-atomic="false"
  bind:this={host}
  on:mouseenter={onEnter}
  on:mouseleave={onLeave}
  on:focusin={onFocusIn}
  on:focusout={onFocusOut}
  style:--count={visible.length}
>
  {#each visible as t, i (t.id)}
    {@const depth = visible.length - 1 - i}
    <div
      class="toast"
      class:front={depth === 0}
      class:peek-1={depth === 1}
      class:peek-2={depth === 2}
      class:peek-hidden={depth >= 3}
      style:--depth={depth}
    >
      <span class="msg">{t.message}</span>
      {#if depth === 0 && extraCount > 0 && !expanded}
        <button
          class="stack-count mono"
          type="button"
          aria-expanded={expanded}
          aria-label={`${extraCount} weitere Meldungen anzeigen`}
          on:click={() => { expanded = true; pauseToasts(); }}
        >+{extraCount}</button>
      {/if}
      {#if t.action}
        <button
          class="btn btn-ghost btn-sm action"
          type="button"
          tabindex={expanded || depth === 0 ? 0 : -1}
          on:click={() => {
            t.action.fn();
            dismissToast(t.id);
          }}>{t.action.label}</button
        >
      {/if}
      <button
        class="btn btn-ghost btn-sm close"
        type="button"
        tabindex={expanded || depth === 0 ? 0 : -1}
        on:click={() => dismissToast(t.id)}
        aria-label="Meldung schliessen"
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    left: 50%;
    bottom: calc(var(--tabbar-h) + 20px + env(safe-area-inset-bottom, 0px));
    z-index: 120;
    width: min(380px, calc(100vw - 24px));
    height: 44px;
    transform: translateX(-50%);
    pointer-events: auto;
  }
  .toasts.empty {
    pointer-events: none;
    height: 0;
  }
  /* Expanded hover zone covers the fanned-out stack so pointer never drops between toasts */
  .toasts.expanded::before {
    content: '';
    position: absolute;
    inset: calc((var(--count, 1) - 1) * -54px - 12px) -8px -8px -8px;
    pointer-events: auto;
  }
  .toast {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    padding: 6px 8px 6px 14px;
    background: var(--ink);
    color: var(--bg);
    border-radius: var(--radius-2);
    box-shadow: var(--shadow-2);
    font-size: var(--text-sm);
    transform-origin: bottom center;
    transition:
      transform 220ms var(--ease-out),
      opacity 180ms var(--ease-out);
    animation: toast-in 200ms var(--ease-out);
  }
  .toast.front {
    z-index: 5;
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
    pointer-events: auto;
  }
  .toast.peek-1 {
    z-index: 4;
    opacity: 0.85;
    transform: translate3d(0, -10px, 0) scale(0.95);
    pointer-events: none;
  }
  .toast.peek-2 {
    z-index: 3;
    opacity: 0.65;
    transform: translate3d(0, -20px, 0) scale(0.9);
    pointer-events: none;
  }
  .toast.peek-hidden {
    z-index: 2;
    opacity: 0;
    transform: translate3d(0, -26px, 0) scale(0.86);
    pointer-events: none;
  }
  .toasts.expanded .toast {
    opacity: 1;
    z-index: calc(5 - var(--depth));
    transform: translate3d(0, calc(var(--depth) * -54px), 0) scale(1);
    pointer-events: auto;
  }
  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translate3d(0, 12px, 0) scale(0.96);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .toast {
      animation: none;
      transition: opacity 120ms ease-out;
    }
  }
  .msg {
    flex: 1;
    min-width: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    line-height: 1.35;
  }
  .stack-count {
    flex: none;
    padding: 2px 6px;
    border: 0;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--bg) 18%, transparent);
    color: var(--bg);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .action {
    flex: none;
    height: 28px;
    padding: 0 8px;
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .toast :global(.btn) {
    color: inherit;
  }
  .toast :global(.btn:focus-visible) {
    outline-color: var(--bg);
  }
  @media (hover: hover) {
    .toast :global(.btn-ghost:hover) {
      background: color-mix(in srgb, var(--bg) 16%, transparent);
    }
  }
  .close {
    display: grid;
    place-items: center;
    flex: none;
    min-width: 28px;
    min-height: 28px;
    padding: 0;
  }
  @media (pointer: coarse) {
    .close {
      min-width: 44px;
      min-height: 44px;
    }
  }
  @media (min-width: 900px) {
    .toasts {
      left: auto;
      right: var(--space-5);
      bottom: var(--space-5);
      transform: none;
    }
  }
  :global(:root[data-phone]) .toasts {
    bottom: calc(80px + env(safe-area-inset-bottom, 0px));
  }
</style>
