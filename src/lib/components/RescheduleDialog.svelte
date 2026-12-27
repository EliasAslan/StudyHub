<script>
  /** Move a homework's due date: quick targets or any date. */
  import { createEventDispatcher } from 'svelte';
  import { appState, updateHomework } from '../stores/app.js';
  import { formatDate } from '../data/dates.js';
  import { rescheduleTargets } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';

  export let open = false;
  export let hw = null;

  const dispatch = createEventDispatcher();
  let custom = '';
  let wasOpen = false;

  $: handleOpen(open);
  function handleOpen(isOpen) {
    if (isOpen && !wasOpen) (custom = hw?.dueDate || '');
    wasOpen = isOpen;
  }
  $: targets = hw ? rescheduleTargets($appState, hw) : [];

  function move(date) {
    if (!hw || !date) return;
    const before = hw.dueDate || null;
    updateHomework(hw.id, { dueDate: date });
    toast(`Fällig ${formatDate(date, 'short')}`, {
      action: { label: 'Rückgängig', fn: () => updateHomework(hw.id, { dueDate: before }) },
    });
    dispatch('close');
  }
</script>

<Modal {open} title="Verschieben" on:close={() => dispatch('close')}>
  {#if hw}
    <p class="muted small what">{hw.title}</p>
    <div class="targets">
      {#each targets as t (t.key)}
        <button class="target" type="button" on:click={() => move(t.date)}>
          <span>{t.label}</span>
          <span class="mono muted small">{formatDate(t.date, 'short')}</span>
        </button>
      {/each}
    </div>
    <div class="field">
      <span id="reschedule-date-label">Anderes Datum</span>
      <DatePicker bind:value={custom} ariaLabelledby="reschedule-date-label" />
    </div>
  {/if}
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => dispatch('close')}>Abbrechen</button>
    <button class="btn btn-primary" type="button" disabled={!custom || custom === hw?.dueDate} on:click={() => move(custom)}>Übernehmen</button>
  </svelte:fragment>
</Modal>

<style>
  .what {
    margin: 0 0 var(--space-3);
  }
  .targets {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: var(--space-4);
  }
  .target {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .target:hover,
  .target:focus-visible {
    border-color: var(--accent);
  }
</style>
