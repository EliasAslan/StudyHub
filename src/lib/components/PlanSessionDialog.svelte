<script>
  /**
   * Plan or edit a study session — Paper Index Card language across mobile
   * and desktop (borderless title + subject ink bar, direct-tap 7-day strip +
   * inline mini-calendar, crisp duration pills, clean footer).
   */
  import { createEventDispatcher, onDestroy } from 'svelte';
  import TimeField from './TimeField.svelte';
  import { appState, moduleColors, createSession, updateSession, deleteSession, restoreEntity } from '../stores/app.js';
  import { todayKey, addDays, formatDate, relativeDayLabel, weekdayShort, parseDateKey } from '../data/dates.js';
  import { sessionConflicts, conflictText, firstFreeStart, formatMinutes, dayLoad, sessionsFor } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import { hapticTap } from '../services/vfx.js';
  import { trayReveal, stampPop } from '../services/motion.js';
  import { focusPath } from '../stores/viewPrefs.js';
  import Modal from './Modal.svelte';
  import AppointmentDialog from './AppointmentDialog.svelte';
  import { isAppointment } from '../data/appointments.js';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { planningState } from '../stores/planning.js';
  import DatePicker from './DatePicker.svelte';
  import Icon from './Icon.svelte';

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
  let calOpen = false;
  let wasOpen = false;
  let saveBtn = null;
  let stopPop = null;

  function revealTray(node) {
    const stop = trayReveal(node, { y: 6, scale: 0.97, duration: 0.22 });
    return { destroy: () => stop() };
  }

  onDestroy(() => {
    stopPop?.();
  });

  $: today = todayKey();
  $: tomorrow = addDays(today, 1);
  $: hw = (session?.homeworkId || homeworkId) ? ($appState.homework || []).find((h) => h.id === (session?.homeworkId || homeworkId)) : null;
  $: exam = (session?.examId || examId) ? ($appState.exams || []).find((e) => e.id === (session?.examId || examId)) : null;
  $: linkedTitle = hw?.title || exam?.title || '';
  $: effectiveModId = session?.moduleId || moduleId || hw?.moduleId || exam?.moduleId || '';
  $: activeModule = effectiveModId ? ($appState.modules || []).find((m) => m.id === effectiveModId) : null;
  $: activeAccent = activeModule ? $moduleColors.get(activeModule.id) || 'var(--accent)' : 'var(--accent)';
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
    calOpen = false;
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

  function shortDateLabel(key) {
    if (!key) return 'Tag wählen';
    if (key === today) return 'Heute';
    if (key === tomorrow) return 'Morgen';
    return formatDate(key, 'short');
  }

  function pickDay(nextDay, closeCal = false) {
    hapticTap(6);
    day = nextDay;
    if (closeCal) calOpen = false;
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
    stopPop?.();
    stopPop = stampPop(saveBtn, { from: 0.92, peak: 1.05 });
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
    hapticTap(8);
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
<Modal {open} title={session ? 'Lernzeit' : 'Lernzeit planen'} focusDialog={!!session} on:close={close}>
  <form class="paper-form" style:--comp-accent={activeAccent} id={uid} on:submit|preventDefault={() => save(false)}>
    <!-- Paper Index Card Header -->
    <div class="card-canvas">
      <span class="ink-bar" aria-hidden="true"></span>
      <div class="canvas-fields">
        {#if linkedTitle}
          <p class="linked-title">{linkedTitle}</p>
          <p class="live-meta">
            {#if activeModule}
              <span class="meta-mod">
                <i style:background={$moduleColors.get(activeModule.id)} aria-hidden="true"></i>
                {activeModule.code || activeModule.title}
              </span>
              <span class="meta-sep" aria-hidden="true">·</span>
            {/if}
            <span>{hw ? 'Hausaufgabe' : 'Prüfung'}</span>
            {#if exam?.date}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span>{formatDate(exam.date, 'short')}{#if relativeDayLabel(exam.date)} ({relativeDayLabel(exam.date)}){/if}</span>
            {/if}
            {#if existingSessions.length}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{existingSessions.length} geplant</span>
            {/if}
          </p>
        {:else}
          <input
            class="title-input"
            type="text"
            bind:value={title}
            data-autofocus
            placeholder="Woran willst du lernen?"
            aria-label="Titel der Lernzeit"
          />
          <p class="live-meta">
            {#if activeModule}
              <span class="meta-mod">
                <i style:background={$moduleColors.get(activeModule.id)} aria-hidden="true"></i>
                {activeModule.code || activeModule.title}
              </span>
              <span class="meta-sep" aria-hidden="true">·</span>
            {/if}
            <span>{shortDateLabel(day)}</span>
            {#if time}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{time}</span>
            {/if}
            {#if mins > 0}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{formatMinutes(mins)}</span>
            {/if}
          </p>
        {/if}
      </div>
    </div>

    <!-- Direct-tap Day Selection -->
    <section class="section">
      <div class="section-head">
        <span class="section-label" id="{uid}-day-label">Tag & Beginn</span>
        <button
          type="button"
          class="cal-toggle"
          class:open={calOpen}
          aria-expanded={calOpen}
          on:click={() => { hapticTap(6); calOpen = !calOpen; }}
        >
          <Icon name="calendar" size={14} />
          <span>{shortDateLabel(day)}</span>
          <Icon name={calOpen ? 'chevronUp' : 'chevronDown'} size={13} />
        </button>
      </div>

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
              <strong class="sd-num mono">{d.num}</strong>
              <span class="sd-free mono">{d.freeMinutes > 0 ? formatMinutes(d.freeMinutes) : 'voll'}</span>
              {#if d.hasThis}<i class="sd-dot" aria-label="Bereits eingeplant"></i>{/if}
            </button>
          {/each}
        </div>
      {/if}

      {#if calOpen}
        <div class="cal-tray" use:revealTray>
          <DatePicker
            inline
            required
            value={day}
            moduleId={effectiveModId}
            ariaLabel="Tag wählen"
            on:pick={(e) => pickDay(e.detail, true)}
          />
        </div>
      {/if}

      <div class="time-row">
        <div class="field time-field">
          <span id="{uid}-time-label">Beginn</span>
          <TimeField value={time} ariaLabelledby="{uid}-time-label" optional describedby="session-time-hint" on:change={(e) => { time = e.detail; timeManual = true; }} />
        </div>
        <div class="time-actions">
          {#if suggestion && suggestion !== time}
            <button class="pill mono" type="button" on:click={() => { hapticTap(6); time = suggestion; timeManual = true; }}>
              Frei ab {suggestion}
            </button>
          {/if}
          {#if time}
            <button class="pill subtle" type="button" on:click={() => { hapticTap(6); time = ''; timeManual = true; }}>
              Ohne Zeit
            </button>
          {/if}
        </div>
      </div>

      {#if !time}
        <p class="hint" id="session-time-hint">Ohne Uhrzeit steht die Lernzeit als «ungeplant» beim Tag.</p>
      {/if}
    </section>

    <!-- Duration Section -->
    <section class="section">
      <span class="section-label">Dauer</span>
      <div class="pill-row">
        {#each LENGTHS as len}
          <button
            class="pill mono"
            class:active={Number(minutes) === len}
            type="button"
            aria-pressed={Number(minutes) === len}
            on:click={() => { hapticTap(6); minutes = len; }}
          >
            {formatMinutes(len)}
          </button>
        {/each}
        <input
          class="est-input mono"
          type="number"
          min="5"
          max="600"
          step="5"
          bind:value={minutes}
          aria-label="Dauer in Minuten"
          placeholder="Min"
        />
      </div>
      {#if load}
        <p class="hint mono">An diesem Tag: {formatMinutes(load.plannedMinutes)} geplant · {formatMinutes(load.freeMinutes)} frei</p>
      {/if}
      {#if problems}<p class="warn" role="status">{problems}</p>{/if}
    </section>

    {#if session}
      <section class="section">
        <span class="section-label">Status</span>
        <div class="pill-row" role="group" aria-label="Status">
          {#if session.status === 'planned'}
            <a class="pill focus-pill" href={'#' + focusPath('session', session.id)} on:click={close}>
              <Icon name="focus" size={14} /> Fokus starten
            </a>
          {/if}
          {#if session.status !== 'done'}
            <button class="pill" type="button" on:click={() => setStatus('done')}>Erledigt</button>
          {/if}
          {#if session.status === 'planned'}
            <button class="pill subtle" type="button" on:click={() => setStatus('skipped')}>Auslassen</button>
          {/if}
          {#if session.status !== 'planned'}
            <button class="pill" type="button" on:click={() => setStatus('planned')}>Wieder planen</button>
          {/if}
        </div>
        {#if session.focusedMinutes}<p class="hint mono">Fokussiert: {formatMinutes(session.focusedMinutes)}</p>{/if}
      </section>
    {/if}
  </form>

  <svelte:fragment slot="footer">
    {#if session}
      <button class="btn btn-ghost danger" type="button" on:click={remove}>
        <Icon name="trash" size={15} /> Löschen
      </button>
    {/if}
    <span class="spacer"></span>
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    {#if !session}
      <button class="btn next-btn" type="button" disabled={!canSave} on:click={() => save(true)}>Weitere</button>
    {/if}
    <button class="btn btn-primary" type="submit" form={uid} bind:this={saveBtn} disabled={!canSave}>{session ? 'Speichern' : 'Planen'}</button>
  </svelte:fragment>
</Modal>
{/if}

<style>
  .paper-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .card-canvas {
    position: relative;
    display: flex;
    padding: 2px 0 2px 14px;
  }
  .ink-bar {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--comp-accent, var(--accent));
    transition: background-color 200ms var(--ease-out);
  }
  .canvas-fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }
  .title-input {
    width: 100%;
    min-height: 36px;
    padding: 2px 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.25;
    outline: none;
  }
  .title-input::placeholder {
    color: var(--ink-3);
    font-weight: 500;
  }
  .linked-title {
    margin: 0;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.15rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.28;
  }
  .live-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .meta-mod {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ink);
    font-weight: 600;
  }
  .meta-mod i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .meta-sep {
    color: var(--ink-3);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--rule-soft);
  }
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .section-label {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
    letter-spacing: 0.01em;
  }
  .cal-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-chip);
    background: var(--surface-sunken);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .cal-toggle:active {
    transform: scale(0.96);
  }
  .cal-toggle.open {
    background: var(--ink);
    color: var(--surface);
  }
  .cal-tray {
    padding: 10px;
    border-radius: var(--radius-card);
    background: var(--glass-bg);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
  }

  .day-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(50px, 1fr));
    gap: 6px;
  }
  .strip-day {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    min-height: 58px;
    padding: 6px 2px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-control);
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: border-color 130ms var(--ease-out), background-color 130ms var(--ease-out), color 130ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .strip-day:active {
    transform: scale(0.95);
  }
  .strip-day.active {
    border-color: var(--comp-accent, var(--accent));
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 12%, var(--surface));
    color: var(--ink);
  }
  .strip-day.full {
    opacity: 0.55;
  }
  .sd-wd {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--ink-3);
  }
  .strip-day.active .sd-wd {
    color: var(--ink-2);
  }
  .sd-num {
    font-size: 0.9375rem;
    font-weight: 650;
    line-height: 1.15;
  }
  .sd-free {
    font-size: 10px;
    color: var(--ink-3);
  }
  .sd-dot {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--comp-accent, var(--accent));
  }

  .time-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px;
  }
  .time-field {
    flex: 0 1 150px;
    min-width: 120px;
  }
  .time-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-bottom: 2px;
  }

  .pill-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-chip);
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 130ms var(--ease-out), border-color 130ms var(--ease-out), color 130ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .pill:active {
    transform: scale(0.96);
  }
  .pill.subtle {
    border-color: transparent;
    background: var(--surface-sunken);
    color: var(--ink-3);
  }
  .pill.active {
    border-color: var(--comp-accent, var(--accent));
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 12%, var(--surface));
    color: var(--ink);
  }
  .focus-pill {
    border-color: transparent;
    background: var(--accent-soft);
    color: var(--accent-strong);
  }

  .est-input {
    width: 72px;
    min-height: 36px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
    outline: none;
  }
  .est-input:focus {
    border-color: var(--accent);
    background: var(--surface);
  }

  .hint {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .warn {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--danger);
  }
  .spacer {
    flex: 1;
  }
  .danger {
    color: var(--danger);
  }

  @media (hover: hover) and (pointer: fine) {
    .strip-day:not(.active):hover,
    .pill:not(.active):hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
    .cal-toggle:not(.open):hover {
      background: var(--surface-2);
    }
  }

  @media (pointer: coarse) {
    .pill,
    .est-input,
    .cal-toggle {
      min-height: 44px;
    }
    .est-input {
      font-size: 16px;
    }
  }
  :global(:root[data-phone]) .pill,
  :global(:root[data-phone]) .est-input,
  :global(:root[data-phone]) .cal-toggle {
    min-height: 44px;
  }

  @media (max-width: 440px) {
    .next-btn {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ink-bar,
    .cal-tray,
    .strip-day,
    .pill,
    .cal-toggle {
      animation: none;
      transition: opacity 140ms ease-out;
    }
  }
</style>
