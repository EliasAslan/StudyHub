<script>
  /**
   * A right-click menu at the pointer (website: ContextMenuHost + stores/contextMenu.js;
 * desktop app: TaskList). It is moved to <body> so no scrolling
   * list clips it, and kept inside the companion's shape (`data-menu-bounds`):
   * outside the shape the window lets clicks through, so a menu there could
   * not be clicked. Arrow keys, Home/End, Enter and Esc work as in Windows.
   *
   * items: [{ label, icon?, run, danger?, disabled? } | { separator: true }]
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import Icon from './Icon.svelte';

  export let x = 0;
  export let y = 0;
  export let items = [];
  export let label = 'Aktionen';
  export let onClose = () => {};
  /** The element the menu came from, to give the focus back to. */
  export let returnFocus = null;

  let menu;
  let destroyed = false;
  let left = x;
  let top = y;

  function portal(node) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }

  function buttons() {
    return menu ? [...menu.querySelectorAll('button:not([disabled])')] : [];
  }

  /** byTrigger: closed by a press on the button that opened it (that click must not reopen it). */
  function close(restore = true, byTrigger = false) {
    // Read before onClose(): props are live, and the parent clears them.
    const target = returnFocus;
    onClose({ byTrigger });
    if (restore) target?.focus?.({ preventScroll: true });
  }

  function choose(item) {
    if (item.disabled) return;
    close(false);
    item.run?.();
  }

  function onKey(event) {
    const list = buttons();
    const at = list.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      list[(at + step + list.length) % list.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      (event.key === 'Home' ? list[0] : list.at(-1))?.focus();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      close();
    }
  }

  /** Any press outside the menu, a scroll or leaving the window closes it. */
  function outside(event) {
    if (menu && !menu.contains(event.target)) close(false, !!returnFocus?.contains?.(event.target));
  }

  onMount(async () => {
    await tick();
    if (destroyed || !menu) return;
    const bounds = (returnFocus?.closest?.('[data-menu-bounds]') || document.querySelector('[data-menu-bounds]'))?.getBoundingClientRect() || {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };
    const r = menu.getBoundingClientRect();
    const pad = 4;
    // Open to the right and down from the pointer; flip when there is no room.
    left = x + r.width > bounds.right - pad ? Math.max(bounds.left + pad, x - r.width) : x;
    top = y + r.height > bounds.bottom - pad ? Math.max(bounds.top + pad, y - r.height) : y;
    left = Math.max(bounds.left + pad, Math.min(left, bounds.right - r.width - pad));
    top = Math.max(bounds.top + pad, Math.min(top, bounds.bottom - r.height - pad));
    buttons()[0]?.focus({ preventScroll: true });
    // Registered after the opening event, so the right-click itself does not close it.
    setTimeout(() => {
      if (destroyed) return;
      window.addEventListener('pointerdown', outside, true);
      window.addEventListener('wheel', outside, true);
      window.addEventListener('blur', onBlur);
      window.addEventListener('resize', onBlur);
    });
  });

  onDestroy(() => {
    destroyed = true;
    if (typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('wheel', outside, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', onBlur);
  });

  function onBlur() {
    close(false);
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
  class="menu"
  role="menu"
  aria-label={label}
  tabindex="-1"
  bind:this={menu}
  use:portal
  style:left={`${left}px`}
  style:top={`${top}px`}
  on:keydown={onKey}
  on:contextmenu|preventDefault
>
  {#each items as item, i (i)}
    {#if item.separator}
      <hr />
    {:else}
      <button role="menuitem" type="button" class:danger={item.danger} disabled={item.disabled} on:click={() => choose(item)}>
        <span class="ic" aria-hidden="true">{#if item.icon}<Icon name={item.icon} size={15} />{/if}</span>
        <span class="label">{item.label}</span>
        {#if item.hint}<span class="hint">{item.hint}</span>{/if}
      </button>
    {/if}
  {/each}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 1000;
    display: flex;
    flex-direction: column;
    min-width: 196px;
    max-width: 260px;
    padding: 4px;
    border-radius: 10px;
    background: var(--c-surface, var(--surface));
    border: 1px solid var(--rule-strong);
    box-shadow: var(--shadow-3, 0 10px 30px rgb(0 0 0 / 0.28));
    color: var(--ink);
    font-size: var(--text-sm);
    animation: pop 110ms ease-out;
  }
  button {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    padding: 0 10px 0 6px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: default;
  }
  button:hover,
  button:focus-visible {
    outline: none;
    background: var(--c-fill-hover, var(--surface-2));
  }
  button:disabled {
    opacity: 0.45;
  }
  .ic {
    display: grid;
    flex: none;
    place-items: center;
    width: 20px;
    color: var(--ink-2);
  }
  .label {
    flex: 1;
    white-space: nowrap;
  }
  .hint {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .danger,
  .danger .ic {
    color: var(--danger, #e5484d);
  }
  hr {
    height: 1px;
    margin: 4px 6px;
    border: 0;
    background: var(--rule);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .menu {
      animation: none;
    }
  }
</style>
