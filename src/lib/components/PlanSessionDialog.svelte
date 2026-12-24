<script>
  /**
   * Plan or edit a study session. Opened from homework, exams, the calendar
   * and home. With `session` it edits; otherwise it creates one for the
   * given homework/exam (or a free title).
   */
  import { createEventDispatcher } from 'svelte';
  import TimeField from './TimeField.svelte';
  import { appState, createSession, updateSession, deleteSession, restoreEntity } from '../stores/app.js';
  import { todayKey } from '../data/dates.js';
  import { sessionConflicts, conflictText, firstFreeStart, formatMinutes, dayLoad } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import { focusPath } from '../stores/viewPrefs.js';
  import Modal from './Modal.svelte';
  import AppointmentDialog from './AppointmentDialog.svelte';
  import { isAppointment } from '../data/appointments.js';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { planningState } from '../stores/planning.js';
  import DatePicker from './DatePicker.svelte';

  export let open = false;
  /** Edit this session, or null to create. */
  export let session = null;
  /** For a new session: what it is for. */
  export let homeworkId = null;
  export let examId = null;
  export let date = '';
  export let start = '';
  /** For a new session: what was typed in the calendar's quick add. */
  export let initialTitle = '';
  export let initialMinutes = 0;
  export let moduleId = '';

  const dispatch = createEventDispatcher();
  const LENGTHS = [25, 45, 60, 90];

  let title = '';
  let day = '';
  let time = '';
  let minutes = 45;
  let wasOpen = false;

  $: hw = (session?.homeworkId || homeworkId) ? ($appState.homework || []).find((h) => h.id === (session?.homeworkId || homeworkId)) : null;
  $: exam = (session?.examId || examId) ? ($appState.exams || []).find((e) => e.id === (session?.examId || examId)) : null;
  $: linkedTitle = hw?.title || exam?.title || '';

  // Every place that opens an entry comes here; appointments have their own form.
  $: appointment = isAppointment(session);
  $: handleOpen(open);
  function handleOpen(isOpen) {
    if (isOpen && !wasOpen) init();
    wasOpen = isOpen;
  }

  function init() {
    if (session) {
      title = session.title || '';
      day = session.date || todayKey();
      time = session.start || '';
      minutes = session.minutes || 45;
    } else {
      title = initialTitle || '';
      day = date || todayKey();
      minutes = initialMinutes || hw?.estimateMinutes || (exam ? 60 : 45);
      time = start || firstFreeStart($planningState, day, minutes) || '';
    }
  }

  $: draft = { id: session?.id || '__draft', date: day, start: time, minutes: Number(minutes) || 0, homeworkId: hw?.id || null, examId: exam?.id || null };
  $: problems = conflictText(sessionConflicts($planningState, draft));
  $: load = day ? dayLoad($planningState, day) : null;
  $: suggestion = day ? firstFreeStart($planningState, day, Number(minutes) || 45) : '';
  $: mins = Number(minutes) || 0;
  $: canSave = !!day && mins >= 5 && mins <= 600 && (!!linkedTitle || !!title.trim());

  function close() {
    dispatch('close');
  }

  function save() {
    if (!canSave) return;
    const patch = { date: day, start: time || '', minutes: Math.round(mins) };
    if (!linkedTitle) patch.title = title.trim();
    if (session) {
      updateSession(session.id, patch);
      toast('Lernzeit aktualisiert');
    } else {
      createSession({ ...patch, homeworkId: hw?.id || null, examId: exam?.id || null, moduleId: moduleId || null, title: linkedTitle || title.trim() });
      toast('Lernzeit geplant');
    }
    dispatch('saved');
    close();
  }

  function setStatus(status) {
    if (!session) return;
    updateSession(session.id, { status });
    toast(status === 'done' ? 'Lernzeit erledigt' : status === 'skipped' ? 'Lernzeit ausgelassen' : 'Lernzeit wieder geplant');
    close();
  }

  /** Entf or Rücktaste outside a text field deletes the open Lernzeit. */
  function deleteKey(event) {
    if (!open || !session || appointment || !isDeleteKey(event)) return;
    event.preventDefault();
    remove();
  }

  function remove() {
    if (!session) return;
    const snapshot = { ...session };
    deleteSession(session.id);
    toast('Lernzeit gelöscht', { action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snapshot) } });
    close();
  }
</script>

<svelte:window on:keydown={deleteKey} />

{#if appointment}
{#if open}<AppointmentDialog {session} on:close={close} on:saved />{/if}
{:else}
<Modal {open} title={session ? 'Lernzeit bearbeiten' : 'Lernzeit einplanen'} focusDialog={!!session} on:close={close}>
  <div class="stack">
    {#if linkedTitle}
      <p class="for"><span class="muted small">{hw ? 'Hausaufgabe' : 'Prüfung'}</span><strong>{linkedTitle}</strong></p>
    {:else}
      <label class="field">
        <span>Woran?</span>
        <input class="input" bind:value={title} data-autofocus placeholder="z. B. Vokabeln wiederholen" />
      </label>
    {/if}
    <div class="row">
      <label class="field">
        <span>Tag</span>
        <DatePicker bind:value={day} required />
      </label>
      <label class="field time">
        <span>Beginn</span>
        <TimeField bind:value={time} optional describedby="session-time-hint" />
      </label>
    </div>
    <p class="hint" id="session-time-hint">
      {#if !time}Ohne Uhrzeit steht die Lernzeit als «ungeplant» beim Tag.{/if}
      {#if suggestion && suggestion !== time}
        <button class="link-btn" type="button" on:click={() => (time = suggestion)}>Frei ab {suggestion}</button>
      {/if}
      {#if time}<button class="link-btn" type="button" on:click={() => (time = '')}>Uhrzeit entfernen</button>{/if}
    </p>
    <fieldset class="field">
      <legend>Dauer</legend>
      <div class="chips">
        {#each LENGTHS as len}
          <button class="chip" type="button" aria-pressed={Number(minutes) === len} on:click={() => (minutes = len)}>{formatMinutes(len)}</button>
        {/each}
        <label class="custom">
          <input class="input mono" type="number" min="5" max="600" step="5" bind:value={minutes} aria-label="Dauer in Minuten" />
          <span class="muted small">Min</span>
        </label>
      </div>
    </fieldset>
    {#if load}
      <p class="muted small">An diesem Tag: {formatMinutes(load.plannedMinutes)} geplant · {formatMinutes(load.freeMinutes)} frei</p>
    {/if}
    {#if problems}<p class="warn small" role="status">{problems}</p>{/if}
    {#if session}
      <div class="status-row" role="group" aria-label="Status">
        {#if session.status === 'planned'}<a class="btn btn-sm btn-primary" href={'#' + focusPath('session', session.id)} on:click={close}>Fokus starten</a>{/if}
        {#if session.status !== 'done'}<button class="btn btn-sm" type="button" on:click={() => setStatus('done')}>Erledigt</button>{/if}
        {#if session.status === 'planned'}<button class="btn btn-sm" type="button" on:click={() => setStatus('skipped')}>Auslassen</button>{/if}
        {#if session.status !== 'planned'}<button class="btn btn-sm" type="button" on:click={() => setStatus('planned')}>Wieder planen</button>{/if}
        <button class="btn btn-sm btn-ghost danger" type="button" on:click={remove}>Löschen</button>
      </div>
      {#if session.focusedMinutes}<p class="muted small">Fokussiert: {formatMinutes(session.focusedMinutes)}</p>{/if}
    {/if}
  </div>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="button" disabled={!canSave} on:click={save}>{session ? 'Speichern' : 'Einplanen'}</button>
  </svelte:fragment>
</Modal>
{/if}

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .for {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 140px;
    gap: var(--space-3);
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
  }
  legend {
    font-size: var(--text-sm);
    font-weight: 600;
    margin-bottom: 6px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .custom {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .custom .input {
    width: 76px;
  }
  .hint {
    margin: -6px 0 0;
    font-size: var(--text-xs, 0.78rem);
    color: var(--ink-3);
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .link-btn {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .warn {
    margin: 0;
    color: var(--danger, #c0392b);
  }
  .status-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .danger {
    color: var(--danger, #c0392b);
  }
  @media (max-width: 480px) {
    .row {
      grid-template-columns: 1fr;
    }
  }
</style>
