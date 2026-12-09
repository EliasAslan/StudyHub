<script>
  /**
   * One line to capture homework, with the same words Study Hub understands:
   * "morgen", "fr", "12.12.", a module code, "45min", "!".
   */
  import { appState, createHomework } from '../../../../src/lib/stores/app.js';
  import { now as clockNow } from '../../../../src/lib/stores/clock.js';
  import { parseCapture } from '../../../../src/lib/data/naturalDate.js';
  import { formatDate } from '../../../../src/lib/data/dates.js';
  import { formatMinutes } from '../../../../src/lib/data/planning.js';
  import { toast } from '../../../../src/lib/stores/toast.js';
  import Icon from '../../../../src/lib/components/Icon.svelte';

  let text = '';
  let input;

  $: parsed = text.trim() ? parseCapture(text, $appState, new Date($clockNow)) : null;
  $: module = parsed?.moduleId ? ($appState.modules || []).find((m) => m.id === parsed.moduleId) : null;
  $: chips = parsed
    ? [
        parsed.dueDate ? formatDate(parsed.dueDate, 'short') : null,
        module ? module.code || module.title : null,
        parsed.estimateMinutes ? formatMinutes(parsed.estimateMinutes) : null,
        parsed.important ? 'wichtig' : null,
      ].filter(Boolean)
    : [];

  function save() {
    if (!parsed?.title) return;
    createHomework({
      title: parsed.title,
      dueDate: parsed.dueDate,
      moduleId: parsed.moduleId,
      estimateMinutes: parsed.estimateMinutes,
      important: parsed.important,
    });
    toast(`Erfasst: ${parsed.title}`);
    text = '';
    input?.focus();
  }
</script>

<form class="quick" on:submit|preventDefault={save}>
  <span class="plus" aria-hidden="true"><Icon name="plus" size={15} stroke={2.2} /></span>
  <input
    bind:this={input}
    bind:value={text}
    type="text"
    placeholder="Hausaufgabe, z. B. «Aufsatz fr M294 45min»"
    aria-label="Hausaufgabe erfassen"
    autocomplete="off"
    spellcheck="false"
  />
  {#if chips.length}
    <span class="chips" aria-live="polite">{#each chips as chip}<span>{chip}</span>{/each}</span>
  {/if}
  {#if parsed?.title}
    <button class="submit" type="submit" aria-label="Hausaufgabe speichern" title="Hinzufügen (Enter)">
      <Icon name="check" size={14} stroke={2.2} />
    </button>
  {/if}
</form>

<style>
  .quick {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 42px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
    transition: border-color var(--motion-quick), box-shadow var(--motion-quick);
  }
  .quick:focus-within {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--rule));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }
  .plus {
    display: grid;
    color: var(--ink-3);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    outline: none;
  }
  input::placeholder {
    color: var(--ink-3);
  }
  .chips {
    display: flex;
    flex: none;
    gap: 4px;
  }
  .chips span {
    padding: 2px 6px;
    border-radius: 6px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-size: var(--text-xs);
    font-weight: 600;
    white-space: nowrap;
  }
  .submit {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: var(--accent);
    color: var(--accent-ink);
    cursor: pointer;
    transition: opacity var(--motion-quick);
  }
  .submit:hover {
    opacity: 0.9;
  }
  .submit:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
