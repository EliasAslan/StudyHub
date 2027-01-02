<script>
  import { createEventDispatcher, onDestroy } from 'svelte';
  import Icon from './Icon.svelte';
  import { openBackLayer } from '../actions/backLayer.js';
  import { hint } from '../actions/hint.js';
  export let open = false;
  export let title = '';
  export let wide = false;
  /** Focus the dialog itself on open instead of its first field. */
  export let focusDialog = false;
  const dispatch = createEventDispatcher();

  let dialog;
  let previousFocus = null;
  let previousOverflow = null;
  /** The system back button closes the dialog instead of leaving the page. */
  let releaseBack = null;

  onDestroy(() => {
    releaseBack?.();
    releaseBack = null;
    if (previousFocus) {
      restoreFocus(previousFocus);
      previousFocus = null;
    }
    if (previousOverflow !== null && typeof document !== 'undefined') document.body.style.overflow = previousOverflow;
  });

  function onKeydown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab' || !dialog) return;
    const focusables = [
      ...dialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => el.getClientRects().length > 0);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!dialog.contains(active)) {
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


  export function close() {
    dispatch('close');
  }

  $: if (open && dialog && !previousFocus) {
    previousFocus = document.activeElement;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    releaseBack = openBackLayer(() => {
      releaseBack = null;
      close();
    });
    queueMicrotask(() => {
      // Not the close button: its tooltip would take the first Esc, so
      // keyboard users had to press Esc twice. Fall back to the dialog.
      const target = focusDialog
        ? dialog
        : dialog.querySelector('[data-autofocus]') ||
        dialog.querySelector('.modal-body :is(button, input, textarea, select, a[href]):not([disabled])') ||
        dialog;
      target?.focus?.();
    });
  }
  function restoreFocus(target, attempts = 20) {
    if (!target || !target.isConnected) return;
    if (!target.hasAttribute('disabled')) {
      target.focus?.();
      if (document.activeElement === target) return;
    }
    if (attempts > 0) requestAnimationFrame(() => restoreFocus(target, attempts - 1));
  }

  $: if (!open && previousFocus) {
    releaseBack?.();
    releaseBack = null;
    restoreFocus(previousFocus);
    if (previousOverflow !== null) document.body.style.overflow = previousOverflow;
    previousFocus = null;
    previousOverflow = null;
  }
</script>

{#if open}
  <div class="overlay" role="presentation" on:click|self={close}>
    <div
      class="modal"
      class:wide
      bind:this={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
      tabindex="-1"
      on:keydown={onKeydown}
    >
      {#if title}
        <header class="modal-head">
          <h2>{title}</h2>
          <button class="icon-btn icon-btn-sm" type="button" on:click={close} aria-label="Dialog schliessen" use:hint={{ text: 'Schliessen', shortcut: 'Esc' }}>
            <Icon name="x" size={16} />
          </button>
        </header>
      {/if}
      <div class="modal-body">
        <slot />
      </div>
      {#if $$slots.footer}
        <footer class="modal-foot">
          <slot name="footer" />
        </footer>
      {/if}
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: var(--space-4);
    background: var(--overlay);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    overscroll-behavior: contain;
    animation: overlay-in 160ms var(--ease-out);
  }
  .modal {
    width: min(560px, 100%);
    max-height: min(86dvh, 760px);
    display: flex;
    flex-direction: column;
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-outer);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    overflow: hidden;
    animation: modal-in 200ms var(--ease-out);
  }
  .modal:focus {
    outline: none;
  }
  @keyframes overlay-in {
    from { opacity: 0; }
  }
  @keyframes modal-in {
    from {
      opacity: 0;
      transform: translate3d(0, 6px, 0) scale(0.96);
    }
  }
  @keyframes modal-sheet-in {
    from {
      transform: translate3d(0, 100%, 0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .overlay {
      animation: overlay-in 140ms ease-out;
    }
    .modal {
      animation: overlay-in 140ms ease-out;
    }
  }
  .modal.wide {
    width: min(820px, 100%);
  }
  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-5);
    border-bottom: 1px solid var(--rule);
  }
  .modal-head h2 {
    font-size: var(--text-lg);
  }
  .modal-body {
    padding: var(--space-5);
    overflow: auto;
    overscroll-behavior: contain;
  }
  .modal-foot {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    padding: var(--space-4) var(--space-5);
    border-top: 1px solid var(--rule);
    background: transparent;
  }
  @media (min-width: 640px) {
    .overlay {
      align-items: center;
    }
  }
  /* Phone mode: present dialogs as native bottom sheets. */
  :global(:root[data-phone]) .overlay {
    align-items: flex-end;
    padding: 0;
  }
  :global(:root[data-phone]) .modal {
    width: 100%;
    max-height: 92dvh;
    border-radius: var(--radius-outer) var(--radius-outer) 0 0;
    border-bottom: 0;
    animation: modal-sheet-in 260ms var(--ease-drawer);
  }
  @media (prefers-reduced-transparency: reduce) {
    .overlay,
    .modal {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
    .modal {
      background: var(--surface);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    :global(:root[data-phone]) .modal {
      animation: overlay-in 140ms ease-out;
    }
  }
  :global(:root[data-phone]) .modal-foot {
    padding-bottom: calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
  }
</style>
