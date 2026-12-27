<script>
  /**
   * The colour of a subject: automatic, one of twelve, or an own one. Used by
   * the module dialog and by Einstellungen > Darstellung.
   */
  import { DEFAULT_MODULE_ACCENT, MODULE_SWATCHES } from '../data/moduleColors.js';

  /** The stored accent; DEFAULT_MODULE_ACCENT means "automatic". */
  export let value = DEFAULT_MODULE_ACCENT;
  export let label = 'Farbe';
  export let onPick = () => {};

  $: current = String(value || '').toLowerCase();
  $: automatic = !current || current === DEFAULT_MODULE_ACCENT;
  $: own = !automatic && !MODULE_SWATCHES.some((s) => s.value === current);

  function pick(next) {
    value = next;
    onPick(next);
  }
</script>

<div class="mcp" role="group" aria-label={label}>
  <button class="auto" type="button" class:active={automatic} aria-pressed={automatic} on:click={() => pick(DEFAULT_MODULE_ACCENT)}>Automatisch</button>
  {#each MODULE_SWATCHES as s (s.value)}
    <button
      class="sw"
      class:active={current === s.value}
      type="button"
      style:--swatch={s.value}
      title={s.label}
      aria-label={s.label}
      aria-pressed={current === s.value}
      on:click={() => pick(s.value)}
    ></button>
  {/each}
  <label class="sw own" class:active={own} style:--swatch={own ? current : null} title="Eigene Farbe">
    <span class="sr-only">Eigene Farbe</span>
    <input type="color" value={own ? current : '#7c3aed'} on:change={(e) => pick(e.currentTarget.value)} />
    {#if !own}<span class="plus" aria-hidden="true">+</span>{/if}
  </label>
</div>

<style>
  .mcp {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .auto {
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--rule-strong);
    border-radius: 99px;
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
  }
  .auto.active {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .sw {
    position: relative;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--swatch, var(--surface));
    cursor: pointer;
    transition: transform 120ms var(--ease-out);
  }
  .sw.active {
    box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--ink);
  }
  .sw:focus-visible,
  .own:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .own:not(.active) {
    border: 1px dashed var(--ink-3);
    color: var(--ink-2);
  }
  .own input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
  }
  .plus {
    font-size: 14px;
    line-height: 1;
    pointer-events: none;
  }
  @media (hover: hover) {
    .sw:hover {
      transform: scale(1.1);
    }
  }
  @media (pointer: coarse) {
    .mcp {
      gap: 12px;
    }
    .auto {
      height: 40px;
      padding: 0 14px;
    }
    .sw {
      width: 34px;
      height: 34px;
    }
    /* A finger needs more than the drawn circle. */
    .sw::after {
      content: '';
      position: absolute;
      inset: -6px;
    }
  }
</style>
