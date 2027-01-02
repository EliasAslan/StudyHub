<script>
  /**
   * Unified Exam create/edit dialog — Paper Index Card language across mobile
   * and desktop (borderless title + subject ink bar, direct-tap inline calendar,
   * subject-dot pills, hairline disclosure & grade section, crisp footer).
   */
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import TimeField from './TimeField.svelte';
  import { appState, moduleColors, createExam, updateExam, deleteExam, restoreEntity } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, addDays, formatDate } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { examConflicts, examConflictText, lessonsOnDate, nextLessonDateForModule, toMinutes } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import { hapticTap } from '../services/vfx.js';
  import { trayReveal, stampPop } from '../services/motion.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';
  import NumberStepper from './NumberStepper.svelte';
  import SmartInput from './SmartInput.svelte';
  import Icon from './Icon.svelte';
  import ItemNotes from './ItemNotes.svelte';
  import { navigate } from '../router.js';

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
  let calOpen = false;
  let detailsOpen = false;
  let saveBtn = null;
  let stopPop = null;

  function revealTray(node) {
    const stop = trayReveal(node, { y: 6, scale: 0.97, duration: 0.22 });
    return { destroy: () => stop() };
  }

  onDestroy(() => {
    stopPop?.();
  });

  $: modules = $appState.modules || [];
  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: tomorrow = addDays(today, 1);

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
    calOpen = false;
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

  $: parsed = !exam
    ? parseCapture(form.title, $appState, dayNow, {
        allow: { date: !dateTouched, time: !timeTouched, module: !moduleTouched, estimate: false, important: false },
        overrides: smartOverrides,
      })
    : null;

  $: effectiveDate = (!exam && !dateTouched && parsed?.dueDate) ? parsed.dueDate : form.date;
  $: shownTime = (!timeTouched && parsed?.time) || form.time || '';
  $: shownModule = (!moduleTouched && parsed?.moduleId) || form.moduleId || '';
  $: activeModule = shownModule ? modules.find((m) => m.id === shownModule) : null;
  $: activeAccent = activeModule ? $moduleColors.get(activeModule.id) || 'var(--danger)' : 'var(--danger)';
  $: nextLesson = shownModule ? nextLessonDateForModule($appState, shownModule, today) : null;
  $: inOneWeek = addDays(today, 7);
  $: detailsCount = (shownTime ? 1 : 0) + (form.durationMinutes ? 1 : 0) + (form.notes?.trim() ? 1 : 0);
  $: dateWarning = effectiveDate ? examConflictText(examConflicts($appState, { id: exam?.id || '', date: effectiveDate })) : '';
  $: showResult = Boolean(exam) || Boolean(effectiveDate && effectiveDate <= today);

  function shortDateLabel(key) {
    if (!key) return 'Datum wählen';
    if (key === today) return 'Heute';
    if (key === tomorrow) return 'Morgen';
    return formatDate(key, 'short');
  }

  function close() {
    open = false;
    dispatch('close');
  }

  function pickDate(pickedDate) {
    hapticTap(6);
    form.date = pickedDate;
    dateTouched = true;
    calOpen = false;
    const modId = shownModule;
    if (modId && pickedDate && (!timeTouched || !form.durationMinutes)) {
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

  function toggleModule(id) {
    hapticTap(6);
    form.moduleId = shownModule === id ? '' : id;
    moduleTouched = true;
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
    stopPop?.();
    stopPop = stampPop(saveBtn, { from: 0.92, peak: 1.05 });
    toast(exam ? 'Prüfung gespeichert' : 'Prüfung erfasst');
    dispatch('saved', saved);
    if (keepOpen && !exam) {
      form = { ...blankForm(), moduleId: finalModuleId || '' };
      smartOverrides = {};
      dateTouched = false;
      timeTouched = false;
      calOpen = false;
      moduleTouched = Boolean(finalModuleId);
      tick().then(() => titleInput?.focus?.());
      return;
    }
    open = false;
    dispatch('close');
  }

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

<Modal {open} title={exam ? 'Prüfung' : 'Neue Prüfung'} on:close={close}>
  <form class="paper-form" style:--comp-accent={activeAccent} id={uid} on:submit|preventDefault={() => save(false)}>
    <!-- Paper Index Card Header -->
    <div class="card-canvas">
      <span class="ink-bar" aria-hidden="true"></span>
      <div class="canvas-fields">
        <div class="title-wrap">
          <SmartInput
            bind:this={titleInput}
            ariaLabel="Titel der Prüfung"
            autofocus
            bind:value={form.title}
            bind:overrides={smartOverrides}
            tokens={parsed?.tokens || []}
            {modules}
            placeholder="Welche Prüfung? (z. B. FR 08:15 Mathe)"
          />
        </div>
        <p class="live-meta">
          {#if activeModule}
            <span class="meta-mod">
              <i style:background={$moduleColors.get(activeModule.id)} aria-hidden="true"></i>
              {activeModule.code || activeModule.title}
            </span>
            <span class="meta-sep" aria-hidden="true">·</span>
          {/if}
          <span>{shortDateLabel(effectiveDate)}</span>
          {#if shownTime}
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="mono">{shownTime}</span>
          {/if}
          {#if form.durationMinutes}
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="mono">{form.durationMinutes} Min</span>
          {/if}
        </p>
      </div>
    </div>

    <!-- Direct-tap Date Section -->
    <section class="section">
      <div class="section-head">
        <span class="section-label" id="{uid}-date-label">Datum</span>
        <button
          type="button"
          class="cal-toggle"
          class:open={calOpen}
          aria-expanded={calOpen}
          on:click={() => { hapticTap(6); calOpen = !calOpen; }}
        >
          <Icon name="calendar" size={14} />
          <span>{shortDateLabel(effectiveDate)}</span>
          <Icon name={calOpen ? 'chevronUp' : 'chevronDown'} size={13} />
        </button>
      </div>

      <div class="pill-row" role="group" aria-labelledby="{uid}-date-label">
        {#if nextLesson}
          <button type="button" class="pill" class:active={effectiveDate === nextLesson} on:click={() => pickDate(nextLesson)}>
            {activeModule?.code ? `Nächste ${activeModule.code}` : 'Nächste Lektion'}
          </button>
        {/if}
        <button type="button" class="pill" class:active={effectiveDate === tomorrow} on:click={() => pickDate(tomorrow)}>Morgen</button>
        <button type="button" class="pill" class:active={effectiveDate === inOneWeek} on:click={() => pickDate(inOneWeek)}>In 7 Tagen</button>
      </div>

      {#if calOpen}
        <div class="cal-tray" use:revealTray>
          <DatePicker
            inline
            required
            value={effectiveDate}
            moduleId={shownModule}
            showQuick={false}
            ariaLabel="Prüfungsdatum wählen"
            on:pick={(e) => pickDate(e.detail)}
          />
        </div>
      {/if}

      {#if dateWarning}
        <p class="date-warning" role="status"><Icon name="help" size={14} /> {dateWarning}</p>
      {/if}
    </section>

    <!-- Subject-dot Pills -->
    {#if !lockModule && modules.length}
      <section class="section">
        <span class="section-label">Fach</span>
        <div class="subject-wrap" role="group" aria-label="Fach wählen">
          {#each modules as m (m.id)}
            <button
              type="button"
              class="subject-pill"
              class:active={shownModule === m.id}
              aria-pressed={shownModule === m.id}
              on:click={() => toggleModule(m.id)}
            >
              <i style:background={$moduleColors.get(m.id)} aria-hidden="true"></i>
              <span>{m.code || m.title}</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <!-- Hairline Disclosure: Time, Duration & Preparation -->
    <div class="more-block">
      <button
        class="more-toggle"
        type="button"
        aria-expanded={detailsOpen}
        aria-controls="{uid}-details"
        on:click={() => { hapticTap(6); detailsOpen = !detailsOpen; }}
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
        <div class="more-body" id="{uid}-details" use:revealTray>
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

    <!-- Hairline Result Section (Zero Nested Box Soup) -->
    {#if showResult}
      <section class="section">
        <span class="section-label">Ergebnis</span>
        <div class="result-grid">
          <label class="field">
            <span>Note (1–6)</span>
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
      </section>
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
      <button class="btn next-btn" type="button" on:click={() => save(true)}>Weitere</button>
    {/if}
    <button class="btn btn-primary" type="submit" form={uid} bind:this={saveBtn}>{exam ? 'Speichern' : 'Erfassen'}</button>
  </svelte:fragment>
</Modal>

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
    background: var(--comp-accent, var(--danger));
    transition: background-color 200ms var(--ease-out);
  }
  .canvas-fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .title-wrap :global(.smart-field) {
    min-height: 36px;
    padding: 2px 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.28;
  }
  .title-wrap :global(.smart-field:focus) {
    outline: none;
    box-shadow: none;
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

  .pill-row,
  .subject-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .pill,
  .subject-pill {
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
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 130ms var(--ease-out), border-color 130ms var(--ease-out), color 130ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .pill:active,
  .subject-pill:active {
    transform: scale(0.96);
  }
  .pill.active,
  .subject-pill.active {
    border-color: var(--comp-accent, var(--accent));
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 12%, var(--surface));
    color: var(--ink);
  }
  .subject-pill i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  .field em {
    font-style: normal;
    font-weight: 400;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .more-block {
    border-top: 1px solid var(--rule-soft);
    padding-top: 10px;
  }
  .more-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 2px;
    border: 0;
    background: none;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 140ms var(--ease-out);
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
    transition: transform 160ms var(--ease-out);
  }
  .more-chev.open {
    transform: rotate(180deg);
  }
  .more-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 10px;
  }
  .when-time {
    display: grid;
    grid-template-columns: 1fr 110px;
    gap: var(--space-3);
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
  .date-warning {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 2px 0 0;
    font-size: var(--text-xs);
    color: var(--warn);
  }
  .spacer {
    flex: 1;
  }
  .danger {
    color: var(--danger);
  }

  @media (hover: hover) and (pointer: fine) {
    .pill:not(.active):hover,
    .subject-pill:not(.active):hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
    .cal-toggle:not(.open):hover {
      background: var(--surface-2);
    }
    .more-toggle:hover {
      color: var(--ink);
    }
  }

  @media (pointer: coarse) {
    .pill,
    .subject-pill,
    .cal-toggle,
    .more-toggle {
      min-height: 44px;
    }
  }
  :global(:root[data-phone]) .pill,
  :global(:root[data-phone]) .subject-pill,
  :global(:root[data-phone]) .cal-toggle,
  :global(:root[data-phone]) .more-toggle {
    min-height: 44px;
  }

  @media (max-width: 540px) {
    .result-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 440px) {
    .next-btn {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ink-bar,
    .cal-tray,
    .pill,
    .subject-pill,
    .cal-toggle,
    .more-chev {
      animation: none;
      transition: opacity 140ms ease-out;
    }
  }
</style>
