<script>
  import { tick } from 'svelte';
  import { appState, createExam, updateExam, deleteExam, restoreEntity } from '../stores/app.js';
  import { todayKey, addDays, daysUntil, formatDate, formatDayMonth, relativeDayLabel } from '../data/dates.js';
  import { toast } from '../stores/toast.js';
  import { now as clockNow } from '../stores/clock.js';
  import { hint } from '../actions/hint.js';
  import Modal from '../components/Modal.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import DatePicker from '../components/DatePicker.svelte';
  import NumberStepper from '../components/NumberStepper.svelte';
  import { route, replacePath, navigate } from '../router.js';
  import { rowMenu } from '../stores/contextMenu.js';
  import PlanSessionDialog from '../components/PlanSessionDialog.svelte';
  import { revealItem } from '../actions/reveal.js';
  import { focusPath } from '../stores/viewPrefs.js';

  let open = false;
  let editing = null;
  let gradeError = '';
  let gradeInput = null;
  let notesInput = null;
  let form = blankForm();

  $: modules = $appState.modules || [];
  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: exams = $appState.exams || [];
  $: upcoming = exams.filter((e) => e.date && e.date >= today).sort(byDateAsc);
  $: past = exams.filter((e) => !e.date || e.date < today).sort((a, b) => byDateAsc(b, a));
  $: next = upcoming[0] || null;
  $: later = upcoming.slice(1);
  $: graded = exams.filter((e) => typeof e.grade === 'number');
  $: average = graded.length ? graded.reduce((sum, e) => sum + e.grade, 0) / graded.length : null;

  // The result (grade) only matters once the exam has taken place.
  $: showResult = !form.date || form.date <= today || form.grade !== '' || !!form.gradeNote;

  // Open homework per module, shown with each upcoming exam.
  $: openByModule = ($appState.homework || []).reduce((acc, h) => {
    if (!h.done && h.moduleId) acc[h.moduleId] = (acc[h.moduleId] || 0) + 1;
    return acc;
  }, {});

  // #/exams?id=<id> (from Kalender or Heute) lands on that exam.
  $: if ($route.query?.id) {
    const id = $route.query.id;
    replacePath('/exams');
    revealItem(id);
  }

  function byDateAsc(a, b) {
    if (a.date !== b.date) return (a.date || '') < (b.date || '') ? -1 : 1;
    return (a.time || '') < (b.time || '') ? -1 : 1;
  }

  function blankForm() {
    return { title: '', moduleId: '', date: addDays(todayKey(), 7), time: '', notes: '', grade: '', gradeNote: '' };
  }

  function moduleOf(exam) {
    return exam.moduleId ? modules.find((m) => m.id === exam.moduleId) : null;
  }

  function moduleLabel(exam) {
    const mod = moduleOf(exam);
    return mod ? mod.code || mod.title : '';
  }

  /** "Mo., 7. Dez. · 08:15" */
  function whenLabel(exam) {
    if (!exam.date) return 'ohne Datum';
    return [formatDate(exam.date, 'short'), exam.time].filter(Boolean).join(' · ');
  }

  /** The big countdown on the next exam: { num, unit }. */
  function countdown(exam) {
    const days = daysUntil(exam.date, dayNow);
    if (days === 0) return { num: '', unit: 'Heute' };
    if (days === 1) return { num: '', unit: 'Morgen' };
    return { num: String(days), unit: 'Tage' };
  }

  function homeworkLabel(n) {
    return `${n} ${n === 1 ? 'offene Aufgabe' : 'offene Aufgaben'}`;
  }

  function openCreate() {
    editing = null;
    gradeError = '';
    form = blankForm();
    open = true;
  }

  /** Open an exam; `focusOn` puts the cursor in the notes or the grade. */
  async function openEdit(exam, focusOn = null) {
    editing = exam;
    gradeError = '';
    form = {
      title: exam.title,
      moduleId: exam.moduleId || '',
      date: exam.date || '',
      time: exam.time || '',
      notes: exam.notes || '',
      grade: typeof exam.grade === 'number' ? String(exam.grade) : '',
      gradeNote: exam.gradeNote || '',
    };
    open = true;
    if (focusOn) {
      await tick();
      setTimeout(() => (focusOn === 'grade' ? gradeInput : notesInput)?.focus(), 60);
    }
  }

  function save() {
    const gradeNumber = !showResult || form.grade === '' ? null : Number(form.grade);
    if (gradeNumber !== null && (Number.isNaN(gradeNumber) || gradeNumber < 1 || gradeNumber > 6)) {
      gradeError = 'Bitte eine Note zwischen 1 und 6 angeben.';
      gradeInput?.focus();
      return;
    }
    gradeError = '';
    const mod = form.moduleId ? modules.find((m) => m.id === form.moduleId) : null;
    const payload = {
      title: form.title.trim() || (mod ? `Prüfung ${mod.code || mod.title}` : 'Prüfung'),
      moduleId: form.moduleId || null,
      date: form.date || '',
      time: form.time || '',
      notes: form.notes,
      grade: gradeNumber,
      gradeNote: showResult ? form.gradeNote : '',
    };
    if (editing) updateExam(editing.id, payload);
    else createExam(payload);
    open = false;
    toast(editing ? 'Prüfung gespeichert' : 'Prüfung erfasst');
  }

  let planExam = null;

  /** Right-click on an exam: everything the page offers for it in one menu. */
  function examMenu(exam) {
    const upcoming = exam.date >= todayKey(dayNow);
    return {
      label: `Aktionen für ${exam.title}`,
      items: () => [
        { label: 'Bearbeiten', icon: 'edit', run: () => openEdit(exam) },
        { label: 'Vorbereitung notieren', icon: 'notes', run: () => openEdit(exam, 'notes') },
        ...(upcoming
          ? [
              { separator: true },
              { label: 'Lernen mit Fokus', icon: 'focus', run: () => navigate(focusPath('exam', exam.id)) },
              { label: 'Lernzeit einplanen', icon: 'plan', run: () => (planExam = exam.id) },
            ]
          : [{ label: typeof exam.grade === 'number' ? 'Note ändern' : 'Note eintragen', icon: 'exams', run: () => openEdit(exam, 'grade') }]),
        { separator: true },
        { label: 'Löschen', icon: 'trash', danger: true, run: () => remove(exam) },
      ],
    };
  }

  function remove(exam) {
    const snapshot = { ...exam };
    deleteExam(exam.id);
    open = false;
    toast('Prüfung gelöscht', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          restoreEntity('exams', snapshot);
          toast('Wiederhergestellt');
        },
      },
    });
  }

  function gradeLabel(grade) {
    if (typeof grade !== 'number') return '';
    return Number.isInteger(grade) ? String(grade) : grade.toFixed(1);
  }

  /** Schulnoten: 6 ist am besten, 1 am schlechtesten. */
  function gradeBand(grade) {
    if (typeof grade !== 'number') return null;
    if (grade >= 5) return 'good';
    if (grade >= 4) return 'ok';
    return 'bad';
  }
</script>

<div class="page">
  <header class="page-head">
    <div>
      <h1>Prüfungen</h1>
      <p class="sub">Termine im Blick, Vorbereitung notiert, Noten danach.</p>
    </div>
    <button class="btn btn-primary" type="button" on:click={openCreate}>
      <Icon name="plus" size={16} /> Prüfung erfassen
    </button>
  </header>

  <section aria-labelledby="upcoming-title">
    <div class="section-title">
      <h2 id="upcoming-title">Demnächst</h2>
      <span class="count" aria-live="polite">{upcoming.length}</span>
      {#if !past.length && average !== null}
        <span class="avg">Schnitt <strong class="mono">{average.toFixed(2).replace(/0$/, '')}</strong></span>
      {/if}
    </div>

    {#if next}
      {@const cd = countdown(next)}
      {@const hw = next.moduleId ? openByModule[next.moduleId] : 0}
      <article class="next" class:soon={daysUntil(next.date, dayNow) <= 1} data-item-id={next.id} use:rowMenu={examMenu(next)}>
        <button class="next-open" type="button" on:click={() => openEdit(next)}>
          <span class="countdown" aria-hidden="true">
            {#if cd.num}<span class="cd-num mono">{cd.num}</span>{/if}
            <span class="cd-unit" class:solo={!cd.num}>{cd.unit}</span>
          </span>
          <span class="next-body">
            <span class="eyebrow">Nächste Prüfung</span>
            <span class="next-title">{next.title}</span>
            <span class="next-meta">
              {#if moduleLabel(next)}<span class="mod">{moduleLabel(next)}</span>{/if}
              <span>{whenLabel(next)}</span>
              {#if next.gradeNote}<span class="note">{next.gradeNote}</span>{/if}
            </span>
            {#if next.notes?.trim()}
              <span class="next-notes">{next.notes.trim()}</span>
            {/if}
          </span>
          {#if typeof next.grade === 'number'}
            <span class="grade mono {gradeBand(next.grade)}">
              {gradeLabel(next.grade)}<span class="sr-only"> von 6</span>
            </span>
          {/if}
        </button>
        <div class="next-actions">
          <a class="btn btn-sm" href={`#${focusPath('exam', next.id)}`}>
            <Icon name="focus" size={15} /> Lernen
          </a>
          {#if hw}
            <a class="btn btn-sm btn-ghost" href={`#/homework?module=${next.moduleId}`}>{homeworkLabel(hw)}</a>
          {/if}
          {#if !next.notes?.trim()}
            <button class="btn btn-sm btn-ghost" type="button" on:click={() => openEdit(next, 'notes')}>
              <Icon name="edit" size={14} /> Vorbereitung notieren
            </button>
          {/if}
        </div>
      </article>

      {#if later.length}
        <div class="card list later">
          {#each later as exam (exam.id)}
            {@const dm = formatDayMonth(exam.date)}
            {@const hw = exam.moduleId ? openByModule[exam.moduleId] : 0}
            <div class="exam-row" data-item-id={exam.id} use:rowMenu={examMenu(exam)}>
              <button class="exam-open" type="button" on:click={() => openEdit(exam)} use:hint={{ text: 'Bearbeiten' }}>
                <span class="date-block" aria-hidden="true">
                  <span class="day mono">{dm.day}</span>
                  <span class="month">{dm.month}</span>
                </span>
                <span class="exam-main">
                  <span class="title">{exam.title}</span>
                  <span class="meta">
                    {#if moduleLabel(exam)}<span class="mod">{moduleLabel(exam)}</span>{/if}
                    <span>{whenLabel(exam)}</span>
                    {#if exam.notes?.trim()}
                      <span class="has-notes" use:hint={{ text: exam.notes.trim().slice(0, 140) }}><Icon name="notes" size={12} /> Vorbereitung</span>
                    {/if}
                    {#if hw}<span>{homeworkLabel(hw)}</span>{/if}
                  </span>
                </span>
                {#if typeof exam.grade === 'number'}
                  <span class="grade mono {gradeBand(exam.grade)}">
                    {gradeLabel(exam.grade)}<span class="sr-only"> von 6</span>
                  </span>
                {:else}
                  <span class="rel-pill">{relativeDayLabel(exam.date, dayNow)}</span>
                {/if}
              </button>
              <a
                class="icon"
                href={`#${focusPath('exam', exam.id)}`}
                aria-label={`Lernen mit Fokus: ${exam.title}`}
                use:hint={{ text: 'Lernen mit Fokus' }}
              >
                <Icon name="focus" size={15} />
              </a>
            </div>
          {/each}
        </div>
      {/if}
    {:else}
      <EmptyState title="Keine Prüfung geplant" text="Datum festhalten, Vorbereitung notieren, Note später ergänzen." actionLabel="Prüfung erfassen" action={openCreate} />
    {/if}
  </section>

  {#if past.length}
    <section aria-labelledby="past-title">
      <div class="section-title">
        <h2 id="past-title">Vorbei</h2>
        <span class="count">{past.length}</span>
        {#if average !== null}
          <span class="avg">Schnitt <strong class="mono">{average.toFixed(2).replace(/0$/, '')}</strong></span>
        {/if}
      </div>
      <div class="card list">
        {#each past as exam (exam.id)}
          {@const dm = formatDayMonth(exam.date)}
          <div class="exam-row past" data-item-id={exam.id} use:rowMenu={examMenu(exam)}>
            <button class="exam-open" type="button" on:click={() => openEdit(exam)} use:hint={{ text: 'Bearbeiten' }}>
              <span class="date-block" aria-hidden="true">
                <span class="day mono">{dm.day}</span>
                <span class="month">{dm.month}</span>
              </span>
              <span class="exam-main">
                <span class="title">{exam.title}</span>
                <span class="meta">
                  {#if moduleLabel(exam)}<span class="mod">{moduleLabel(exam)}</span>{/if}
                  <span>{whenLabel(exam)}</span>
                  {#if exam.gradeNote}<span class="note">{exam.gradeNote}</span>{/if}
                </span>
              </span>
              {#if typeof exam.grade === 'number'}
                <span class="grade mono {gradeBand(exam.grade)}">
                  {gradeLabel(exam.grade)}<span class="sr-only"> von 6</span>
                </span>
              {/if}
            </button>
            {#if typeof exam.grade !== 'number'}
              <button class="add-grade" type="button" on:click={() => openEdit(exam, 'grade')}>Note eintragen</button>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/if}
</div>

{#if planExam}<PlanSessionDialog open examId={planExam} on:close={() => (planExam = null)} on:saved={() => (planExam = null)} />{/if}

<Modal open={open} title={editing ? 'Prüfung bearbeiten' : 'Neue Prüfung'} on:close={() => (open = false)}>
  <form class="exam-form" id="exam-form" on:submit|preventDefault={save}>
    <label class="field">
      <span>Titel</span>
      <input class="input" bind:value={form.title} data-autofocus placeholder="z. B. LB1 Webapplikation" autocomplete="off" />
    </label>
    <label class="field">
      <span>Modul</span>
      <select class="select" bind:value={form.moduleId}>
        <option value="">Kein Modul</option>
        {#each modules as m (m.id)}<option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>{/each}
      </select>
    </label>
    <div class="when">
      <div class="field">
        <span id="exam-date-label">Datum</span>
        <DatePicker ariaLabelledby="exam-date-label" bind:value={form.date} />
      </div>
      <label class="field time">
        <span>Uhrzeit <em>optional</em></span>
        <input class="input mono" type="time" bind:value={form.time} />
      </label>
    </div>
    <label class="field">
      <span>Vorbereitung <em>optional</em></span>
      <textarea
        class="textarea"
        bind:value={form.notes}
        bind:this={notesInput}
        rows="3"
        placeholder="Was kommt dran? Kapitel, Themen, Hilfsmittel …"
      ></textarea>
    </label>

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
              describedBy={gradeError ? 'exam-grade-error' : undefined}
              on:input={() => (gradeError = '')}
            />
            {#if gradeError}
              <span class="field-error" id="exam-grade-error" role="alert">{gradeError}</span>
            {/if}
          </label>
          <label class="field"><span>Notiz zur Note</span><input class="input" bind:value={form.gradeNote} placeholder="z. B. gut vorbereitet" /></label>
        </div>
      </fieldset>
    {/if}
  </form>
  <svelte:fragment slot="footer">
    {#if editing}
      <button class="btn btn-ghost danger" type="button" on:click={() => remove(editing)}>
        <Icon name="trash" size={15} /> Löschen
      </button>
    {/if}
    <span class="spacer"></span>
    <button class="btn btn-ghost" type="button" on:click={() => (open = false)}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="exam-form">{editing ? 'Speichern' : 'Erfassen'}</button>
  </svelte:fragment>
</Modal>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    max-width: 960px;
  }
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4);
  }
  .sub {
    margin-top: 2px;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .section-title {
    justify-content: flex-start;
    gap: var(--space-2);
  }
  .count {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .avg {
    margin-left: auto;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .avg strong {
    margin-left: 4px;
    color: var(--ink);
    font-weight: 650;
  }

  /* The next exam: one calm card with a countdown, like Jetzt on Heute. */
  .next {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-elevated);
  }
  .next-open {
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .next-open:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 4px;
  }
  .countdown {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 76px;
    height: 76px;
    flex: none;
    border-radius: var(--radius-3);
    background: var(--ev-exam-bg);
    color: var(--ev-exam);
  }
  .cd-num {
    font-size: 1.875rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.02em;
  }
  .cd-unit {
    margin-top: 2px;
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .cd-unit.solo {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 700;
  }
  .next-body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }
  .eyebrow {
    color: var(--ev-exam);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .next-title {
    font-size: 1.125rem;
    font-weight: 650;
    line-height: 1.3;
  }
  .next-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .next-meta > span + span::before {
    content: '·';
    margin-right: 8px;
    color: var(--ink-3);
    font-weight: 400;
  }
  .next-notes {
    display: -webkit-box;
    margin-top: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--surface-sunken);
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.45;
    white-space: pre-line;
    overflow: hidden;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
  }
  .next-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-left: calc(76px + var(--space-4));
  }
  .next-actions .btn {
    gap: 6px;
    text-decoration: none;
  }
  .mod {
    font-weight: 600;
    color: var(--ink-2);
  }

  /* The rest: a compact list. */
  .list {
    padding: var(--space-1);
  }
  .later {
    margin-top: var(--space-3);
  }
  .exam-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    border-radius: var(--radius-2);
    transition: background var(--motion-quick);
  }
  .exam-row + .exam-row::before {
    content: '';
    position: absolute;
    top: 0;
    left: 60px;
    right: 12px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .exam-row:hover::before,
  .exam-row:hover + .exam-row::before {
    opacity: 0;
  }
  .exam-row:hover {
    background: var(--surface-2);
  }
  .exam-open {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex: 1;
    min-width: 0;
    min-height: 60px;
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .exam-open:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
  }
  .date-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    flex: none;
    border-radius: var(--radius-2);
    background: var(--ev-exam-bg);
    color: var(--ev-exam);
  }
  .day {
    font-size: var(--text-base);
    font-weight: 700;
    line-height: 1;
  }
  .month {
    margin-top: 1px;
    font-size: 10px;
    font-weight: 600;
  }
  .past .date-block {
    background: var(--surface-2);
    color: var(--ink-3);
  }
  .past .title {
    color: var(--ink-2);
  }
  .exam-main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    min-width: 0;
  }
  .title {
    overflow: hidden;
    font-size: var(--text-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .meta > span + span::before {
    content: '·';
    margin-right: 8px;
    color: var(--ink-3);
    font-weight: 400;
  }
  .has-notes {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .note {
    font-style: italic;
  }
  .rel-pill {
    flex: none;
    padding: 0 4px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .grade {
    flex: none;
    min-width: 44px;
    padding: 5px 10px;
    border-radius: var(--radius-2);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 700;
    text-align: center;
  }
  .grade.good {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .grade.ok {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .grade.bad {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .add-grade {
    flex: none;
    margin-right: var(--space-2);
    padding: 6px 10px;
    border: 1px dashed var(--rule-strong);
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    transition: background var(--motion-quick), border-color var(--motion-quick), color var(--motion-quick);
  }
  .add-grade:hover {
    border-style: solid;
    background: var(--surface);
    color: var(--ink);
  }
  .icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex: none;
    margin-right: var(--space-1);
    border-radius: var(--radius-1);
    color: var(--ink-3);
  }
  .icon:hover {
    background: var(--surface);
    color: var(--ink);
  }

  /* The form: what matters before an exam first, the result only after. */
  .exam-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .field em {
    margin-left: 4px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-style: normal;
    font-weight: 400;
  }
  .when {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 140px;
    gap: var(--space-3);
  }
  .result {
    margin: 0;
    padding: var(--space-4) 0 0;
    border: 0;
    border-top: 1px solid var(--rule);
  }
  .result legend {
    float: left;
    width: 100%;
    margin-bottom: var(--space-3);
    padding: 0;
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .result-grid {
    clear: both;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .field-error {
    margin-top: 2px;
    color: var(--danger);
    font-size: var(--text-xs);
  }
  .spacer {
    flex: 1;
  }
  .danger {
    gap: 6px;
    color: var(--danger);
  }
  .danger:hover {
    background: var(--danger-soft);
  }

  @media (pointer: coarse) {
    .exam-open {
      min-height: 68px;
    }
    .icon {
      width: 44px;
      height: 44px;
    }
  }
  @media (max-width: 560px) {
    .next {
      padding: var(--space-3);
    }
    .countdown {
      width: 60px;
      height: 60px;
    }
    .cd-num {
      font-size: 1.5rem;
    }
    .next-actions {
      padding-left: 0;
    }
    .rel-pill {
      display: none;
    }
    .when,
    .result-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
