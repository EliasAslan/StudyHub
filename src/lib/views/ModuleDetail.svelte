<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { animateEntrance, morphSwap } from '../services/motion.js';
  import {
    appState, moduleColors,
    createTopic,
    deleteTopic,
    createNote,
    createHomework,
    deleteExam,
    deleteLink,
    deleteModule,
    snapshotModule,
    restoreModuleSnapshot,
    toggleHomework,
    deleteHomework,
    restoreEntity,
    createOverviewNote,
    updateNote,
    updateModule,
  } from '../stores/app.js';
  import { route, navigate, modulePath, notePath } from '../router.js';
  import { todayKey, formatDate, relativeDayLabel } from '../data/dates.js';
  import { bodySegments, resolveLink } from '../data/wikiLinks.js';
  import { parseCapture } from '../data/naturalDate.js';
  import {
    RECURRENCE_OPTIONS,
    recurrenceFromValue,
  } from '../data/recurrence.js';
  import { now as clockNow } from '../stores/clock.js';
  import { aiReady } from '../stores/ai.js';
  import { aiChat, describeAiError } from '../services/ai/client.js';
  import { SYSTEM_PROMPT, buildContextBlock, resolveContext } from '../data/aiContext.js';
  import { toast } from '../stores/toast.js';
  import NoteCard from '../components/NoteCard.svelte';
  import HomeworkRow from '../components/HomeworkRow.svelte';
  import LinkRow from '../components/LinkRow.svelte';
  import AttachmentList from '../components/AttachmentList.svelte';
  import AiButton from '../components/AiButton.svelte';
  import AiDraft from '../components/AiDraft.svelte';
  import Modal from '../components/Modal.svelte';
  import ExamDialog from '../components/ExamDialog.svelte';
  import HomeworkDialog from '../components/HomeworkDialog.svelte';
  import LinkDialog from '../components/LinkDialog.svelte';
  import ModuleDialog from '../components/ModuleDialog.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import SmartInput from '../components/SmartInput.svelte';
  import DatePicker from '../components/DatePicker.svelte';

  const tabs = [
    { id: 'overview', label: 'Übersicht' },
    { id: 'notes', label: 'Notizen' },
    { id: 'homework', label: 'Hausaufgaben' },
    { id: 'exams', label: 'Prüfungen' },
    { id: 'links', label: 'Links' },
    { id: 'files', label: 'Dateien' },
  ];

  let tab = 'overview';
  let topicName = '';
  let pageEl = null;
  let tabPanelEl = null;
  let cleanupEntrance = () => {};
  let cleanupTabMorph = () => {};

  onMount(() => {
    if (pageEl) {
      cleanupEntrance = animateEntrance(pageEl, ['.crumbs', '.module-head', '.tabs', '.tab-panel']);
    }
  });

  onDestroy(() => {
    cleanupEntrance();
    cleanupTabMorph();
  });

  let noteOpen = false;
  let noteTitle = '';
  let noteBody = '';
  let noteType = 'note';
  let noteTopic = '';

  let hwTitle = '';
  let hwDue = todayKey();
  let hwDueTouched = false;
  let hwOverrides = {};
  $: hwWords = parseCapture(hwTitle, $appState, new Date($clockNow), {
    allow: { date: !hwDueTouched, time: false, module: false, estimate: true, important: true },
    overrides: hwOverrides,
  });
  $: hwShownDue = hwWords.dueDate || hwDue;
  let hwRecurrence = 'none';
  let hwEditing = null;

  let examOpen = false;
  let examEditing = null;

  let linkOpen = false;
  let linkEditing = null;

  let editModuleOpen = false;
  let deleteOpen = false;

  let aiDraftOpen = false;
  let aiDraftText = '';
  let aiDraftBusy = false;
  let aiDraftError = '';

  // Keep the module on screen while the next view is loading.
  let moduleId = null;
  $: if ($route.name === 'module') moduleId = $route.id;
  $: mod = ($appState.modules || []).find((m) => m.id === moduleId) || null;
  $: if (mod && $route.name === 'module' && $route.tab && tabs.some((t) => t.id === $route.tab)) tab = $route.tab;
  $: program = mod ? ($appState.programs || []).find((p) => p.id === mod.programId) : null;
  $: topics = ($appState.topics || []).filter((t) => t.moduleId === mod?.id);
  $: notes = ($appState.notes || []).filter((n) => n.moduleId === mod?.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  $: homework = ($appState.homework || []).filter((h) => h.moduleId === mod?.id).sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : 1);
  $: openHw = homework.filter((h) => !h.done);
  $: today = todayKey(new Date($clockNow));
  $: exams = ($appState.exams || []).filter((e) => e.moduleId === mod?.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  $: nextExam =
    exams
      .filter((e) => e.date && e.date >= today)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time || '').localeCompare(b.time || '')))[0] ||
    null;
  $: links = ($appState.links || []).filter((l) => l.moduleId === mod?.id);
  $: overviewNote = mod?.overviewNoteId
    ? ($appState.notes || []).find((n) => n.id === mod.overviewNoteId) || null
    : null;
  $: overviewSegments = overviewNote ? bodySegments(overviewNote.body || '') : [];

  function openOverview() {
    if (!mod) return;
    const note = createOverviewNote(mod.id);
    if (note) navigate(notePath(note.id));
  }

  function openOverviewLink(target) {
    const entry = resolveLink($appState, target);
    if (!entry) return;
    if (entry.kind === 'note') navigate(notePath(entry.id));
    else if (entry.kind === 'module') navigate(modulePath(entry.id));
    else if (entry.kind === 'topic') {
      if (entry.moduleId) navigate(modulePath(entry.moduleId));
      else navigate('/modules');
    } else if (entry.kind === 'homework') navigate('/homework');
    else if (entry.kind === 'exam') navigate('/exams');
    else if (entry.kind === 'link') navigate('/links');
  }

  function setTab(id) {
    const prevIdx = tabs.findIndex((t) => t.id === tab);
    const nextIdx = tabs.findIndex((t) => t.id === id);
    const dir = nextIdx === prevIdx ? 0 : nextIdx > prevIdx ? 1 : -1;
    tab = id;
    if (mod) navigate(modulePath(mod.id, id));
    tick().then(() => {
      if (!tabPanelEl) return;
      cleanupTabMorph();
      cleanupTabMorph = morphSwap(tabPanelEl, dir, { blur: 2, duration: 0.2 });
    });
  }

  function addTopic() {
    if (!topicName.trim() || !mod) return;
    createTopic(mod.id, topicName);
    topicName = '';
  }

  function addNote() {
    if (!noteTitle.trim() && !noteBody.trim()) return;
    const note = createNote({
      moduleId: mod.id,
      topicId: noteTopic || null,
      title: noteTitle.trim() || 'Notiz',
      body: noteBody,
      type: noteType,
    });
    noteOpen = false;
    noteTitle = '';
    noteBody = '';
    noteType = 'note';
    noteTopic = '';
    toast('Notiz gespeichert');
    navigate(notePath(note.id));
  }

  function addHomework() {
    if (!hwTitle.trim() || !mod) return;
    const w = hwWords;
    createHomework({
      moduleId: mod.id,
      title: w.title || hwTitle.trim(),
      dueDate: hwShownDue || todayKey(),
      recurrence: recurrenceFromValue(hwRecurrence),
      estimateMinutes: w.estimateMinutes || null,
      important: w.important,
    });
    hwTitle = '';
    hwDue = todayKey();
    hwDueTouched = false;
    hwOverrides = {};
    hwRecurrence = 'none';
  }

  function startHwEdit(hw) {
    hwEditing = hw;
  }

  function removeHw(hw) {
    const snapshot = { ...hw };
    deleteHomework(hw.id);
    toast('Hausaufgabe gelöscht', {
      action: { label: 'Rückgängig', fn: () => restoreEntity('homework', snapshot) },
    });
  }

  function openExamCreate() {
    examEditing = null;
    examOpen = true;
  }

  function openExamEdit(exam) {
    examEditing = exam;
    examOpen = true;
  }

  function removeExam(exam) {
    const snapshot = { ...exam };
    deleteExam(exam.id);
    toast('Prüfung gelöscht', {
      action: { label: 'Rückgängig', fn: () => restoreEntity('exams', snapshot) },
    });
  }

  function openLinkCreate() {
    linkEditing = null;
    linkOpen = true;
  }

  function openLinkEdit(link) {
    linkEditing = link;
    linkOpen = true;
  }

  function removeLink(link) {
    const snapshot = { ...link };
    deleteLink(link.id);
    toast('Link gelöscht', {
      action: { label: 'Rückgängig', fn: () => restoreEntity('links', snapshot) },
    });
  }

  function openModuleEdit() {
    editModuleOpen = true;
  }

  function doDeleteModule() {
    const id = mod.id;
    const snapshot = snapshotModule(id);
    deleteModule(id);
    deleteOpen = false;
    navigate('/modules');
    toast('Modul gelöscht', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          restoreModuleSnapshot(snapshot);
          toast('Wiederhergestellt');
        },
      },
    });
  }

  function gradeLabel(grade) {
    if (typeof grade !== 'number') return '';
    return Number.isInteger(grade) ? String(grade) : grade.toFixed(1);
  }

  async function draftOverview() {
    if (!mod || aiDraftBusy) return;
    aiDraftOpen = true;
    aiDraftError = '';
    aiDraftText = '';
    aiDraftBusy = true;
    const context = resolveContext($appState, $route, [`modul/${mod.id}`], { now: new Date() });
    const result = await aiChat({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${buildContextBlock(context)}\n\nEntwirf einen kurzen Überblick über dieses Modul: 3–5 ruhige Sätze auf Deutsch, ausschliesslich aus dem Kontext.`,
        },
      ],
    });
    aiDraftBusy = false;
    if (result.error) {
      aiDraftError = describeAiError(result.error);
      return;
    }
    aiDraftText = result.text.trim();
    if (!aiDraftText) aiDraftError = 'Kein Entwurf erhalten.';
  }

  function applyOverviewDraft() {
    if (!mod || !aiDraftText) return;
    const note = createOverviewNote(mod.id);
    if (note) updateNote(note.id, { body: aiDraftText });
    aiDraftOpen = false;
    aiDraftText = '';
    toast('Überblick übernommen');
  }
</script>

{#if !mod}
  <div class="page">
    <EmptyState title="Modul nicht gefunden" text="Vielleicht wurde es gelöscht." actionLabel="Zu den Modulen" action={() => navigate('/modules')} />
  </div>
{:else}
  <div class="page" bind:this={pageEl}>
    <nav class="crumbs" aria-label="Pfad">
      <a href="#/modules">Module</a>
      <span aria-hidden="true">/</span>
      <span>{program?.name || ''}</span>
    </nav>

    <header class="module-head" style:--mod={$moduleColors.get(mod.id)}>
      <div class="head-text">
        <p class="code"><i aria-hidden="true"></i>{mod.code || '—'}</p>
        <h1>{mod.title || 'Ohne Titel'}</h1>
        <p class="stats">
          <span>{openHw.length} offen</span>
          <span>{notes.length} {notes.length === 1 ? 'Notiz' : 'Notizen'}</span>
          <span>{exams.length} {exams.length === 1 ? 'Prüfung' : 'Prüfungen'}</span>
          <span>{links.length} {links.length === 1 ? 'Link' : 'Links'}</span>
        </p>
      </div>
      <div class="head-actions">
        <AiButton label="KI fragen" kind="module" id={mod.id} />
        <button class="btn btn-sm" type="button" on:click={openModuleEdit}><Icon name="edit" size={14} /> Bearbeiten</button>
        <button class="icon-btn icon-btn-bordered icon-btn-danger" type="button" aria-label="Modul löschen" on:click={() => (deleteOpen = true)}><Icon name="trash" size={16} /></button>
      </div>
    </header>

    <div class="tabs" role="tablist" aria-label="Modulbereiche">
      {#each tabs as t (t.id)}
        <button class="tab" class:active={tab === t.id} type="button" role="tab" aria-selected={tab === t.id} on:click={() => setTab(t.id)}>
          {t.label}
        </button>
      {/each}
    </div>

    <div class="tab-panel" bind:this={tabPanelEl}>
    {#if tab === 'overview'}
      <div class="overview">
        <section class="card pad overview-card" aria-labelledby="overview-title">
          <div class="section-title">
            <h2 id="overview-title">Überblick</h2>
            <div class="overview-actions">
              {#if $aiReady && (notes.length || homework.length)}
                <button class="quiet" type="button" on:click={draftOverview} disabled={aiDraftBusy}>
                  Überblick entwerfen
                </button>
              {/if}
              {#if overviewNote}
                <button class="quiet" type="button" on:click={openOverview}>Bearbeiten</button>
              {/if}
            </div>
          </div>
          {#if overviewNote}
            <div class="overview-body reading">
              {#if overviewNote.body.trim()}
                {#each overviewSegments as segment, i (i)}
                  {#if segment.type === 'text'}
                    <span>{segment.text}</span>
                  {:else}
                    {@const entry = resolveLink($appState, segment.target)}
                    {#if entry}
                      <button class="wiki" type="button" on:click={() => openOverviewLink(segment.target)}>{segment.label || segment.target}</button>
                    {:else}
                      <span class="wiki unresolved" title="Kein Ziel gefunden">{segment.label || segment.target}</span>
                    {/if}
                  {/if}
                {/each}
              {:else}
                <p class="muted small">Noch kein Text. <button class="quiet" type="button" on:click={openOverview}>Jetzt schreiben</button></p>
              {/if}
            </div>
          {:else}
            <div class="overview-empty">
              <p class="muted small">Ein kurzer Überblick: Was zählt in diesem Modul?</p>
              <button class="btn btn-sm" type="button" on:click={openOverview}>Überblick erstellen</button>
            </div>
          {/if}
        </section>

        <section class="card pad" aria-labelledby="topics-title">
          <div class="section-title">
            <h2 id="topics-title">Themen</h2>
          </div>
          <div class="topics">
            {#each topics as topic (topic.id)}
              <span class="chip">
                {topic.name}
                <button class="chip-x" type="button" aria-label={`${topic.name} entfernen`} on:click={() => deleteTopic(topic.id)}><Icon name="x" size={11} /></button>
              </span>
            {/each}
            <form class="topic-add" on:submit|preventDefault={addTopic}>
              <input class="input" bind:value={topicName} placeholder="Thema" aria-label="Neues Thema" />
              <button class="btn btn-sm" type="submit" disabled={!topicName.trim()}>Hinzufügen</button>
            </form>
          </div>
        </section>

        <section class="card pad" aria-labelledby="next-hw-title">
          <div class="section-title">
            <h2 id="next-hw-title">Nächste Hausaufgaben</h2>
            <button class="quiet" type="button" on:click={() => setTab('homework')}>Alle</button>
          </div>
          {#if openHw.length}
            {#each openHw.slice(0, 3) as hw (hw.id)}
              <HomeworkRow {hw} on:toggle={(e) => toggleHomework(e.detail.id)} on:edit={(e) => startHwEdit(e.detail)} on:delete={(e) => removeHw(e.detail)} />
            {/each}
          {:else}
            <p class="muted small">Nichts offen.</p>
          {/if}
        </section>

        <section class="card pad" aria-labelledby="next-exam-title">
          <div class="section-title">
            <h2 id="next-exam-title">Nächste Prüfung</h2>
            <button class="quiet" type="button" on:click={() => setTab('exams')}>Alle</button>
          </div>
          {#if nextExam}
            <button class="exam-mini" type="button" on:click={() => openExamEdit(nextExam)}>
              <span class="exam-title">{nextExam.title}</span>
              <span class="exam-meta mono">{formatDate(nextExam.date, 'short')} · {relativeDayLabel(nextExam.date)}</span>
            </button>
          {:else}
            <p class="muted small">Keine Prüfung geplant.</p>
          {/if}
        </section>

        <section class="card pad" aria-labelledby="recent-notes-title">
          <div class="section-title">
            <h2 id="recent-notes-title">Notizen</h2>
            <button class="quiet" type="button" on:click={() => setTab('notes')}>Alle</button>
          </div>
          {#if notes.length}
            <div class="notes-grid">
              {#each notes.slice(0, 3) as note (note.id)}
                <NoteCard {note} showModule={false} />
              {/each}
            </div>
          {:else}
            <p class="muted small">Noch keine Notiz.</p>
          {/if}
        </section>
      </div>
    {/if}

    {#if tab === 'notes'}
      <section class="section">
        <div class="section-title">
          <h2>Notizen</h2>
          <button class="btn btn-primary btn-sm" type="button" on:click={() => (noteOpen = true)}><Icon name="plus" size={14} /> Notiz</button>
        </div>
        {#if notes.length}
          <div class="notes-grid wide">
            {#each notes as note (note.id)}
              <NoteCard {note} showModule={false} />
            {/each}
          </div>
        {:else}
          <EmptyState title="Noch keine Notizen" text="Text, Foto oder beides." actionLabel="Notiz erfassen" action={() => (noteOpen = true)} />
        {/if}
      </section>
    {/if}

    {#if tab === 'homework'}
      <section class="section">
        <form class="inline-add card" on:submit|preventDefault={addHomework}>
          <SmartInput bind:value={hwTitle} bind:overrides={hwOverrides} tokens={hwWords.tokens} modules={$appState.modules || []} placeholder="Neue Hausaufgabe" ariaLabel="Titel" />
          <DatePicker value={hwShownDue} ariaLabel="Fällig" on:change={(e) => { hwDue = e.detail; hwDueTouched = true; }} />
          <select class="select" bind:value={hwRecurrence} aria-label="Wiederholen">
            {#each RECURRENCE_OPTIONS as option (option.value)}
              <option value={option.value}>{option.label}</option>
            {/each}
          </select>
          <button class="btn btn-primary" type="submit" disabled={!hwTitle.trim()}>Erfassen</button>
        </form>
        {#if homework.length}
          <div class="card list">
            {#each homework as hw (hw.id)}
              <HomeworkRow {hw} on:toggle={(e) => toggleHomework(e.detail.id)} on:edit={(e) => startHwEdit(e.detail)} on:delete={(e) => removeHw(e.detail)} />
            {/each}
          </div>
        {:else}
          <p class="muted small">Noch keine Hausaufgabe.</p>
        {/if}
      </section>
    {/if}

    {#if tab === 'exams'}
      <section class="section">
        <div class="section-title">
          <h2>Prüfungen</h2>
          <button class="btn btn-primary btn-sm" type="button" on:click={openExamCreate}><Icon name="plus" size={14} /> Prüfung</button>
        </div>
        {#if exams.length}
          <div class="card list">
            {#each exams as exam (exam.id)}
              <div class="exam-row">
                <button class="exam-main" type="button" on:click={() => openExamEdit(exam)}>
                  <span class="exam-title">{exam.title}</span>
                  <span class="exam-meta">
                    <span class="mono">{exam.date ? formatDate(exam.date, 'short') : 'ohne Datum'}</span>
                    {#if exam.date}<span class="muted">{relativeDayLabel(exam.date)}</span>{/if}
                    {#if typeof exam.grade === 'number'}<span class="grade mono">{gradeLabel(exam.grade)}</span>{/if}
                  </span>
                </button>
                <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" aria-label={`${exam.title} löschen`} on:click={() => removeExam(exam)}><Icon name="trash" size={15} /></button>
              </div>
            {/each}
          </div>
        {:else}
          <EmptyState title="Keine Prüfungen" text="Datum festhalten, Note später ergänzen." actionLabel="Prüfung erfassen" action={openExamCreate} />
        {/if}
      </section>
    {/if}

    {#if tab === 'links'}
      <section class="section">
        <div class="section-title">
          <h2>Links</h2>
          <button class="btn btn-primary btn-sm" type="button" on:click={openLinkCreate}><Icon name="plus" size={14} /> Link</button>
        </div>
        {#if links.length}
          <div class="card list">
            {#each links as link (link.id)}
              <LinkRow {link} showModule={false} onEdit={openLinkEdit} onRemove={removeLink}>
                <svelte:fragment slot="actions">
                  <button class="icon-btn icon-btn-sm" type="button" aria-label={`${link.label} bearbeiten`} on:click={() => openLinkEdit(link)}><Icon name="edit" size={14} /></button>
                  <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" aria-label={`${link.label} löschen`} on:click={() => removeLink(link)}><Icon name="trash" size={14} /></button>
                </svelte:fragment>
              </LinkRow>
            {/each}
          </div>
        {:else}
          <EmptyState title="Keine Links" text="Teams, OneNote, Website, YouTube." actionLabel="Link hinzufügen" action={openLinkCreate} />
        {/if}
      </section>
    {/if}

    {#if tab === 'files'}
      <section class="section">
        <div class="section-title">
          <h2>Dateien</h2>
          <span class="hint">PDF und Bilder</span>
        </div>
        <div class="card pad">
          <AttachmentList attachments={mod.attachments || []} ownerId={mod.id} on:change={(e) => updateModule(mod.id, { attachments: e.detail })} />
        </div>
      </section>
    {/if}
    </div>
  </div>
{/if}

<!-- Note creation -->
<Modal open={noteOpen} title="Neue Notiz" on:close={() => (noteOpen = false)}>
  <div class="stack">
    <label class="field"><span>Titel</span><input class="input" bind:value={noteTitle} data-autofocus placeholder="Kurz und klar" /></label>
    <label class="field"><span>Text</span><textarea class="textarea" bind:value={noteBody} rows="6"></textarea></label>
    <div class="two">
      <label class="field">
        <span>Typ</span>
        <select class="select" bind:value={noteType}>
          <option value="note">Notiz</option>
          <option value="mistake">Fehler</option>
          <option value="question">Frage</option>
          <option value="summary">Zusammenfassung</option>
        </select>
      </label>
      <label class="field">
        <span>Thema</span>
        <select class="select" bind:value={noteTopic}>
          <option value="">Kein Thema</option>
          {#each topics as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
        </select>
      </label>
    </div>
  </div>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => (noteOpen = false)}>Abbrechen</button>
    <button class="btn btn-primary" type="button" on:click={addNote}>Speichern</button>
  </svelte:fragment>
</Modal>

<!-- AI overview draft -->
<AiDraft
  open={aiDraftOpen}
  title="Überblick entwerfen"
  text={aiDraftText}
  busy={aiDraftBusy}
  error={aiDraftError}
  applyLabel="Übernehmen"
  on:close={() => (aiDraftOpen = false)}
  on:apply={applyOverviewDraft}
  on:retry={draftOverview}
/>

<!-- Unified entity dialogs -->
<HomeworkDialog
  open={!!hwEditing}
  homework={hwEditing}
  on:close={() => (hwEditing = null)}
/>

<ExamDialog
  open={examOpen}
  exam={examEditing}
  initialModuleId={mod?.id || ''}
  lockModule={!examEditing}
  on:close={() => (examOpen = false)}
/>

<LinkDialog
  open={linkOpen}
  link={linkEditing}
  initialModuleId={mod?.id || ''}
  lockModule={!linkEditing}
  on:close={() => (linkOpen = false)}
/>

<ModuleDialog
  open={editModuleOpen}
  {mod}
  on:close={() => (editModuleOpen = false)}
/>

<Modal open={deleteOpen} title="Modul löschen" on:close={() => (deleteOpen = false)}>
  <p>«{mod?.title || mod?.code}» und alle zugehörigen Inhalte werden entfernt. Hochgeladene Dateien werden endgültig gelöscht.</p>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => (deleteOpen = false)}>Abbrechen</button>
    <button class="btn btn-danger" type="button" on:click={doDeleteModule}>Löschen</button>
  </svelte:fragment>
</Modal>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    max-width: var(--page-width);
    margin-inline: auto;
  }
  .crumbs {
    display: flex;
    gap: var(--space-2);
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .crumbs a {
    color: var(--ink-3);
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .crumbs a:hover {
      color: var(--accent-strong);
      text-decoration: underline;
    }
  }
  .module-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-5);
    border: 1px solid var(--rule);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--glass-highlight), var(--card-shadow);
  }
  .code {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--ink-2);
  }
  .code i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--mod, var(--accent));
    flex: none;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-top: var(--space-2);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--ink-3);
  }
  .head-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .tabs {
    display: flex;
    gap: 2px;
    overflow-x: auto;
    border-bottom: 1px solid var(--rule);
  }
  .tab {
    min-height: 42px;
    padding: 0 var(--space-3);
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--ink-3);
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    transition: color 140ms var(--ease-out), border-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .tab:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .tab:hover:not(.active) {
      color: var(--ink);
    }
  }
  .tab.active {
    color: var(--accent-strong);
    border-bottom-color: var(--accent);
  }
  .overview {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-4);
  }
  .overview-card {
    grid-column: 1 / -1;
  }
  .overview-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .overview-body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--font-read);
    font-size: var(--text-sm);
    line-height: 1.7;
    color: var(--ink);
  }
  .overview-body .wiki {
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--accent-strong);
    font: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }
  .overview-body .wiki.unresolved {
    color: var(--ink-3);
    text-decoration-style: dashed;
    cursor: default;
  }
  .overview-empty {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .pad {
    padding: var(--space-4);
  }
  .section-title {
    margin-bottom: var(--space-3);
  }
  .hint {
    font-size: 10px;
    color: var(--ink-3);
  }
  .topics {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .chip-x {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    font-size: 9px;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .chip-x:active {
    transform: scale(0.92);
  }
  @media (hover: hover) and (pointer: fine) {
    .chip-x:hover {
      background: var(--surface);
    }
  }
  .topic-add {
    display: flex;
    gap: var(--space-1);
  }
  .topic-add .input {
    width: 130px;
    min-height: 32px;
  }
  .notes-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--space-3);
  }
  .notes-grid.wide {
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  }
  .list {
    padding: var(--space-1);
  }
  .exam-mini,
  .exam-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    min-height: 44px;
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink);
    text-align: left;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .exam-mini:active,
  .exam-main:active {
    transform: scale(0.985);
  }
  @media (hover: hover) and (pointer: fine) {
    .exam-mini:hover,
    .exam-main:hover {
      background: var(--surface-2);
    }
  }
  .exam-title {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .exam-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--ink-3);
  }
  .grade {
    padding: 2px 8px;
    border-radius: var(--radius-1);
    background: var(--surface-2);
    color: var(--ink);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .exam-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .exam-row + .exam-row::before {
    content: '';
    position: absolute;
    top: 0;
    left: 8px;
    right: 8px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .exam-row .exam-main {
    flex: 1;
  }
  .inline-add {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    margin-bottom: var(--space-3);
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .quiet {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .quiet:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .quiet:hover {
      color: var(--accent-strong);
      text-decoration: underline;
    }
  }
  .small {
    font-size: var(--text-xs);
  }
  @media (max-width: 560px) {
    .module-head {
      flex-direction: column;
      gap: var(--space-3);
    }
  }
  @media (min-width: 720px) {
    .inline-add {
      flex-direction: row;
      align-items: center;
    }
    .inline-add :global(.date-field) {
      flex: none;
      width: 220px;
    }
    .overview {
      grid-template-columns: 1fr 1fr;
    }
  }
  :global(:root[data-phone]) .crumbs a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  :global(:root[data-phone]) .module-head {
    flex-direction: column;
    gap: var(--space-3);
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    padding: 0 0 var(--space-3);
    border-bottom: 1px solid var(--rule);
  }
  :global(:root[data-phone]) .tab {
    min-height: 44px;
  }
  :global(:root[data-phone]) .tabs {
    scrollbar-width: none;
  }
  :global(:root[data-phone]) .tabs::-webkit-scrollbar {
    display: none;
  }
  :global(:root[data-phone]) .chip-x {
    width: 44px;
    height: 44px;
    margin: -8px -10px -8px -2px;
  }
  :global(:root[data-phone]) .quiet {
    min-height: 44px;
    padding: 0 6px;
  }
  :global(:root[data-phone]) .topic-add .input {
    min-height: 44px;
  }
  :global(:root[data-phone]) .card {
    border: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    padding-inline: 0;
  }
  :global(:root[data-phone]) .overview-card {
    border-top: 0;
    padding-top: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .tab,
    .chip-x,
    .exam-mini,
    .exam-main,
    .quiet {
      transition: none;
    }
  }
</style>
