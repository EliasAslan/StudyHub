<script>
  /**
   * The shell of a quick view: a small card beside the pointer, a bottom sheet
   * in phone mode. It handles its place, Escape and a click outside.
   */
  import { createEventDispatcher, onMount, tick } from 'svelte';
  import { mobileMode } from '../stores/mobile.js';
  import Sheet from './Sheet.svelte';

  export let x = 0;
  export let y = 0;
  /** Read out for the card and the sheet. */
  export let label = '';
  /** Coloured edge of the card. */
  export let color = 'var(--accent)';
  /** Extra keys (for example Delete); Escape is handled here. */
  export let onKey = () => {};

  const dispatch = createEventDispatcher();
  const close = () => dispatch('close');
  let card;
  let left = x;
  let top = y;
  let originX = 'left';

  onMount(async () => {
    if ($mobileMode) return;
    await tick();
    place();
    (card?.querySelector('[data-autofocus]') || card)?.focus();
  });

  function place() {
    if (!card) return;
    const { offsetWidth: w, offsetHeight: h } = card;
    const right = x + 14;
    originX = right + w > window.innerWidth - 12 ? 'right' : 'left';
    left = Math.max(12, Math.min(originX === 'right' ? x - w - 14 : right, window.innerWidth - w - 12));
    top = Math.max(12, Math.min(y - 28, window.innerHeight - h - 12));
  }

  function outside(event) {
    if (card && !card.contains(event.target)) close();
  }

  function keydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else {
      onKey(event);
    }
  }
</script>

<svelte:window on:pointerdown|capture={outside} on:resize={place} />

{#if $mobileMode}
  <Sheet open {label} on:close={close}>
    <div class="body sheet"><slot /></div>
  </Sheet>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="peek"
    bind:this={card}
    role="dialog"
    tabindex="-1"
    aria-label={label}
    style={`left:${left}px;top:${top}px;--c:${color};transform-origin:top ${originX};`}
    on:keydown={keydown}
  >
    <div class="body"><slot /></div>
  </div>
{/if}

<style>
  .peek {
    position: fixed;
    z-index: 120;
    width: 340px;
    max-width: calc(100vw - 24px);
    max-height: calc(100dvh - 24px);
    padding: 10px 14px 14px;
    border: 1px solid var(--rule);
    border-top: 2px solid var(--c);
    border-radius: 12px;
    outline: none;
    background: var(--surface);
    box-shadow: var(--shadow-3);
    overflow-y: auto;
    animation: peek-in 140ms var(--ease-out);
  }
  @keyframes peek-in {
    from {
      opacity: 0;
      transform: translateY(3px) scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .peek {
      animation: none;
    }
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sheet {
    padding: 0 4px 8px;
  }
</style>
