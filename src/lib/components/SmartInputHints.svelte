<script>
  /**
   * Interactive smart-writing chip bar.
   *
   * Displays tokens recognized by `parseCapture()` so the user always sees
   * how shorthand ("FR 08:15 Mathe") is being interpreted, can switch an
   * ambiguous token (e.g. "FR" → Freitag vs. Modul FR) with one click, or
   * dismiss any chip to keep the word as literal text in the title.
   */
  import { createEventDispatcher } from 'svelte';
  import Icon from './Icon.svelte';

  export let tokens = [];
  export let overrides = {};
  /** Optional map of `{ date: bool, time: bool, module: bool, ... }` for fields already set manually. */
  export let hiddenKinds = {};

  const dispatch = createEventDispatcher();

  const ICONS = {
    date: 'calendar',
    time: 'focus',
    module: 'modules',
    estimate: 'plan',
    important: 'star',
  };

  $: visibleTokens = (tokens || []).filter((tok) => {
    if (tok.kind === 'literal') return false;
    if (hiddenKinds[tok.kind]) return false;
    return true;
  });

  function cycleAlternative(tok) {
    const nonLiteral = (tok.alternatives || []).filter((a) => a.kind !== 'literal');
    if (nonLiteral.length < 2) return;
    const idx = nonLiteral.findIndex((a) => a.id === tok.chosen);
    const next = nonLiteral[(idx + 1) % nonLiteral.length];
    overrides = { ...overrides, [tok.id]: next.id };
    dispatch('change', overrides);
  }

  function keepLiteral(tok) {
    overrides = { ...overrides, [tok.id]: 'literal' };
    dispatch('change', overrides);
  }
</script>

{#if visibleTokens.length}
  <div class="smart-hints" role="region" aria-label="Erkannte Angaben">
    <span class="smart-lead">Erkannt:</span>
    {#each visibleTokens as tok (tok.id)}
      {@const altCount = (tok.alternatives || []).filter((a) => a.kind !== 'literal').length}
      <span class="smart-chip" class:ambiguous={tok.ambiguous}>
        {#if altCount > 1}
          <button
            type="button"
            class="chip-main switchable"
            aria-label={`„${tok.raw}“ als ${tok.label} – klicken zum Wechseln`}
            on:click={() => cycleAlternative(tok)}
          >
            <Icon name={ICONS[tok.kind] || 'spark'} size={12} />
            <span>{tok.label}</span>
            <span class="alt-badge" aria-hidden="true">⇄</span>
          </button>
        {:else}
          <span class="chip-main">
            <Icon name={ICONS[tok.kind] || 'spark'} size={12} />
            <span>{tok.label}</span>
          </span>
        {/if}
        <button
          type="button"
          class="chip-dismiss"
          aria-label={`„${tok.raw}“ als normalen Text behalten`}
          on:click={() => keepLiteral(tok)}
        >
          <Icon name="x" size={11} />
        </button>
      </span>
    {/each}
  </div>
{/if}

<style>
  .smart-hints {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
    font-size: var(--text-xs);
    color: var(--ink-muted);
  }
  .smart-lead {
    color: var(--ink-subtle);
    font-size: 11px;
  }
  .smart-chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--rule));
    background: color-mix(in srgb, var(--accent) 9%, var(--surface));
    color: var(--ink);
    padding: 2px 4px 2px 8px;
    font-size: 11.5px;
    line-height: 1.3;
  }
  .smart-chip.ambiguous {
    border-color: color-mix(in srgb, var(--warn) 55%, var(--rule));
    background: color-mix(in srgb, var(--warn) 12%, var(--surface));
  }
  .chip-main {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: inherit;
    font: inherit;
    background: transparent;
    border: 0;
    padding: 0;
  }
  .chip-main.switchable {
    cursor: pointer;
    border-radius: 999px;
    padding: 1px 4px;
    margin-left: -4px;
  }
  .chip-main.switchable:hover {
    background: color-mix(in srgb, var(--ink) 8%, transparent);
  }
  .alt-badge {
    font-size: 10px;
    color: var(--ink-muted);
    margin-left: 1px;
  }
  .chip-dismiss {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: 999px;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    transition: background var(--t-fast), color var(--t-fast);
  }
  .chip-dismiss:hover {
    background: color-mix(in srgb, var(--ink) 10%, transparent);
    color: var(--ink);
  }
</style>
