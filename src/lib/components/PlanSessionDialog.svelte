<script>
  /**
   * Plan or edit a study session. Opened from homework, exams, the calendar
   * and home. With `session` it edits; otherwise it creates one for the
   * given homework/exam (or a free title).
   */
  import { createEventDispatcher } from 'svelte';
  import TimeField from './TimeField.svelte';
  import { appState, createSession, updateSession, deleteSession, restoreEntity } from '../stores/app.js';
  import { todayKey, addDays, formatDate, relativeDayLabel, weekdayShort, parseDateKey } from '../data/dates.js';
  import { sessionConflicts, conflictText, firstFreeStart, formatMinutes, dayLoad, sessionsFor } from '../data/planning.js';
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

  const uid = `plan-dlg-${Math.random().toString(36).slice(2, 7)}`;
  let title = '';
  let day = '';
  let time = '';
  let timeManual = false;
  let minutes = 45;
  let wasOpen = false;

  $: hw = (session?.homeworkId || homeworkId) ? ($appState.homework || []).find((h) => h.id === (session?.homeworkId || homeworkId)) : null;
  $: exam = (session?.examId || examId) ? ($appState.exams || []).find((e) => e.id === (session?.examId || examId)) : null;
  $: linkedTitle = hw?.title || exam?.title || '';
  $: existingSessions = exam ? sessionsFor($appState, 'exam', exam.id) : hw ? sessionsFor($appState, 'homework', hw.id) : [];

  $: dayStrip = (() => {
    const startKey = todayKey();
    const out = [];
    for (let i = 0; i < 7; i++) {
      const k = addDays(startKey, i);
      if (exam?.date && k > exam.date && i > 0) break;
      const dLoad = dayLoad($planningState, k);
      const hasThis = existingSessions.some((s) => s.date === k && s.status !== 'skipped');
      const dObj = parseDateKey(k);
      out.push({
        key: k,
        wd: i === 0 ? 'Heute' : weekdayShort(dObj),
        num: dObj.getDate(),
        freeMinutes: dLoad.freeMinutes,
        fits: dLoad.freeMinutes >= (Number(minutes) || 45),
        hasThis,
      });
    }
    return out;
  })();

  // Every place that opens an entry comes here; appointments have their own form.
  $: appointment = isAppointment(session);
  $: handleOpen(open);
  function handleOpen(isOpen) {
    if (isOpen && !wasOpen) init();
    wasOpen = isOpen;
  }

  function init() {
    timeManual = false;
    if (session) {
      title = session.title || '';
      day = session.date || todayKey();
      time = session.start || '';
      minutes = session.minutes || 45;
    } else {
      title = initialTitle || '';
      minutes = initialMinutes || hw?.estimateMinutes || (exam ? 60 : 45);
      if (date) {
        day = date;
      } else {
        const startKey = todayKey();
        let bestDay = startKey;
        for (let i = 0; i < 7; i++) {
          const k = addDays(startKey, i);
          if (exam?.date && k > exam.date && i > 0) break;
          if (firstFreeStart($planningState, k, minutes)) {
            bestDay = k;
            break;
          }
        }
        day = bestDay;
      }
      time = start || firstFreeStart($planningState, day, minutes) || '';
    }
  }

  function pickDay(nextDay) {
    day = nextDay;
    if (!timeManual && !session) {
      time = firstFreeStart($planningState, nextDay, Number(minutes) || 45) || '';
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

  function save(keepOpen = false) {
    if (!canSave) return;
    const patch = { date: day, start: time || '', minutes: Math.round(mins) };
    if (!linkedTitle) patch.title = title.trim();
    if (session) {
      updateSession(session.id, patch);
      toast('Lernzeit gespeichert');
    } else {
      createSession({ ...patch, homeworkId: hw?.id || null, examId: exam?.id || null, moduleId: moduleId || hw?.moduleId || exam?.moduleId || null, title: linkedTitle || title.trim() });
      toast('Lernzeit geplant');
    }
    const stayOpen = Boolean(keepOpen && !session);
    dispatch('saved', { keepOpen: stayOpen });
    if (stayOpen) {
      timeManual = false;
      const nextDay = addDays(day, 1);
      day = exam?.date && nextDay > exam.date ? day : nextDay;
      time = firstFreeStart($planningState, day, mins) || '';
      return;
    }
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
<Modal {open} title={session ? 'Lernzeit bearbeiten' : 'Lernzeit planen'} focusDialog={!!session} on:close={close}>
  <form class="stack" id={uid} on:submit|preventDefault={() => save(false)}>
    {#if linkedTitle}
      <p class="for">
        <span class="muted small">
          {hw ? 'Hausaufgabe' : 'Prüfung'}{#if exam?.date} · {formatDate(exam.date, 'short')}{#if relativeDayLabel(exam.date)} ({relativeDayLabel(exam.date)}){/if}{/if}{#if existingSessions.length} · {existingSessions.length} geplant{/if}
        </span>
        <strong>{linkedTitle}</strong>
      </p>
    {:else}
      <label class="field">
        <span>Woran?</span>
        <input class="input" bind:value={title} data-autofocus placeholder="z. B. Vokabeln wiederholen" />
      </label>
    {/if}

    {#if !session && dayStrip.length > 1}
      <div class="day-strip" role="group" aria-label="Freie Tage dieser Woche">
        {#each dayStrip as d (d.key)}
          <button
            class="strip-day"
            class:active={day === d.key}
            class:full={!d.fits}
            type="button"
            aria-pressed={day === d.key}
            on:click={() => pickDay(d.key)}
          >
            <span class="sd-wd">{d.wd}</span>
            <span class="sd-free mono">{d.freeMinutes > 0 ? formatMinutes(d.freeMinutes) : 'voll'}</span>
            {#if d.hasThis}<i class="sd-dot" aria-label="Bereits eingeplant"></i>{/if}
          </button>
        {/each}
      </div>
    {/if}

    <div class="row">
      <div class="field">
        <span id="{uid}-day-label">Tag</span>
        <DatePicker value={day} ariaLabelledby="{uid}-day-label" required on:change={(e) => pickDay(e.detail)} />
      </div>
      <div class="field time">
        <span id="{uid}-time-label">Beginn</span>
        <TimeField value={time} ariaLabelledby="{uid}-time-label" optional describedby="session-time-hint" on:change={(e) => { time = e.detail; timeManual = true; }} />
      </div>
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
        {#if session.status === 'planned'}<a class="btn btn-sm" href={'#' + focusPath('session', session.id)} on:click={close}>Fokus starten</a>{/if}
        {#if session.status !== 'done'}<button class="btn btn-sm" type="button" on:click={() => setStatus('done')}>Erledigt</button>{/if}
        {#if session.status === 'planned'}<button class="btn btn-sm" type="button" on:click={() => setStatus('skipped')}>Auslassen</button>{/if}
        {#if session.status !== 'planned'}<button class="btn btn-sm" type="button" on:click={() => setStatus('planned')}>Wieder planen</button>{/if}
      </div>
      {#if session.focusedMinutes}<p class="muted small">Fokussiert: {formatMinutes(session.focusedMinutes)}</p>{/if}
    {/if}
  </form>
  <svelte:fragment slot="footer">
    {#if session}
      <button class="btn btn-ghost danger" type="button" on:click={remove}>Löschen</button>
    {/if}
    <span class="spacer"></span>
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    {#if !session}
      <button class="btn" type="button" disabled={!canSave} on:click={() => save(true)}>Weitere einplanen</button>
    {/if}
    <button class="btn btn-primary" type="submit" form={uid} disabled={!canSave}>{session ? 'Speichern' : 'Planen'}</button>
  </svelte:fragment>
</Modal>
{/if}

<style>
  .spacer {
    flex: 1;
  }
  .day-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(56px, 1fr));
    gap: 6px;
  }
  .strip-day {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 4px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    cursor: pointer;
    transition: border-color var(--motion-quick), background-color var(--motion-quick), color var(--motion-quick);
  }
  .strip-day:hover {
    border-color: var(--rule-strong);
    color: var(--ink);
  }
  .strip-day.active {
    border-color: var(--accent);
    background: var(--surface-2);
    color: var(--ink);
  }
  .strip-day.full {
    opacity: 0.6;
  }
  .sd-wd {
    font-size: 11px;
    font-weight: 600;
  }
  .sd-free {
    font-size: 11px;
    color: var(--ink-3);
  }
  .sd-dot {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--accent);
  }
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
