<script>
  /**
   * A compact dropdown for small cards: a quiet button that opens a scrolling
   * list right below it. Options: { value, label, hint?, color? }.
   * Keyboard: Enter/Space/↓ opens, ↑/↓ move, Enter picks, Esc closes.
   */
  import { createEventDispatcher, tick } from 'svelte';
  import Icon from './Icon.svelte';

  export let value = '';
  export let options = [];
  export let ariaLabel = '';
  export let placeholder = 'Wählen';
  /** Show a colour dot before the label when an option has `color`. */
  export let dots = false;
  export let wide = false;

  const dispatch = createEventDispatcher();
  const uid = `pk-${Math.random().toString(36).slice(2, 8)}`;
  let open = false;
  let active = 0;
  let list;
  let button;

  $: current = options.find((o) => String(o.value) === String(value));

  async function toggle() {
    open = !open;
    if (open) {
      active = Math.max(0, options.findIndex((o) => String(o.value) === String(value)));
      await tick();
      list?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'center' });
      list?.focus();
    }
  }

  function pick(o) {
    value = o.value;
    open = false;
    dispatch('change', o.value);
    button?.focus();
  }

  async function onListKey(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      active = Math.max(0, Math.min(options.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
      await tick();
      list?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (options[active]) pick(options[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      open = false;
      button?.focus();
    } else if (event.key === 'Tab') {
      open = false;
    }
  }

  function onButtonKey(event) {
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      toggle();
    }
  }

  function outside(event) {
    if (open && !event.target.closest?.(`[data-picker="${uid}"]`)) open = false;
  }
</script>

<svelte:window on:pointerdown={outside} />

<div class="picker" class:wide data-picker={uid}>
  <button
    class="pk-btn"
    bind:this={button}
    type="button"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={ariaLabel ? `${ariaLabel}: ${current ? current.label : placeholder}` : undefined}
    on:click={toggle}
    on:keydown={onButtonKey}
  >
    {#if dots && current?.color}<i class="dot" style={`background:${current.color}`} aria-hidden="true"></i>{/if}
    <span class="pk-label" class:muted={!current}>{current ? current.label : placeholder}</span>
    <Icon name="chevronDown" size={13} />
  </button>
  {#if open}
    <ul class="pk-list" role="listbox" tabindex="-1" aria-label={ariaLabel} bind:this={list} on:keydown={onListKey}>
      {#each options as o, i (o.value)}
        <!-- svelte-ignore a11y-click-events-have-key-events -->
        <li
          role="option"
          data-i={i}
          aria-selected={String(o.value) === String(value)}
          class:active={i === active}
          on:click={() => pick(o)}
          on:pointerenter={() => (active = i)}
        >
          {#if dots}<i class="dot" style={`background:${o.color || 'transparent'}`} aria-hidden="true"></i>{/if}
          <span class="pk-opt">{o.label}</span>
          {#if o.hint}<span class="pk-hint">{o.hint}</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .picker {
    position: relative;
    display: inline-block;
    min-width: 0;
  }
  .picker.wide {
    display: block;
    flex: 1;
  }
  .pk-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 30px;
    padding: 3px 8px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
  .pk-btn:hover {
    border-color: var(--rule);
  }
  .pk-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .pk-btn :global(svg) {
    flex: none;
    color: var(--ink-3);
  }
  .pk-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .pk-label.muted {
    color: var(--ink-3);
  }
  .pk-list {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 10;
    min-width: 100%;
    max-height: 232px;
    margin: 0;
    padding: 4px;
    overflow-y: auto;
    list-style: none;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    box-shadow: var(--shadow-3, 0 10px 28px rgb(0 0 0 / 0.16));
    outline: none;
  }
  .pk-list li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 7px;
    font-size: var(--text-sm);
    white-space: nowrap;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
  }
  .pk-list li.active {
    background: var(--surface-2);
  }
  .pk-list li[aria-selected='true'] {
    color: var(--accent-strong);
    font-weight: 600;
  }
  .pk-opt {
    flex: 1;
  }
  .pk-hint {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 400;
  }
  .dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
</style>
