<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { appState, moduleColors, deleteExam, restoreEntity, toggleHomework } from '../stores/app.js';
  import { animateEntrance, morphSwap, trayReveal } from '../services/motion.js';
  import { todayKey, daysUntil, formatDate, formatDayMonth, relativeDayLabel, weekdayShort, parseDateKey } from '../data/dates.js';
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
  import { examPreparation } from '../data/planning.js';
  import { notesForItem } from '../data/wikiLinks.js';
  import { noteLinkIndex } from '../stores/notes.js';
  import { notePath } from '../router.js';
  import { focusPath } from '../stores/viewPrefs.js';

  let open = false;
  let editing = null;
  let editFocus = null;
  let heroDetailsOpen = false;
  let lastNextId = null;
  let pageEl = null;
  let detailsBodyEl = null;
  let pastGroupsEl = null;
  let cleanupEntrance = () => {};
  let cleanupDetails = () => {};
  let cleanupFilter = () => {};
  let lastFilterMod = undefined;

  onMount(() => {
    if (pageEl) {
      cleanupEntrance = animateEntrance(pageEl, ['.page-head', 'section']);
    }
  });

  onDestroy(() => {
    cleanupEntrance();
    cleanupDetails();
    cleanupFilter();
  });

  function syncHeroDetails(isOpen) {
    if (!isOpen) return;
    tick().then(() => {
      if (!heroDetailsOpen || !detailsBodyEl) return;
      cleanupDetails();
      cleanupDetails = trayReveal(detailsBodyEl, { y: 4 });
    });
  }

  function syncFilterMod(next) {
    if (next === lastFilterMod) return;
    const prev = lastFilterMod;
    lastFilterMod = next;
    if (prev !== undefined && pastGroupsEl) {
      cleanupFilter();
      cleanupFilter = morphSwap(pastGroupsEl, 0, { blur: 2, duration: 0.2 });
    }
  }

  $: syncHeroDetails(heroDetailsOpen);
  $: syncFilterMod(filterMod);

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
  $: if ((next?.id || null) !== lastNextId) {
    lastNextId = next?.id || null;
    heroDetailsOpen = false;
  }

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

  function moduleColorOf(exam) {
    return exam?.moduleId ? $moduleColors.get(exam.moduleId) || '' : '';
  }

  /** "Mo., 7. Dez. · 08:15" */
  function whenLabel(exam) {
    if (!exam.date) return 'ohne Datum';
    return [formatDate(exam.date, 'short'), exam.time].filter(Boolean).join(' · ');
  }

  /** Compact time/weekday for rows that already show a date block. */
  function rowWhenLabel(exam) {
    if (!exam.date) return 'ohne Datum';
    const d = parseDateKey(exam.date);
    const wd = d ? weekdayShort(d) : '';
    return [wd, exam.time].filter(Boolean).join(' · ');
  }

  /** Compact countdown pill on the hero card. */
  function countdownPill(exam) {
    const days = daysUntil(exam.date, dayNow);
    if (days === 0) return 'Heute';
    if (days === 1) return 'Morgen';
    return `in ${days} Tagen`;
  }

  function fmtHours(minutes) {
    if (!minutes) return '0';
    return (minutes / 60).toFixed(1).replace(/\.0$/, '');
  }

  function displayTitle(text) {
    const s = String(text || '').trim();
    if (!s) return '';
    return /^[a-zäöü]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function prepProgressLabel(p) {
    const doneMin = p?.done || 0;
    const totalMin = doneMin + (p?.planned || 0);
    if (!totalMin) return '0/4 Blöcke geplant';
    if (totalMin >= 60) return `${fmtHours(doneMin)} / ${fmtHours(totalMin)} h gelernt`;
    return `${doneMin} / ${totalMin} Min. gelernt`;
  }

  function prepRunway(p) {
    const doneMin = p?.done || 0;
    const plannedMin = p?.planned || 0;
    const totalMin = doneMin + plannedMin;
    if (!totalMin) return [];
    // 1 segment per ~30 min block, clamped to 4..8 blocks for visual clarity.
    const totalBlocks = Math.max(4, Math.min(8, Math.round(totalMin / 30)));
    const doneBlocks = Math.min(totalBlocks, Math.round((doneMin / totalMin) * totalBlocks));
    return Array.from({ length: totalBlocks }, (_, i) => (i < doneBlocks ? 'done' : 'planned'));
  }

  function detailSummary(exam, prereq, notes) {
    const parts = [];
    if (exam?.notes?.trim()) parts.push('Stoffnotiz');
    if (prereq.length) parts.push(`${prereq.length} ${prereq.length === 1 ? 'Aufgabe' : 'Aufgaben'}`);
    if (notes.length) parts.push(`${notes.length} ${notes.length === 1 ? 'Notiz' : 'Notizen'}`);
    return parts.join(' · ');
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

<div class="page task-page" bind:this={pageEl}>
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
      {@const nextPrep = prep[next.id]}
      {@const nextNotes = nextPrep.notes}
      {@const hasRichDetail = Boolean(next.notes?.trim() || nextPrereq.length)}
      {@const summaryText = hasRichDetail ? detailSummary(next, nextPrereq, nextNotes) : ''}
      {@const runway = prepRunway(nextPrep)}
      {@const nextColor = moduleColorOf(next)}
      <article class="next" class:soon={daysUntil(next.date, dayNow) <= 1} data-item-id={next.id} use:rowMenu={examMenu(next)}>
        <button class="next-open" type="button" on:click={() => openEdit(next)}>
          <span class="next-top">
            <span class="cd-badge" class:urgent={daysUntil(next.date, dayNow) <= 1}>{countdownPill(next)}</span>
            <span class="next-meta">
              {#if moduleLabel(next)}
                <span class="mod">
                  {#if nextColor}<i class="mod-dot" style:background={nextColor} aria-hidden="true"></i>{/if}
                  {moduleLabel(next)}
                </span>
                <span class="sep" aria-hidden="true">·</span>
              {/if}
              <span>{whenLabel(next)}</span>
              {#if next.gradeNote}
                <span class="sep" aria-hidden="true">·</span>
                <span class="note">{next.gradeNote}</span>
              {/if}
            </span>
            {#if typeof next.grade === 'number'}
              <span class="grade mono {gradeBand(next.grade)}">
                {gradeLabel(next.grade)}<span class="sr-only"> von 6</span>
              </span>
            {/if}
          </span>
          <span class="next-title">{displayTitle(next.title)}</span>
          <span class="prep-meter">
            {#if runway.length}
              <span class="prep-runway" aria-hidden="true">
                {#each runway as seg, i (i)}
                  <span class="runway-seg {seg}"></span>
                {/each}
              </span>
            {/if}
            <span class="prep-label" class:muted={nextPrep.done + nextPrep.planned === 0}>
              {prepProgressLabel(nextPrep)}
            </span>
          </span>
        </button>

        <div class="next-actions">
          <a class="btn btn-sm btn-primary next-primary-cta" href={`#${focusPath('exam', next.id)}`}>
            <Icon name="focus" size={15} /> Lernen
          </a>
          <div class="next-secondary-actions">
            <button class="next-text-btn strong" type="button" on:click={() => (planExam = next.id)}>
              <Icon name="plan" size={14} /> Lernzeit planen
            </button>
            {#if !hasRichDetail}
              {#each nextNotes.slice(0, 2) as note (note.id)}
                <a class="next-text-btn" href={`#${notePath(note.id)}`}><Icon name="notes" size={14} /> {note.title}</a>
              {/each}
            {/if}
            <a class="next-text-btn" href={`#/notes/new?for=exam:${next.id}`}><Icon name="plus" size={14} /> Notiz</a>
          </div>
        </div>

        {#if hasRichDetail}
          <div class="hero-details">
            <button
              class="details-toggle"
              type="button"
              aria-expanded={heroDetailsOpen}
              aria-controls="next-exam-details"
              on:click={() => (heroDetailsOpen = !heroDetailsOpen)}
            >
              <span class="details-summary">{summaryText}</span>
              <span class="details-chev" class:open={heroDetailsOpen} aria-hidden="true">
                <Icon name="chevronDown" size={15} />
              </span>
            </button>
            {#if heroDetailsOpen}
              <div class="details-body" id="next-exam-details" bind:this={detailsBodyEl}>
                {#if next.notes?.trim()}
                  <p class="next-notes">{next.notes.trim()}</p>
                {/if}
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
                {#if nextNotes.length}
                  <div class="linked-notes">
                    {#each nextNotes.slice(0, 4) as note (note.id)}
                      <a class="note-chip" href={`#${notePath(note.id)}`}>
                        <Icon name="notes" size={13} />
                        <span>{note.title}</span>
                      </a>
                    {/each}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </article>

      {#if later.length}
        <div class="card list later">
          {#each later as exam (exam.id)}
            {@const dm = formatDayMonth(exam.date)}
            {@const hw = openHomeworkForExam(exam).length}
            {@const modColor = moduleColorOf(exam)}
            <div class="exam-row" data-item-id={exam.id} use:rowMenu={examMenu(exam)}>
              <button class="exam-open" type="button" on:click={() => openEdit(exam)} use:hint={{ text: 'Bearbeiten' }}>
                <span class="date-block" aria-hidden="true">
                  <span class="day mono">{dm.day}</span>
                  <span class="month">{dm.month}</span>
                </span>
                <span class="exam-main">
                  <span class="title">{displayTitle(exam.title)}</span>
                  <span class="meta">
                    {#if moduleLabel(exam)}
                      <span class="mod">
                        {#if modColor}<i class="mod-dot" style:background={modColor} aria-hidden="true"></i>{/if}
                        {moduleLabel(exam)}
                      </span>
                    {/if}
                    <span>{rowWhenLabel(exam)}</span>
                    {#if prep[exam.id].done || prep[exam.id].planned}
                      <span class="meta-num">{prepProgressLabel(prep[exam.id])}</span>
                    {/if}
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
              <div class="row-actions">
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
            </div>
          {/each}
        </div>
      {/if}
    {:else}
      <EmptyState
        title="Keine Prüfung geplant"
        text="Datum festhalten, Vorbereitung notieren, Note später ergänzen."
        actionLabel="Prüfung erfassen"
        action={openCreate}
      />
    {/if}
  </section>

  {#if past.length}
    <section aria-labelledby="past-title">
      <div class="section-title">
        <h2 id="past-title">Vorbei</h2>
        <span class="count">{past.length}</span>
      </div>
      {#if average !== null}
        <div class="grade-summary" aria-label="Notenschnitt">
          <span class="grade-summary-label">Schnitt</span>
          <strong class="grade-summary-value mono {gradeBand(average)}">{fmtAvg(average)}</strong>
          <span class="grade-summary-meta">aus {graded.length} {graded.length === 1 ? 'Note' : 'Noten'}</span>
        </div>
      {/if}
      {#if byModule.length > 1}
        <div class="grade-ledger" role="group" aria-label="Noten nach Modul filtern">
          <button class="ledger-item" class:active={filterMod === null} type="button" aria-pressed={filterMod === null} on:click={() => (filterMod = null)}>
            <span class="mod-name">Alle</span>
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

      <div class="past-groups-wrap" bind:this={pastGroupsEl}>
      {#if filteredUngraded.length}
        <div class="past-group">
          <h3 class="past-sub">Note fehlt <span class="count mono">{filteredUngraded.length}</span></h3>
          <div class="card list">
            {#each filteredUngraded as exam (exam.id)}
              {@const dm = formatDayMonth(exam.date)}
              {@const modColor = moduleColorOf(exam)}
              <div class="exam-row past" data-item-id={exam.id} use:rowMenu={examMenu(exam)}>
                <button class="exam-open" type="button" on:click={() => openEdit(exam)} use:hint={{ text: 'Bearbeiten' }}>
                  <span class="date-block" aria-hidden="true">
                    <span class="day mono">{dm.day}</span>
                    <span class="month">{dm.month}</span>
                  </span>
                  <span class="exam-main">
                    <span class="title">{displayTitle(exam.title)}</span>
                    <span class="meta">
                      {#if moduleLabel(exam)}
                        <span class="mod">
                          {#if modColor}<i class="mod-dot" style:background={modColor} aria-hidden="true"></i>{/if}
                          {moduleLabel(exam)}
                        </span>
                      {/if}
                      {#if exam.time}<span>{exam.time}</span>{/if}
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
              {@const modColor = moduleColorOf(exam)}
              <div class="exam-row past" data-item-id={exam.id} use:rowMenu={examMenu(exam)}>
                <button class="exam-open" type="button" on:click={() => openEdit(exam)} use:hint={{ text: 'Bearbeiten' }}>
                  <span class="date-block" aria-hidden="true">
                    <span class="day mono">{dm.day}</span>
                    <span class="month">{dm.month}</span>
                  </span>
                  <span class="exam-main">
                    <span class="title">{displayTitle(exam.title)}</span>
                    <span class="meta">
                      {#if moduleLabel(exam)}
                        <span class="mod">
                          {#if modColor}<i class="mod-dot" style:background={modColor} aria-hidden="true"></i>{/if}
                          {moduleLabel(exam)}
                        </span>
                      {/if}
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
      </div>
    </section>
  {/if}
</div>

{#if planExam}<PlanSessionDialog open examId={planExam} on:close={() => (planExam = null)} on:saved={(e) => { if (!e.detail?.keepOpen) planExam = null; }} />{/if}

<ExamDialog {open} exam={editing} focusOn={editFocus} on:close={() => (open = false)} />

<style>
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
  :global(:root[data-phone]) .page-head {
    align-items: center;
    justify-content: flex-end;
  }
  :global(:root[data-phone]) .page-head h1 {
    display: none;
  }
  .section-title {
    justify-content: flex-start;
    gap: var(--space-2);
  }
  .count {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .avg {
    margin-left: auto;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .avg strong {
    margin-left: 4px;
    color: var(--ink);
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }

  /* Distilled hero card for the next exam */
  .next {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--rule);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--glass-highlight), var(--card-elevated);
  }
  .next.soon {
    border-color: color-mix(in srgb, var(--ev-exam) 28%, var(--rule));
  }
  .next-open {
    display: flex;
    flex-direction: column;
    gap: 10px;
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
  .next-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    width: 100%;
  }
  .cd-badge {
    display: inline-flex;
    align-items: center;
    height: 24px;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    background: var(--ev-exam-bg);
    color: var(--ev-exam);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .cd-badge.urgent {
    background: var(--ev-exam);
    color: var(--accent-ink);
  }
  .next-meta {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .next-top .grade {
    margin-left: auto;
  }
  .mod {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
    color: var(--ink-2);
  }
  .mod-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: none;
  }
  .sep {
    color: var(--ink-3);
  }
  .next-title {
    font-size: 1.2rem;
    font-weight: 650;
    line-height: 1.25;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .prep-meter {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    margin-top: 2px;
  }
  .prep-runway {
    display: flex;
    flex: 1;
    max-width: 240px;
    gap: 4px;
  }
  .runway-seg {
    flex: 1;
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    transition: background-color 220ms var(--ease-out);
  }
  .runway-seg.planned {
    background: color-mix(in srgb, var(--accent) 26%, var(--surface-2));
  }
  .runway-seg.done {
    background: var(--ok);
  }
  .prep-label {
    font-size: var(--text-xs);
    font-weight: 500;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .prep-label.muted {
    color: var(--ink-3);
    font-weight: 400;
  }
  .next-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 14px;
  }
  .next-actions .btn {
    gap: 6px;
    text-decoration: none;
    transition: transform 150ms var(--ease-out), opacity 150ms var(--ease-out);
  }
  .next-actions .btn:active {
    transform: scale(0.97);
  }
  .next-secondary-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
  .next-text-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--radius-small);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 140ms var(--ease-out), transform 140ms var(--ease-out);
  }
  .next-text-btn.strong {
    color: var(--ink-2);
    font-weight: 600;
  }
  .next-text-btn:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .next-text-btn:hover {
      color: var(--ink);
    }
  }
  .grade-summary {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-bottom: var(--space-3);
    padding: 2px 0;
  }
  .grade-summary-label {
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 500;
  }
  .grade-summary-value {
    font-size: 1.375rem;
    font-weight: 650;
    line-height: 1;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .grade-summary-value.good {
    color: var(--ok);
  }
  .grade-summary-value.ok {
    color: var(--warn);
  }
  .grade-summary-value.bad {
    color: var(--danger);
  }
  .grade-summary-meta {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }

  /* Single collapsible disclosure row for exam notes, prereq homework & linked notes */
  .hero-details {
    margin-top: 2px;
    border-top: 1px solid var(--rule-soft);
    padding-top: var(--space-2);
  }
  .details-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-height: 34px;
    padding: 4px 6px;
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: transform 150ms var(--ease-out), opacity 150ms var(--ease-out);
  }
  .details-toggle:active {
    transform: scale(0.99);
  }
  @media (hover: hover) and (pointer: fine) {
    .details-toggle:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .details-summary {
    font-variant-numeric: tabular-nums;
  }
  .details-chev {
    display: grid;
    place-items: center;
    color: var(--ink-3);
    transition: transform 200ms var(--ease-out);
  }
  .details-chev.open {
    transform: rotate(180deg);
  }
  .details-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-2) 6px 2px;
  }
  .next-notes {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--surface-sunken);
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.45;
    white-space: pre-line;
  }
  .prereq-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .prereq-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 2px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-2);
  }
  .prereq-head a {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 0 6px;
    color: var(--ink-2);
    font-weight: 500;
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .prereq-head a:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }
  .prereq-list ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .prereq-list li {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 32px;
    font-size: var(--text-sm);
    color: var(--ink);
  }
  .prereq-tick {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-left: -8px;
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
    transition: transform 150ms var(--ease-out);
  }
  .prereq-tick:active .prereq-box {
    transform: scale(0.92);
  }
  @media (hover: hover) and (pointer: fine) {
    .prereq-tick:hover .prereq-box {
      border-color: var(--accent);
    }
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
    font-variant-numeric: tabular-nums;
  }
  .linked-notes {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .note-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 30px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-sunken);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    text-decoration: none;
    transition: transform 150ms var(--ease-out);
  }
  .note-chip:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .note-chip:hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
  }

  /* Secondary upcoming & past exam rows */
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
    border-radius: var(--radius-control);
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
  @media (hover: hover) and (pointer: fine) {
    .exam-row:hover::before,
    .exam-row:hover + .exam-row::before {
      opacity: 0;
    }
    .exam-row:hover {
      background: var(--surface-2);
    }
  }
  .exam-open {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex: 1;
    min-width: 0;
    min-height: 58px;
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    transition: opacity 120ms var(--ease-out);
  }
  .exam-open:active {
    opacity: 0.72;
  }
  .exam-open:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
  }
  .row-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    padding-right: 4px;
    flex: none;
    transition: opacity 160ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .row-actions {
      opacity: 0;
    }
    .exam-row:hover .row-actions,
    .exam-row:focus-within .row-actions {
      opacity: 1;
    }
  }
  .hw-badge {
    display: inline-flex;
    align-items: center;
    flex: none;
    min-height: 26px;
    padding: 0 8px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    text-decoration: none;
    white-space: nowrap;
    transition: transform 150ms var(--ease-out);
  }
  .hw-badge:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .hw-badge:hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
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
    align-items: center;
    gap: 2px 10px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .meta-num {
    font-variant-numeric: tabular-nums;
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
    transition: transform 150ms var(--ease-out);
  }
  .add-grade:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .add-grade:hover {
      border-style: solid;
      background: var(--surface);
      color: var(--ink);
    }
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
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform 150ms var(--ease-out);
  }
  .ledger-item:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .ledger-item:hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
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

  @media (pointer: coarse) {
    .exam-open {
      min-height: 64px;
    }
  }
  @media (max-width: 640px) {
    .next {
      padding: var(--space-4);
    }
    .next-primary-cta {
      width: 100%;
      min-height: 46px;
      border-radius: 12px;
    }
    .next-secondary-actions {
      width: 100%;
      padding-top: 4px;
      border-top: 1px solid var(--rule-soft);
      gap: 2px 12px;
    }
    .next-text-btn {
      min-height: 44px;
      padding: 0 6px;
    }
    .next-text-btn.strong {
      color: var(--accent-strong);
    }
    .prep-runway {
      max-width: none;
    }
    .rel-pill,
    .hw-badge {
      display: none;
    }
    .grade-ledger {
      flex-wrap: nowrap;
      overflow-x: auto;
      padding-bottom: 2px;
      margin-inline: calc(-1 * var(--space-4));
      padding-inline: var(--space-4);
      scrollbar-width: none;
    }
    .grade-ledger::-webkit-scrollbar {
      display: none;
    }
    .ledger-item {
      flex: none;
      height: auto;
      min-height: 44px;
      padding: 0 12px;
      border-radius: 11px;
    }
    .add-grade {
      min-height: 44px;
      padding: 0 12px;
    }
  }
  :global(:root[data-phone]) .details-toggle,
  :global(:root[data-phone]) .prereq-head a,
  :global(:root[data-phone]) .note-chip,
  :global(:root[data-phone]) .next-text-btn,
  :global(:root[data-phone]) .add-grade {
    min-height: 44px;
  }
  :global(:root[data-phone]) .prereq-head a {
    color: var(--accent-strong);
  }
  :global(:root[data-phone]) .add-grade {
    padding: 0 12px;
  }
  :global(:root[data-phone]) .next-primary-cta {
    width: 100%;
    min-height: 46px;
    border-radius: 12px;
  }
  :global(:root[data-phone]) .next-secondary-actions {
    width: 100%;
    padding-top: 4px;
    border-top: 1px solid var(--rule-soft);
    gap: 2px 12px;
  }
  :global(:root[data-phone]) .next-text-btn {
    padding: 0 6px;
  }
  :global(:root[data-phone]) .next-text-btn.strong {
    color: var(--accent-strong);
  }
  :global(:root[data-phone]) .rel-pill,
  :global(:root[data-phone]) .hw-badge {
    display: none;
  }
  :global(:root[data-phone]) .prereq-tick {
    width: 44px;
    height: 44px;
    margin-left: -12px;
  }
  :global(:root[data-phone]) .grade-ledger {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 2px;
    margin-inline: calc(-1 * var(--space-4));
    padding-inline: var(--space-4);
    scrollbar-width: none;
  }
  :global(:root[data-phone]) .grade-ledger::-webkit-scrollbar {
    display: none;
  }
  :global(:root[data-phone]) .ledger-item {
    flex: none;
    height: auto;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 11px;
  }
  :global(:root[data-phone]) .list.card {
    border: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0;
    background: transparent;
    padding: 4px 0 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .runway-seg,
    .next-actions .btn,
    .details-toggle,
    .details-chev,
    .details-body,
    .prereq-box,
    .note-chip,
    .row-actions,
    .hw-badge,
    .add-grade,
    .ledger-item {
      transition: none;
      animation: none;
    }
  }
</style>
