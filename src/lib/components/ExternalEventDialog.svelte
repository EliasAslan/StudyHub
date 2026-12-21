<script>
  /**
   * An event of the connected Google or Outlook calendar: rename it, move
   * it or delete it. Changes go straight to that calendar.
   */
  import { externalEventOpen } from '../stores/externalEvent.js';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { updateExternalEvent, deleteExternalEvent } from '../services/calendarSync/index.js';
  import { dateKey, addDays } from '../data/dates.js';
  import { toMinutes, fromMinutes } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';

  let title = '';
  let day = '';
  let lastDay = '';
  let from = '';
  let to = '';
  let allDay = false;
  let busy = false;
  let confirmDelete = false;
  let current = null;

  $: ev = $externalEventOpen;
  $: if (ev !== current) init(ev);

  function init(next) {
    current = next;
    confirmDelete = false;
    busy = false;
    if (!next) return;
    title = next.title || '';
    allDay = !!next.allDay;
    if (allDay) {
      day = next.date;
      lastDay = next.endDate && next.endDate > next.date ? addDays(next.endDate, -1) : next.date;
      from = '09:00';
      to = '10:00';
    } else {
      const s = new Date(next.startIso || next.start);
      const e = new Date(next.endIso || next.end);
      day = dateKey(s);
      lastDay = day;
      from = fromMinutes(s.getHours() * 60 + s.getMinutes());
      to = dateKey(e) === day ? fromMinutes(e.getHours() * 60 + e.getMinutes()) : '23:59';
    }
  }

  $: label = ev?.source === 'Outlook' ? 'Outlook' : 'Google Kalender';
  $: startMin = toMinutes(from);
  $: endMin = toMinutes(to);
  $: canSave = !!ev?.editable && !!title.trim() && !!day && (allDay ? lastDay >= day : startMin != null && endMin != null && endMin > startMin);

  function close() {
    externalEventOpen.set(null);
  }

  async function save() {
    if (!canSave || busy) return;
    busy = true;
    try {
      await updateExternalEvent(ev, { title: title.trim(), date: day, endDate: addDays(lastDay || day, 1), startMin, endMin, allDay });
      toast(`Termin in ${label} geändert`);
      close();
    } catch (e) {
      toast(e?.message || 'Ändern fehlgeschlagen.');
      busy = false;
    }
  }

  /** Entf: first press asks «Wirklich löschen?», the second deletes (no undo in Google/Outlook). */
  function deleteKey(event) {
    if (!ev || !isDeleteKey(event)) return;
    event.preventDefault();
    remove();
  }

  async function remove() {
    if (busy) return;
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    busy = true;
    try {
      await deleteExternalEvent(ev);
      toast(`Termin in ${label} gelöscht`);
      close();
    } catch (e) {
      toast(e?.message || 'Löschen fehlgeschlagen.');
      busy = false;
    }
  }
</script>

<svelte:window on:keydown={deleteKey} />

<Modal open={!!ev} title="Termin bearbeiten" focusDialog on:close={close}>
  {#if ev}
    <div class="stack">
      <p class="src muted small">Aus {label}{ev.recurring ? ' · Serientermin: Änderungen gelten nur für diesen Tag' : ''}</p>
      <label class="field">
        <span>Titel</span>
        <input class="input" bind:value={title} disabled={!ev.editable} data-autofocus />
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={allDay} disabled={!ev.editable} />
        <span>Ganztägig</span>
      </label>
      {#if allDay}
        <div class="row">
          <label class="field"><span>Von</span><DatePicker bind:value={day} required disabled={!ev.editable} /></label>
          <label class="field"><span>Bis</span><DatePicker bind:value={lastDay} required disabled={!ev.editable} /></label>
        </div>
      {:else}
        <div class="row three">
          <label class="field"><span>Tag</span><DatePicker bind:value={day} required disabled={!ev.editable} /></label>
          <label class="field"><span>Beginn</span><input class="input mono" type="time" step="300" bind:value={from} disabled={!ev.editable} /></label>
          <label class="field"><span>Ende</span><input class="input mono" type="time" step="300" bind:value={to} disabled={!ev.editable} /></label>
        </div>
      {/if}
      {#if !ev.editable}<p class="muted small">Eine Einladung von jemand anderem: nur löschen ist möglich.</p>{/if}
      <div class="actions">
        {#if ev.link}<a class="btn btn-sm btn-ghost" href={ev.link} target="_blank" rel="noopener">In {label} öffnen</a>{/if}
        <button class="btn btn-sm btn-ghost danger" type="button" disabled={busy} on:click={remove}>{confirmDelete ? 'Wirklich löschen?' : 'Löschen'}</button>
      </div>
    </div>
  {/if}
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="button" disabled={!canSave || busy} on:click={save}>Speichern</button>
  </svelte:fragment>
</Modal>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .src {
    margin: 0;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .row.three {
    grid-template-columns: 1fr 110px 110px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: space-between;
  }
  .danger {
    color: var(--danger, #c0392b);
  }
  @media (max-width: 480px) {
    .row,
    .row.three {
      grid-template-columns: 1fr;
    }
  }
</style>
