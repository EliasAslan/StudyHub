<script>
  /**
   * Smart dual quick-capture bar for the desktop companion:
   * switches cleanly between Homework ("Aufsatz fr M294 45min") and
   * Timed Reminder ("Herr Keller anrufen 19:30", "Rückruf in 20 min").
   */
  import { appState, createHomework, createReminder } from '../../../../src/lib/stores/app.js';
  import { now as clockNow } from '../../../../src/lib/stores/clock.js';
  import { parseCapture } from '../../../../src/lib/data/naturalDate.js';
  import { parseReminderInput, CATEGORY_META, formatReminderWhen } from '../../../../src/lib/data/reminders.js';
  import { formatDate } from '../../../../src/lib/data/dates.js';
  import { formatMinutes } from '../../../../src/lib/data/planning.js';
  import { toast } from '../../../../src/lib/stores/toast.js';
  import Icon from '../../../../src/lib/components/Icon.svelte';

  export let defaultKind = 'homework'; // 'homework' | 'reminder'
  export let presetDueAt = null;
  export let onSaved = () => {};

  let kind = defaultKind;
  let lastDefault = defaultKind;
  let text = '';
  let input;

  $: if (defaultKind !== lastDefault) {
    lastDefault = defaultKind;
    kind = defaultKind;
  }

  $: nowDate = new Date($clockNow);
  $: hwParsed = kind === 'homework' && text.trim() ? parseCapture(text, $appState, nowDate) : null;
  $: remParsed = kind === 'reminder' && text.trim() ? parseReminderInput(text, nowDate) : null;
  $: module = hwParsed?.moduleId ? ($appState.modules || []).find((m) => m.id === hwParsed.moduleId) : null;

  $: previewMeta =
    kind === 'homework'
      ? hwParsed
        ? [
            hwParsed.dueDate ? formatDate(hwParsed.dueDate, 'short') : null,
            module ? module.code || module.title : null,
            hwParsed.estimateMinutes ? formatMinutes(hwParsed.estimateMinutes) : null,
            hwParsed.important ? 'Wichtig' : null,
          ].filter(Boolean)
        : []
      : remParsed
        ? [
            CATEGORY_META[remParsed.category]?.label,
            remParsed.dateLabel || (presetDueAt ? formatReminderWhen(presetDueAt, nowDate) : 'In 30 Min'),
          ].filter(Boolean)
        : [];

  $: canSubmit = kind === 'homework' ? !!hwParsed?.title : !!(remParsed?.title || text.trim());

  function save() {
    if (!canSubmit) return;
    if (kind === 'homework') {
      createHomework({
        title: hwParsed.title,
        dueDate: hwParsed.dueDate,
        moduleId: hwParsed.moduleId,
        estimateMinutes: hwParsed.estimateMinutes,
        important: hwParsed.important,
      });
      toast(`Aufgabe erfasst: ${hwParsed.title}`);
    } else {
      const dueAt = remParsed?.dueAt || presetDueAt || Date.now() + 30 * 60_000;
      const title = remParsed?.title || text.trim();
      const created = createReminder({
        title,
        dueAt,
        category: remParsed?.category || 'personal',
      });
      if (created) toast(`Erinnerung: ${title} · ${formatReminderWhen(dueAt, new Date())}`);
    }
    text = '';
    onSaved();
    input?.focus();
  }
</script>

<div class="capture">
  <form class="quick" on:submit|preventDefault={save}>
    <div class="mode-switch" role="group" aria-label="Erfassungsart">
      <button
        type="button"
        class:on={kind === 'homework'}
        aria-pressed={kind === 'homework'}
        on:click={() => (kind = 'homework')}
        title="Hausaufgabe erfassen"
      >
        <Icon name="homework" size={13} />
      </button>
      <button
        type="button"
        class:on={kind === 'reminder'}
        aria-pressed={kind === 'reminder'}
        on:click={() => (kind = 'reminder')}
        title="Erinnerung erfassen"
      >
        <Icon name="bell" size={13} />
      </button>
    </div>

    <input
      bind:this={input}
      bind:value={text}
      type="text"
      placeholder={kind === 'reminder' ? 'Erinnerung, z. B. «Kunde anrufen 19:30»' : 'Aufgabe, z. B. «Aufsatz fr M294 45min»'}
      aria-label={kind === 'reminder' ? 'Erinnerung erfassen' : 'Hausaufgabe erfassen'}
      autocomplete="off"
      spellcheck="false"
    />

    {#if canSubmit}
      <button class="submit" type="submit" aria-label="Speichern" title="Hinzufügen (Enter)">
        <Icon name="check" size={14} stroke={2.3} />
      </button>
    {/if}
  </form>

  {#if previewMeta.length}
    <p class="parsed" aria-live="polite">{previewMeta.join(' · ')}</p>
  {/if}
</div>

<style>
  .capture {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .quick {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 4px 6px 4px 5px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--c-fill, var(--surface));
    transition: border-color 140ms ease, background-color 140ms ease;
  }
  .quick:focus-within {
    border-color: color-mix(in srgb, var(--accent) 55%, var(--rule));
    background: var(--surface);
  }
  .mode-switch {
    display: inline-flex;
    flex: none;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: var(--c-fill);
  }
  .mode-switch button {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ink-3);
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .mode-switch button:hover {
    color: var(--ink);
  }
  .mode-switch button.on {
    background: var(--surface);
    color: var(--accent-strong);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.14);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    outline: none;
  }
  input::placeholder {
    color: var(--ink-3);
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
    transition: opacity 120ms ease;
  }
  .submit:hover {
    opacity: 0.9;
  }
  .submit:focus-visible,
  .mode-switch button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .parsed {
    margin: 0;
    padding: 0 6px;
    color: var(--accent-strong);
    font-size: 11.5px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
