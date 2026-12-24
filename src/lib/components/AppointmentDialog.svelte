<script>
  /**
   * Create or edit a plain appointment kept in Study Hub. Events of a
   * connected Google or Outlook calendar have ExternalEventDialog.
   */
  import { createEventDispatcher } from 'svelte';
  import { createSession, updateSession, deleteSession, restoreEntity } from '../stores/app.js';
  import { todayKey } from '../data/dates.js';
  import { toMinutes, fromMinutes } from '../data/planning.js';
  import { appointmentExternal } from '../data/appointments.js';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';
  import TimeField from './TimeField.svelte';

  /** Edit this appointment, or null to create one. */
  export let session = null;
  /** For a new appointment: what is known already. */
  export let date = '';
  export let start = '';
  export let minutes = 60;
  export let initialTitle = '';
  export let initialLocation = '';
  export let initialDescription = '';

  const dispatch = createEventDispatcher();
  const DAY = 24 * 60;

  let title = session?.title ?? initialTitle;
  let day = session?.date || date || todayKey();
  let allDay = !(session ? session.start : start);
  let from = (session ? session.start : start) || '09:00';
  let to = endOf(from, (session ? session.minutes : minutes) || 60);
  let location = session?.external?.location ?? initialLocation;
  let description = session?.external?.description ?? initialDescription;

  /** An end at midnight is written 00:00. */
  function endOf(time, length) {
    const end = toMinutes(time) + (Number(length) || 60);
    return end >= DAY ? '00:00' : fromMinutes(end);
  }

  // A new begin keeps the length.
  let lastFrom = from;
  function beginChanged() {
    const old = lengthOf(lastFrom, to);
    if (toMinutes(from) != null) {
      if (old > 0) to = endOf(from, old);
      lastFrom = from;
    }
  }

  function lengthOf(a, b) {
    const end = b === '00:00' ? DAY : toMinutes(b);
    return (end ?? 0) - (toMinutes(a) ?? 0);
  }

  $: length = lengthOf(from, to);
  $: canSave = !!title.trim() && !!day && (allDay || length >= 5);

  function close() {
    dispatch('close');
  }

  function save() {
    if (!canSave) return;
    const patch = {
      title: title.trim(),
      date: day,
      start: allDay ? '' : from,
      minutes: allDay ? 60 : length,
      external: { ...session?.external, ...appointmentExternal({ location, description }) },
    };
    if (session) updateSession(session.id, patch);
    else createSession(patch);
    toast(session ? 'Termin aktualisiert' : 'Termin eingetragen');
    dispatch('saved');
    close();
  }

  function remove() {
    const snapshot = { ...session };
    deleteSession(session.id);
    toast('Termin gelöscht', { action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snapshot) } });
    close();
  }

  /** Entf or Rücktaste outside a text field deletes the open appointment. */
  function deleteKey(event) {
    if (!session || !isDeleteKey(event)) return;
    event.preventDefault();
    remove();
  }
</script>

<svelte:window on:keydown={deleteKey} />

<Modal open title={session ? 'Termin bearbeiten' : 'Neuer Termin'} focusDialog={!!session} on:close={close}>
  <div class="stack">
    <label class="field">
      <span>Titel</span>
      <input class="input" bind:value={title} maxlength="200" data-autofocus placeholder="z. B. Zahnarzt" />
    </label>
    <label class="check">
      <input type="checkbox" bind:checked={allDay} />
      <span>Ganztägig</span>
    </label>
    <div class="row" class:all-day={allDay}>
      <label class="field"><span>Tag</span><DatePicker bind:value={day} required /></label>
      {#if !allDay}
        <label class="field"><span>Beginn</span><TimeField bind:value={from} on:change={beginChanged} /></label>
        <label class="field"><span>Ende</span><TimeField bind:value={to} /></label>
      {/if}
    </div>
    {#if !allDay && length < 5}<p class="warn small" role="status">Das Ende muss nach dem Beginn liegen.</p>{/if}
    <label class="field">
      <span>Ort</span>
      <input class="input" bind:value={location} maxlength="300" />
    </label>
    <label class="field">
      <span>Beschreibung</span>
      <textarea class="textarea" rows="3" bind:value={description} maxlength="5000"></textarea>
    </label>
  </div>
  <svelte:fragment slot="footer">
    {#if session}<button class="btn btn-ghost danger" type="button" on:click={remove}>Löschen</button>{/if}
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="button" disabled={!canSave} on:click={save}>Speichern</button>
  </svelte:fragment>
</Modal>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 104px 104px;
    gap: var(--space-3);
  }
  .row.all-day {
    grid-template-columns: 1fr;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .warn {
    margin: 0;
    color: var(--danger);
  }
  .danger {
    margin-right: auto;
    color: var(--danger);
  }
  @media (max-width: 480px) {
    .row {
      grid-template-columns: 1fr 1fr;
    }
    .row > :global(:first-child) {
      grid-column: 1 / -1;
    }
  }
</style>
