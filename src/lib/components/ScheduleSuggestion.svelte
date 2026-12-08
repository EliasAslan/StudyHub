<script>
  import { createEventDispatcher } from 'svelte';
  import { nextModuleLesson } from '../data/planning.js';
  import { formatDate } from '../data/dates.js';

  export let state;
  export let moduleId = '';
  export let fromDate = '';
  export let includeTime = false;

  const dispatch = createEventDispatcher();
  $: suggestion = nextModuleLesson(state, moduleId, fromDate || undefined);

  function choose() {
    if (suggestion) dispatch('choose', { ...suggestion });
  }
</script>

{#if suggestion}
  <div class="schedule-suggestion">
    <span>Passender Unterricht</span>
    <button class="suggestion-action" type="button" on:click={choose}>
      Nächste Lektion übernehmen · {formatDate(suggestion.date, 'short')}{includeTime ? ` · ${suggestion.lesson.start}` : ''}
    </button>
  </div>
{:else if moduleId}
  <p class="schedule-empty">Keine passende Lektion im Stundenplan gefunden. Du kannst Datum und Uhrzeit manuell festlegen.</p>
{/if}

<style>
  .schedule-suggestion {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .suggestion-action {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent-strong);
    font: inherit;
    font-weight: 600;
    text-align: left;
    text-decoration: underline;
    text-decoration-color: transparent;
    text-underline-offset: 2px;
    cursor: pointer;
  }
  .suggestion-action:hover {
    text-decoration-color: currentColor;
  }
  .suggestion-action:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
    border-radius: 2px;
  }
  .schedule-empty {
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
</style>
