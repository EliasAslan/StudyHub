<script>
  /**
   * Bottom sheet for phone mode. Closes with the scrim, Esc, the system back
   * button (one history entry while open) or by dragging the handle down.
   * Focus stays inside while it is open and returns to the opener afterwards.
   */
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { openBackLayer } from '../actions/backLayer.js';

  export let open = false;
  export let label = '';
  /** Visible title; when empty, `label` is only read out. */
  export let title = '';

  const dispatch = createEventDispatcher();
  let panel;
  let opener = null;
  let dragY = 0;
  let dragStart = null;
  let releaseBack = null;
  let wasOpen = false;

  $: handle(open);

  async function handle(isOpen) {
    if (typeof window === 'undefined' || isOpen === wasOpen) return;
    wasOpen = isOpen;
    if (isOpen) {
      opener = document.activeElement;
      // Back closes the sheet instead of leaving the page.
      releaseBack = openBackLayer(() => {
        releaseBack = null;
        if (open) dispatch('close');
      });
      document.body.style.overflow = 'hidden';
      await tick();
      const first = panel?.querySelector('[data-autofocus]') || panel?.querySelector('button, a[href], input, [tabindex]:not([tabindex="-1"])');
      (first || panel)?.focus?.();
    } else {
      cleanup(true);
    }
  }

  function cleanup() {
    document.body.style.overflow = '';
    dragY = 0;
    releaseBack?.();
    releaseBack = null;
    // Back to the opener, unless an action of the sheet opened a dialog that took focus.
    const back = opener;
    opener = null;
    setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) back?.focus?.();
    }, 0);
  }


  function close() {
    dispatch('close');
  }

  function onKey(event) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab' || !panel) return;
    const items = [...panel.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
      (el) => el.getClientRects().length > 0,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!panel.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function dragDown(event) {
    dragStart = { y: event.clientY, id: event.pointerId, t: Date.now() };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function dragMove(event) {
    if (!dragStart || event.pointerId !== dragStart.id) return;
    dragY = Math.max(0, event.clientY - dragStart.y);
  }
  function dragEnd(event) {
    if (!dragStart || event.pointerId !== dragStart.id) return;
    const fast = dragY > 40 && Date.now() - dragStart.t < 250;
    dragStart = null;
    if (dragY > 110 || fast) close();
    else dragY = 0;
  }

  onDestroy(() => {
    if (typeof window !== 'undefined' && wasOpen) cleanup(true);
  });
</script>

<svelte:window on:keydown={onKey} />

{#if open}
  <div class="sheet-root">
    <button class="scrim" type="button" tabindex="-1" aria-label="Schliessen" on:click={close}></button>
    <div
      class="sheet"
      class:dragging={!!dragStart}
      role="dialog"
      aria-modal="true"
      aria-label={label || title}
      tabindex="-1"
      bind:this={panel}
      style:transform={dragY ? `translateY(${dragY}px)` : null}
    >
      <div
        class="grab"
        aria-hidden="true"
        on:pointerdown={dragDown}
        on:pointermove={dragMove}
        on:pointerup={dragEnd}
        on:pointercancel={dragEnd}
      >
        <span aria-hidden="true"></span>
      </div>
      {#if title}<h2 class="sheet-title">{title}</h2>{/if}
      <div class="sheet-body">
        <slot />
      </div>
    </div>
  </div>
{/if}

<style>
  .sheet-root {
    position: fixed;
    inset: 0;
    z-index: 90;
  }
  .scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: var(--overlay);
    animation: fade 180ms ease-out;
  }
  .sheet {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 48px);
    padding: 0 16px calc(16px + env(safe-area-inset-bottom, 0px));
    border-radius: 20px 20px 0 0;
    background: var(--surface);
    box-shadow: 0 -8px 32px rgb(0 0 0 / 0.16);
    outline: none;
    animation: rise 260ms var(--ease-spring);
    transition: transform 220ms var(--ease-out);
  }
  .sheet.dragging {
    transition: none;
  }
  .grab {
    display: grid;
    place-items: center;
    height: 28px;
    margin: 0 -16px;
    touch-action: none;
    cursor: grab;
  }
  .grab span {
    width: 36px;
    height: 5px;
    border-radius: 3px;
    background: var(--rule-strong);
  }
  .sheet-title {
    padding: 0 4px 10px;
    font-size: var(--text-lg);
    font-weight: 650;
  }
  .sheet-body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  @keyframes rise {
    from {
      transform: translateY(100%);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .sheet,
    .scrim {
      animation: none;
    }
  }
</style>
