<script>
  import { appState, deleteExam, restoreEntity, toggleHomework } from '../stores/app.js';
  import { todayKey, daysUntil, formatDate, formatDayMonth, relativeDayLabel } from '../data/dates.js';
  import { toast } from '../stores/toast.js';
  import { now as clockNow } from '../stores/clock.js';
  import { hint } from '../actions/hint.js';
  import ExamDialog from '../components/ExamDialog.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import { route, replacePath, navigate } from '../router.js';
  import { rowMenu } from '../stores/contextMenu.js';
  import PlanSessionDialog from '../components/PlanSessionDialog.svelte';
  import { revealItem } from '../actions/reveal.js';
  import { examPreparation, formatMinutes } from '../data/planning.js';
  import { notesForItem } from '../data/wikiLinks.js';
  import { noteLinkIndex } from '../stores/notes.js';
  import { notePath } from '../router.js';
  import { focusPath } from '../stores/viewPrefs.js';

  let open = false;
  let editing = null;
  let editFocus = null;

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
  // Plain average per module, the same rule as the overall "Schnitt" above.
  $: byModule = gradesByModule(graded, modules);
  function gradesByModule(list, _modules) {
    return Object.values(
      list.reduce((acc, e) => {
        const key = e.moduleId || '';
        const entry = (acc[key] ||= { key, label: moduleLabel(e) || 'Ohne Modul', sum: 0, count: 0 });
        entry.sum += e.grade;
        entry.count += 1;
        return acc;
      }, {}),
    )
      .map((m) => ({ ...m, avg: m.sum / m.count }))
      .sort((a, b) => a.label.localeCompare(b.label, 'de'));
  }
  $: pastUngraded = past.filter((e) => typeof e.grade !== 'number');
  $: pastGraded = past.filter((e) => typeof e.grade === 'number');
  let filterMod = null; // null = all, '' = ohne Modul, string = moduleId
  $: filteredUngraded = filterMod !== null ? pastUngraded.filter((e) => (e.moduleId || '') === filterMod) : pastUngraded;
  $: filteredGraded = filterMod !== null ? pastGraded.filter((e) => (e.moduleId || '') === filterMod) : pastGraded;

  function openHomeworkForExam(exam) {
    if (!exam?.moduleId) return [];
    return ($appState.homework || [])
      .filter((h) => !h.done && h.moduleId === exam.moduleId)
      .sort((a, b) => {
        const aBefore = a.dueDate && exam.date && a.dueDate <= exam.date ? 0 : 1;
        const bBefore = b.dueDate && exam.date && b.dueDate <= exam.date ? 0 : 1;
        if (aBefore !== bBefore) return aBefore - bBefore;
        return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
      });
  }

  function tickPrereq(hw) {
    toggleHomework(hw.id);
    if (!hw.done) {
      toast('Hausaufgabe erledigt', { action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) } });
    }
  }

  $: nextPrereq = next ? openHomeworkForExam(next) : [];

  // #/exams?id=<id> (from Kalender or Heute) lands on that exam.
  // The name check matters: this view stays up while the next one is loading.
  $: if ($route.name === 'exams' && $route.query?.id) {
    const id = $route.query.id;
    replacePath('/exams');
    revealItem(id);
  }

  /** One line per upcoming exam: learned, planned, notes. */
  $: prep = Object.fromEntries(
    upcoming.map((e) => [e.id, { ...examPreparation($appState, e, dayNow), notes: notesForItem($appState, 'exam', e.id, $noteLinkIndex) }]),
  );

  function byDateAsc(a, b) {
    if (a.date !== b.date) return (a.date || '') < (b.date || '') ? -1 : 1;
    return (a.time || '') < (b.time || '') ? -1 : 1;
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
    editFocus = null;
    open = true;
  }

  /** Open an exam; `focusOn` puts the cursor in the notes or the grade. */
  function openEdit(exam, focusOn = null) {
    editing = exam;
    editFocus = focusOn;
    open = true;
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
              { label: 'Lernzeit planen', icon: 'plan', run: () => (planExam = exam.id) },
              { label: 'Notiz dazu schreiben', icon: 'notes', run: () => navigate(`/notes/new?for=exam:${exam.id}`) },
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

  function fmtAvg(value) {
    return value.toFixed(2).replace(/0$/, '');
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

<div class="page task-page">
  <header class="page-head">
    <h1>Prüfungen</h1>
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
      <article class="next" class:soon={daysUntil(next.date, dayNow) <= 1} data-item-id={next.id} use:rowMenu={examMenu(next)}>
        <button class="next-open" type="button" on:click={() => openEdit(next)}>
          <span class="countdown">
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
            <span class="prep">
              <span class="prep-part" class:none={!prep[next.id].done}><strong>{prep[next.id].done ? formatMinutes(prep[next.id].done) : 'Noch nicht'}</strong> gelernt</span>
              <span class="prep-part" class:none={!prep[next.id].planned}><strong>{prep[next.id].planned ? formatMinutes(prep[next.id].planned) : 'Nichts'}</strong> geplant</span>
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
        {#if nextPrereq.length}
          <div class="prereq-list" aria-label="Vor der Prüfung erledigen">
            <div class="prereq-head">
              <span>Vor der Prüfung erledigen</span>
              <a href={`#/homework?module=${next.moduleId}`}>Alle {nextPrereq.length}</a>
            </div>
            <ul>
              {#each nextPrereq.slice(0, 4) as item (item.id)}
                <li>
                  <button class="prereq-tick" type="button" aria-label={`Erledigt: ${item.title}`} on:click={() => tickPrereq(item)}>
                    <span class="prereq-box" aria-hidden="true"></span>
                  </button>
                  <span class="prereq-title">{item.title}</span>
                  {#if item.dueDate}
                    <span class="prereq-due mono">{relativeDayLabel(item.dueDate, dayNow) || formatDate(item.dueDate, 'short')}</span>
                  {/if}
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        <div class="next-actions">
          <a class="btn btn-sm" href={`#${focusPath('exam', next.id)}`}>
            <Icon name="focus" size={15} /> Lernen
          </a>
          <button class="btn btn-sm btn-ghost" type="button" on:click={() => (planExam = next.id)}>
            <Icon name="plan" size={14} /> Lernzeit planen
          </button>
          {#each prep[next.id].notes.slice(0, 3) as note (note.id)}
            <a class="btn btn-sm btn-ghost" href={`#${notePath(note.id)}`}><Icon name="notes" size={14} /> {note.title}</a>
          {/each}
          <a class="btn btn-sm btn-ghost" href={`#/notes/new?for=exam:${next.id}`}><Icon name="plus" size={14} /> Notiz</a>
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
            {@const hw = openHomeworkForExam(exam).length}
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
                      <span class="has-notes"><Icon name="notes" size={12} /> Vorbereitung</span>
                    {/if}
                    {#if prep[exam.id].done}<span>{formatMinutes(prep[exam.id].done)} gelernt</span>{/if}
                    {#if prep[exam.id].planned}<span>{formatMinutes(prep[exam.id].planned)} geplant</span>{/if}
                    {#if prep[exam.id].notes.length}<span>{prep[exam.id].notes.length === 1 ? '1 Notiz' : `${prep[exam.id].notes.length} Notizen`}</span>{/if}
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
              {#if hw}
                <a
                  class="hw-badge mono"
                  href={`#/homework?module=${exam.moduleId}`}
                  title={homeworkLabel(hw)}
                >{hw} offen</a>
              {/if}
              <button
                class="icon-btn icon-btn-sm"
                type="button"
                aria-label={`Lernzeit planen: ${exam.title}`}
                use:hint={{ text: 'Lernzeit planen' }}
                on:click={() => (planExam = exam.id)}
              >
                <Icon name="plan" size={15} />
              </button>
              <a
                class="icon-btn icon-btn-sm"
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
      {#if byModule.length > 1}
        <div class="grade-ledger" role="group" aria-label="Noten nach Modul filtern">
          <button class="ledger-item" class:active={filterMod === null} type="button" aria-pressed={filterMod === null} on:click={() => (filterMod = null)}>
            <span class="mod-name">Alle</span>
            {#if average !== null}<strong class="mono">{fmtAvg(average)}</strong>{/if}
          </button>
          {#each byModule as m (m.key)}
            <button class="ledger-item" class:active={filterMod === m.key} type="button" aria-pressed={filterMod === m.key} on:click={() => (filterMod = filterMod === m.key ? null : m.key)}>
              <span class="mod-name">{m.label}</span>
              <strong class="mono {gradeBand(m.avg)}">{fmtAvg(m.avg)}</strong>
              <span class="mod-count mono">{m.count}</span>
            </button>
          {/each}
        </div>
      {/if}

      {#if filteredUngraded.length}
        <div class="past-group">
          <h3 class="past-sub">Note fehlt <span class="count mono">{filteredUngraded.length}</span></h3>
          <div class="card list">
            {#each filteredUngraded as exam (exam.id)}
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
                    </span>
                  </span>
                </button>
                <button class="add-grade" type="button" on:click={() => openEdit(exam, 'grade')}>Note eintragen</button>
              </div>
            {/each}
          </div>
        </div>
      {/if}

      {#if filteredGraded.length}
        <div class="past-group">
          {#if filteredUngraded.length}<h3 class="past-sub">Benotet <span class="count mono">{filteredGraded.length}</span></h3>{/if}
          <div class="card list">
            {#each filteredGraded as exam (exam.id)}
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
                  <span class="grade mono {gradeBand(exam.grade)}">
                    {gradeLabel(exam.grade)}<span class="sr-only"> von 6</span>
                  </span>
                </button>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </section>
  {/if}
</div>

{#if planExam}<PlanSessionDialog open examId={planExam} on:close={() => (planExam = null)} on:saved={(e) => { if (!e.detail?.keepOpen) planExam = null; }} />{/if}

<ExamDialog {open} exam={editing} focusOn={editFocus} on:close={() => (open = false)} />

<style>
  .prereq-list {
    margin: 0 var(--space-4) var(--space-3);
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-2);
  }
  .prereq-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-2);
  }
  .prereq-head a {
    color: var(--ink-3);
    font-weight: 500;
    text-decoration: none;
  }
  .prereq-head a:hover {
    color: var(--ink);
    text-decoration: underline;
  }
  .prereq-list ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .prereq-list li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--text-sm);
    color: var(--ink);
  }
  .prereq-tick {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    flex: none;
  }
  .prereq-box {
    width: 15px;
    height: 15px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 4px;
    background: var(--surface);
    transition: border-color var(--motion-quick), background-color var(--motion-quick);
  }
  .prereq-tick:hover .prereq-box {
    border-color: var(--accent);
  }
  .prereq-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .prereq-due {
    flex: none;
    font-size: 11px;
    color: var(--ink-3);
  }
  .hw-badge {
    flex: none;
    padding: 2px 8px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: 11px;
    text-decoration: none;
    white-space: nowrap;
    transition: border-color var(--motion-quick), color var(--motion-quick);
  }
  .hw-badge:hover {
    border-color: var(--rule-strong);
    color: var(--ink);
  }
  .grade-ledger {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: var(--space-3);
  }
  .ledger-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-xs);
    cursor: pointer;
    transition: border-color 140ms var(--ease-out), background-color 140ms var(--ease-out), color 140ms var(--ease-out);
  }
  .ledger-item:hover {
    border-color: var(--rule-strong);
    color: var(--ink);
  }
  .ledger-item.active {
    border-color: var(--accent);
    background: var(--surface-2);
    color: var(--ink);
  }
  .ledger-item strong.good { color: var(--ok); }
  .ledger-item strong.bad { color: var(--danger); }
  .ledger-item .mod-count {
    color: var(--ink-3);
    font-size: 11px;
  }
  .past-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .past-group + .past-group {
    margin-top: var(--space-4);
  }
  .past-sub {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
  }
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    width: 100%;
    max-width: var(--page-width);
    margin-inline: auto;
  }
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4);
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
    font-family: var(--font-mono);
    font-size: 1.75rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    letter-spacing: -0.02em;
  }
  .cd-unit {
    margin-top: 2px;
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .cd-unit.solo {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 600;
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
    font-family: var(--font-mono);
    font-size: var(--text-base);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  .month {
    margin-top: 2px;
    font-size: 0.6875rem;
    font-weight: 500;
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
    color: var(--ink-2);
  }
  .rel-pill {
    flex: none;
    padding: 0 4px;
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .grade {
    flex: none;
    min-width: 44px;
    padding: 4px 10px;
    border-radius: var(--radius-2);
    background: var(--surface-2);
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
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
  .prep {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-top: 6px;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .prep-part strong {
    color: var(--ink);
    font-weight: 600;
  }
  .prep-part.none strong {
    color: inherit;
    font-weight: 400;
  }
</style>
