<script>
  /**
   * Unified Exam create/edit dialog — single source of truth across Exams,
   * Calendar, ModuleDetail, Home/Shell quick capture, and Phone CommandCenter.
   */
  import { createEventDispatcher, tick } from 'svelte';
  import TimeField from './TimeField.svelte';
  import { appState, createExam, updateExam, deleteExam, restoreEntity } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, addDays } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { examConflicts, examConflictText, lessonsOnDate, toMinutes } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';
  import NumberStepper from './NumberStepper.svelte';
  import SmartInput from './SmartInput.svelte';
  import Icon from './Icon.svelte';
  import ItemNotes from './ItemNotes.svelte';
  import { navigate } from '../router.js';
  import DueSuggestions from './DueSuggestions.svelte';

  export let open = false;
  export let exam = null;
  export let initialDate = '';
  export let initialModuleId = '';
  /** For a new exam: title and time typed elsewhere (calendar quick add). */
  export let initialTitle = '';
  export let initialTime = '';
  export let lockModule = false;
  export let focusOn = null;

  const dispatch = createEventDispatcher();
  const uid = `exam-dlg-${Math.random().toString(36).slice(2, 7)}`;

  let wasOpen = false;
  let titleInput;
  let form = blankForm();
  let gradeError = '';
  let notesInput;
  let gradeInput;
  let dateTouched = false;
  let timeTouched = false;
  let moduleTouched = false;
  let smartOverrides = {};
  let detailsOpen = false;

  $: modules = $appState.modules || [];
  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);

  function blankForm() {
    return {
      title: initialTitle || '',
      moduleId: initialModuleId || '',
      date: initialDate || addDays(todayKey(), 7),
      time: initialTime || '',
      durationMinutes: '',
      notes: '',
      grade: '',
      gradeNote: '',
    };
  }

  async function init() {
    gradeError = '';
    smartOverrides = {};
    if (exam) {
      form = {
        title: exam.title || '',
        moduleId: exam.moduleId || '',
        date: exam.date || '',
        time: exam.time || '',
        durationMinutes: exam.durationMinutes ? String(exam.durationMinutes) : '',
        notes: exam.notes || '',
        grade: typeof exam.grade === 'number' ? String(exam.grade) : '',
        gradeNote: exam.gradeNote || '',
      };
      dateTouched = true;
      timeTouched = true;
      moduleTouched = true;
      detailsOpen = Boolean(exam.time || exam.durationMinutes || exam.notes?.trim() || focusOn === 'notes');
    } else {
      form = blankForm();
      // A date from the context (calendar day) is a default: a date typed in the title still wins.
      dateTouched = false;
      timeTouched = false;
      moduleTouched = Boolean(initialModuleId || lockModule);
      detailsOpen = Boolean(initialTime || focusOn === 'notes');
    }
    if (focusOn) {
      await tick();
      setTimeout(() => (focusOn === 'grade' ? gradeInput : notesInput)?.focus(), 60);
    }
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    init();
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  // Smart writing active while creating a new exam
  $: parsed = !exam
    ? parseCapture(form.title, $appState, dayNow, {
        allow: { date: !dateTouched, time: !timeTouched, module: !moduleTouched, estimate: false, important: false },
        overrides: smartOverrides,
      })
    : null;

  $: effectiveDate = (!exam && !dateTouched && parsed?.dueDate) ? parsed.dueDate : form.date;
  $: shownTime = (!timeTouched && parsed?.time) || form.time || '';
  $: shownModule = (!moduleTouched && parsed?.moduleId) || form.moduleId || '';
  $: detailsCount = (shownTime ? 1 : 0) + (form.durationMinutes ? 1 : 0) + (form.notes?.trim() ? 1 : 0);
  $: dateWarning = effectiveDate ? examConflictText(examConflicts($appState, { id: exam?.id || '', date: effectiveDate })) : '';
  $: showResult = Boolean(exam) || Boolean(effectiveDate && effectiveDate <= today);

  function close() {
    open = false;
    dispatch('close');
  }

  $: recentSubjects = (() => {
    if (exam || lockModule) return [];
    const seen = new Set();
    const out = [];
    for (const off of [0, -1, -2, -3]) {
      const k = addDays(today, off);
      const dayLabel = off === 0 ? 'Heute' : off === -1 ? 'Gestern' : '';
      if (!dayLabel) {
        const d = new Date(`${k}T12:00:00`);
        if (d.getDay() === 0 || d.getDay() === 6) continue;
      }
      for (const l of lessonsOnDate($appState, k)) {
        if (!l.moduleId || seen.has(l.moduleId)) continue;
        const m = modules.find((x) => x.id === l.moduleId);
        if (!m) continue;
        seen.add(l.moduleId);
        out.push({ id: m.id, label: m.code || m.title });
      }
      if (out.length >= 6) break;
    }
    return out.slice(0, 6);
  })();

  function applySuggestedDate(pickedDate) {
    form.date = pickedDate;
    dateTouched = true;
    const modId = shownModule;
    if (modId && (!timeTouched || !form.durationMinutes)) {
      const match = lessonsOnDate($appState, pickedDate).find((l) => l.moduleId === modId);
      if (match) {
        if (!timeTouched && match.start) form.time = match.start;
        if (!form.durationMinutes && match.start && match.end) {
          const s = toMinutes(match.start);
          const e = toMinutes(match.end);
          if (s != null && e != null && e > s) form.durationMinutes = String(e - s);
        }
      }
    }
  }

  function save(keepOpen = false) {
    const gradeNumber = !showResult || form.grade === '' ? null : Number(form.grade);
    if (gradeNumber !== null && (Number.isNaN(gradeNumber) || gradeNumber < 1 || gradeNumber > 6)) {
      gradeError = 'Bitte eine Note zwischen 1 und 6 angeben.';
      gradeInput?.focus();
      return;
    }
    gradeError = '';

    const finalModuleId = shownModule || null;
    const finalDate = effectiveDate || '';
    const finalTime = shownTime;
    const rawTitle = !exam && parsed ? parsed.title : form.title.trim();
    const mod = finalModuleId ? modules.find((m) => m.id === finalModuleId) : null;
    const dur = form.durationMinutes !== '' && Number(form.durationMinutes) > 0 ? Number(form.durationMinutes) : null;

    const payload = {
      title: rawTitle || (mod ? `Prüfung ${mod.code || mod.title}` : 'Prüfung'),
      moduleId: finalModuleId,
      date: finalDate,
      time: finalTime,
      durationMinutes: dur,
      notes: form.notes,
      grade: gradeNumber,
      gradeNote: showResult ? form.gradeNote : '',
    };

    const saved = exam ? updateExam(exam.id, payload) : createExam(payload);
    toast(exam ? 'Prüfung gespeichert' : 'Prüfung erfasst');
    dispatch('saved', saved);
    if (keepOpen && !exam) {
      form = { ...blankForm(), moduleId: finalModuleId || '' };
      smartOverrides = {};
      dateTouched = false;
      timeTouched = false;
      moduleTouched = Boolean(finalModuleId);
      tick().then(() => titleInput?.focus?.());
      return;
    }
    open = false;
    dispatch('close');
  }

  /** Leaving for a note keeps what was changed here. */
  function openNote(path) {
    save();
    if (!open) navigate(path);
  }

  function remove() {
    if (!exam) return;
    const snapshot = { ...exam };
    deleteExam(exam.id);
    open = false;
    dispatch('deleted', snapshot);
    dispatch('close');
    toast('Prüfung gelöscht', {
      action: { label: 'Rückgängig', fn: () => restoreEntity('exams', snapshot) },
    });
  }
</script>

<Modal {open} title={exam ? 'Prüfung bearbeiten' : 'Neue Prüfung'} on:close={close}>
  <form class="exam-form" id={uid} on:submit|preventDefault={() => save(false)}>
    <div class="field">
      <span id="{uid}-title-label">Titel</span>
      <SmartInput
        bind:this={titleInput}
        ariaLabelledby="{uid}-title-label"
        autofocus
        bind:value={form.title}
        bind:overrides={smartOverrides}
        tokens={parsed?.tokens || []}
        {modules}
        placeholder="z. B. FR 08:15 Mathe oder LB1 Webapplikation"
      />
    </div>

    {#if !lockModule}
      <label class="field">
        <span>Modul</span>
        <select
          class="select"
          value={shownModule}
          on:change={(e) => {
            form.moduleId = e.currentTarget.value;
            moduleTouched = true;
          }}
        >
          <option value="">Kein Modul</option>
          {#each modules as m (m.id)}<option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>{/each}
        </select>
      </label>
    {/if}

    {#if recentSubjects.length}
      <div class="recent-subjects" role="group" aria-label="Kürzlich im Unterricht">
        <span class="recent-label">Kürzlich:</span>
        {#each recentSubjects as sub (sub.id)}
          <button
            class="chip"
            type="button"
            aria-pressed={shownModule === sub.id}
            on:click={() => {
              form.moduleId = sub.id;
              moduleTouched = true;
            }}
          >{sub.label}</button>
        {/each}
      </div>
    {/if}

    <div class="field">
      <span id="{uid}-date-label">Datum</span>
      <DatePicker ariaLabelledby="{uid}-date-label" value={effectiveDate} on:change={(e) => { form.date = e.detail; dateTouched = true; }} />
    </div>
    <DueSuggestions
      moduleId={(!exam && !moduleTouched && parsed?.moduleId) || form.moduleId}
      current={effectiveDate}
      on:pick={(e) => applySuggestedDate(e.detail)}
    />
    {#if dateWarning}<p class="date-warning" role="status"><Icon name="help" size={14} /> {dateWarning}</p>{/if}

    <div class="more-block">
      <button
        class="more-toggle"
        type="button"
        aria-expanded={detailsOpen}
        aria-controls="{uid}-details"
        on:click={() => (detailsOpen = !detailsOpen)}
      >
        <span>Uhrzeit & Vorbereitung</span>
        {#if detailsCount && !detailsOpen}
          <span class="more-badge mono">{detailsCount}</span>
        {/if}
        <span class="more-chev" class:open={detailsOpen} aria-hidden="true">
          <Icon name="chevronDown" size={14} />
        </span>
      </button>

      {#if detailsOpen}
        <div class="more-body" id="{uid}-details">
          <div class="when-time">
            <label class="field time">
              <span>Uhrzeit <em>optional</em></span>
              <TimeField value={shownTime} optional on:change={(e) => { form.time = e.detail; timeTouched = true; }} />
            </label>
            <label class="field dur">
              <span>Dauer <em>Min</em></span>
              <input class="input mono" type="number" min="15" max="360" step="15" bind:value={form.durationMinutes} placeholder="60" />
            </label>
          </div>

          <label class="field">
            <span>Vorbereitung <em>optional</em></span>
            <textarea
              class="textarea"
              bind:value={form.notes}
              bind:this={notesInput}
              rows="3"
              placeholder="Was kommt dran? Kapitel, Themen, Hilfsmittel…"
            ></textarea>
          </label>
        </div>
      {/if}
    </div>

    {#if exam}<ItemNotes kind="exam" id={exam.id} on:open={(e) => openNote(e.detail)} />{/if}

    {#if showResult}
      <fieldset class="result">
        <legend>Ergebnis</legend>
        <div class="result-grid">
          <label class="field">
            <span>Note (1–6, halbe Schritte)</span>
            <NumberStepper
              bind:value={form.grade}
              bind:inputEl={gradeInput}
              min={1}
              max={6}
              step={0.5}
              label="Note (1–6, halbe Schritte)"
              invalid={!!gradeError}
              describedBy={gradeError ? `${uid}-grade-error` : undefined}
              on:input={() => (gradeError = '')}
            />
            {#if gradeError}
              <span class="field-error" id="{uid}-grade-error" role="alert">{gradeError}</span>
            {/if}
          </label>
          <label class="field">
            <span>Notiz zur Note</span>
            <input class="input" bind:value={form.gradeNote} placeholder="z. B. gut vorbereitet" />
          </label>
        </div>
      </fieldset>
    {/if}
  </form>

  <svelte:fragment slot="footer">
    {#if exam}
      <button class="btn btn-ghost danger" type="button" on:click={remove}>
        <Icon name="trash" size={15} /> Löschen
      </button>
    {/if}
    <span class="spacer"></span>
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    {#if !exam}
      <button class="btn" type="button" on:click={() => save(true)}>Speichern & nächste</button>
    {/if}
    <button class="btn btn-primary" type="submit" form={uid}>{exam ? 'Speichern' : 'Erfassen'}</button>
  </svelte:fragment>
</Modal>

<style>
  .recent-subjects {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .recent-label {
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .exam-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .field em {
    font-style: normal;
    font-weight: 400;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .more-block {
    border-top: 1px solid var(--rule);
    padding-top: var(--space-2);
  }
  .more-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  @media (hover: hover) and (pointer: fine) {
    .more-toggle:hover {
      color: var(--ink);
    }
  }
  .more-badge {
    font-size: 0.6875rem;
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .more-chev {
    display: inline-flex;
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .more-chev.open {
    transform: rotate(180deg);
  }
  .more-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-2);
  }
  .when-time {
    display: grid;
    grid-template-columns: 1fr 110px;
    gap: var(--space-3);
  }
  @media (prefers-reduced-motion: reduce) {
    .more-toggle,
    .more-chev {
      transition: none;
    }
  }
  .result {
    margin: var(--space-2) 0 0;
    padding: var(--space-3) var(--space-4) var(--space-4);
    border: 1px solid var(--rule);
    border-radius: var(--radius-medium);
    background: var(--surface-2);
  }
  .result legend {
    padding: 0 6px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-2);
  }
  .result-grid {
    display: grid;
    grid-template-columns: minmax(0, 180px) minmax(0, 1fr);
    gap: var(--space-3);
  }
  .field-error {
    font-size: var(--text-xs);
    color: var(--danger);
    margin-top: 2px;
  }
  .spacer {
    flex: 1;
  }
  .danger {
    color: var(--danger);
  }
  @media (max-width: 540px) {
    .result-grid {
      grid-template-columns: 1fr;
    }
  }
  .date-warning {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: -4px 0 0;
    font-size: var(--text-sm);
    color: var(--warn);
  }
</style>
