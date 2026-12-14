<script>
  /**
   * Explicit date suggestions under a due-date field: the module's next
   * lesson (from the timetable) and the next school day. Nothing is applied
   * until the user taps one; the next lesson is a reference, not an assumed
   * deadline.
   */
  import { createEventDispatcher } from 'svelte';
  import { appState } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, formatDate } from '../data/dates.js';
  import { nextLessonDateForModule, nextSchoolDay } from '../data/planning.js';

  /** Module the item belongs to (typed or picked). */
  export let moduleId = '';
  /** The date currently in effect, to hide a suggestion that is already set. */
  export let current = '';

  const dispatch = createEventDispatcher();

  $: today = todayKey(new Date($clockNow));
  $: module = moduleId ? ($appState.modules || []).find((m) => m.id === moduleId) : null;
  $: lesson = module ? nextLessonDateForModule($appState, module.id, today) : null;
  $: school = nextSchoolDay($appState, today);
  $: items = [
    lesson && { key: 'lesson', date: lesson, label: `Nächste ${module.code || module.title}-Lektion`, hint: formatDate(lesson, 'short') },
    school && school !== lesson && { key: 'school', date: school, label: 'Nächster Schultag', hint: formatDate(school, 'short') },
  ].filter(Boolean);
</script>

{#if items.length}
  <div class="due-suggest" role="group" aria-label="Vorschläge">
    {#each items as item (item.key)}
      <button
        class="chip"
        type="button"
        aria-pressed={current === item.date}
        on:click={() => dispatch('pick', item.date)}
      >
        {item.label} <span class="when mono">{item.hint}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .due-suggest {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .when {
    color: var(--ink-3);
    margin-left: 2px;
  }
  .chip[aria-pressed='true'] .when {
    color: inherit;
  }
</style>
