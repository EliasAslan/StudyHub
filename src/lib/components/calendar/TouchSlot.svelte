<script>
  /** The marked time for a new entry on a phone: drag it for the length, tap it to fill it in. */
  import { formatDate } from '../../data/dates.js';
  import { fromMinutes } from '../../data/planning.js';
  import Icon from '../Icon.svelte';

  export let day;
  export let start;
  export let end;
  export let top;
  export let height;

  $: until = end >= 24 * 60 ? '24:00' : fromMinutes(end);
</script>

<button
  class="ghost"
  type="button"
  data-draw
  style={`top:${top}px;height:${height}px`}
  aria-label={`Neuer Eintrag, ${formatDate(day, 'long')}, ${fromMinutes(start)} bis ${until}`}
  on:click
>
  <small>{fromMinutes(start)}</small>
  {#if height >= 44}<Icon name="plus" size={15} />{/if}
  <small>{until}</small>
  <i class="grip" aria-hidden="true"></i>
</button>

<style>
  .ghost {
    position: absolute;
    right: 1px;
    left: 1px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 2px 0 7px;
    border: 1.5px solid var(--accent);
    border-radius: 6px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font: inherit;
    box-shadow: var(--shadow-2);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }
  /* A larger target than the block itself, below where the finger pulls. */
  .ghost::after {
    content: '';
    position: absolute;
    inset: 0 -2px -18px;
  }
  small {
    font-size: 0.625rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }
  .grip {
    position: absolute;
    bottom: -6px;
    left: 50%;
    width: 11px;
    height: 11px;
    margin-left: -6px;
    border: 2px solid var(--surface);
    border-radius: 50%;
    background: var(--accent);
  }
  .ghost:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
