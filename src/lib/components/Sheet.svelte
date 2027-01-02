<script>
  /**
   * Bottom sheet for phone mode. Closes with the scrim, Esc, the system back
   * button (one history entry while open), or by dragging the handle down.
   * Drag updates panel.style.transform directly (zero per-frame re-renders),
   * rubber-bands gently on upward overdrag, and commits via release velocity.
   */
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { openBackLayer } from '../actions/backLayer.js';

  export let open = false;
  export let label = '';
  /** Visible title; when empty, `label` is only read out. */
  export let title = '';

  const dispatch = createEventDispatcher();
  let panel;
  let dragging = false;
  let opener = null;
  let dragStart = null;
  let dragY = 0;
  let lastY = 0;
  let lastT = 0;
  let velY = 0;
  let releaseBack = null;
  let wasOpen = false;

  $: handle(open);

  async function handle(isOpen) {
    if (typeof window === 'undefined' || isOpen === wasOpen) return;
    wasOpen = isOpen;
    if (isOpen) {
      opener = document.activeElement;
      releaseBack = openBackLayer(() => {
        releaseBack = null;
        if (open) dispatch('close');
      });
      document.body.style.overflow = 'hidden';
      await tick();
      const first = panel?.querySelector('[data-autofocus]') || panel?.querySelector('button, a[href], input, [tabindex]:not([tabindex="-1"])');
      (first || panel)?.focus?.();
    } else {
      cleanup();
    }
  }

  function cleanup() {
    document.body.style.overflow = '';
    dragging = false;
    dragY = 0;
    velY = 0;
    if (panel) panel.style.transform = '';
    releaseBack?.();
    releaseBack = null;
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

  /** Apple-style soft resistance when dragging above the resting top edge. */
  function rubberbandUp(dy) {
    const dim = 220;
    const c = 0.2;
    return -((Math.abs(dy) * dim * c) / (dim + c * Math.abs(dy)));
  }

  function dragDown(event) {
    if (dragStart || !event.isPrimary) return;
    const now = performance.now();
    dragStart = { y: event.clientY, id: event.pointerId };
    lastY = event.clientY;
    lastT = now;
    velY = 0;
    dragY = 0;
    dragging = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function dragMove(event) {
    if (!dragStart || event.pointerId !== dragStart.id) return;
    const now = performance.now();
    const dt = now - lastT;
    if (dt > 0) {
      const inst = (event.clientY - lastY) / dt; // px/ms
      velY = velY * 0.35 + inst * 0.65;
      lastY = event.clientY;
      lastT = now;
    }
    const raw = event.clientY - dragStart.y;
    dragY = raw >= 0 ? raw : rubberbandUp(raw);
    if (panel) panel.style.transform = `translate3d(0, ${dragY.toFixed(1)}px, 0)`;
  }

  function dragEnd(event) {
    if (!dragStart || event.pointerId !== dragStart.id) return;
    dragStart = null;
    dragging = false;
    // Apple-style momentum projection: project resting position from release velocity.
    const projected = dragY + Math.max(0, velY) * 140;
    const shouldClose = dragY > 105 || projected > 140 || (dragY > 24 && velY > 0.35);
    if (shouldClose) {
      close();
    } else {
      dragY = 0;
      if (panel) panel.style.transform = '';
    }
  }

  onDestroy(() => {
    if (typeof window !== 'undefined' && wasOpen) cleanup();
  });
</script>

<svelte:window on:keydown={onKey} />

{#if open}
  <div class="sheet-root">
    <button class="scrim" type="button" tabindex="-1" aria-label="Schliessen" on:click={close}></button>
    <div
      class="sheet"
      class:dragging
      role="dialog"
      aria-modal="true"
      aria-label={label || title}
      tabindex="-1"
      bind:this={panel}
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
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    animation: fade 180ms var(--ease-out);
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
    border-top: 1px solid var(--glass-border);
    border-radius: var(--radius-outer) var(--radius-outer) 0 0;
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), 0 -10px 36px rgb(0 0 0 / 0.16);
    outline: none;
    animation: rise 280ms var(--ease-drawer);
    transition: transform 240ms var(--ease-drawer);
  }
  .sheet.dragging {
    transition: none;
  }
  .sheet.dragging .grab {
    cursor: grabbing;
  }
  .grab {
    display: grid;
    place-items: center;
    height: 32px;
    margin: 0 -16px;
    touch-action: none;
    cursor: grab;
  }
  .grab span {
    width: 36px;
    height: 4px;
    border-radius: 2px;
    background: var(--rule-strong);
  }
  .sheet-title {
    padding: 0 4px 10px;
    font-size: var(--text-lg);
    font-weight: 600;
    letter-spacing: -0.015em;
  }
  .sheet-body {
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
  }
  @keyframes rise {
    from {
      transform: translate3d(0, 100%, 0);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-transparency: reduce) {
    .scrim,
    .sheet {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
    .sheet {
      background: var(--surface);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .sheet {
      animation: fade 160ms ease-out;
      transition: opacity 160ms ease-out;
      transform: none !important;
    }
    .scrim {
      animation: fade 160ms ease-out;
    }
  }
</style>
