<script>
  import { tick } from 'svelte';
  import {
    appState,
    openHomework,
    doneHomework,
    createHomework,
    updateHomework,
    toggleHomework,
    deleteHomework,
    restoreEntity,
  } from '../stores/app.js';
  import { todayKey, addDays, parseDateKey, daysUntil, formatDate } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import {
    RECURRENCE_OPTIONS,
    recurrenceFromValue,
  } from '../data/recurrence.js';
  import { persistedStore } from '../stores/viewPrefs.js';
  import { toast } from '../stores/toast.js';
  import { now as clockNow } from '../stores/clock.js';
  import HomeworkRow from '../components/HomeworkRow.svelte';
  import HomeworkDialog from '../components/HomeworkDialog.svelte';
  import SmartInput from '../components/SmartInput.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import DatePicker from '../components/DatePicker.svelte';
  import AiButton from '../components/AiButton.svelte';
  import { route, replacePath } from '../router.js';
  import { formatMinutes } from '../data/planning.js';
  import { revealItem } from '../actions/reveal.js';
  import DueSuggestions from '../components/DueSuggestions.svelte';

  const filters = persistedStore('studyhub_homework_filters', {
    programId: 'all',
    moduleId: 'all',
    showDone: false,
  });

  let title = '';
  let dueDate = defaultDueDate();
  let dueTouched = false;
  let moduleId = '';
  let moduleTouched = false;
  let recurrence = 'none';
  let addEstimate = '';
  let addImportant = false;
  let smartOverrides = {};
  let recurrenceOpen = false;
  let addOpen = false;
  let titleInputEl = null;
  let editing = null;
  const ESTIMATES = [15, 30, 45, 60, 90];

  $: modules = $appState.modules || [];
  $: programs = $appState.programs || [];
  $: visibleModules = modules.filter(
    (m) => $filters.programId === 'all' || m.programId === $filters.programId,
  );
  $: moduleFilterId = $filters.moduleId;
  $: matchesFilter = (hw) =>
    (moduleFilterId === 'all' || hw.moduleId === moduleFilterId) &&
    ($filters.programId === 'all' || visibleModules.some((m) => m.id === hw.moduleId));
  $: open = $openHomework.filter(matchesFilter);
  $: done = $doneHomework.filter(matchesFilter);
  $: dayNow = new Date($clockNow);
  $: parsed = parseCapture(title, $appState, dayNow, {
    allow: {
      date: !dueTouched && Boolean(dueDate),
      time: false,
      module: !moduleTouched,
      estimate: !addEstimate,
      important: !addImportant,
    },
    overrides: smartOverrides,
  });
  // The fields below always show what will be saved: a picked value, else the
  // one read from the title, else the default.
  $: shownDue = (!dueTouched && parsed.dueDate) || dueDate;
  $: shownModule = moduleId || (!moduleTouched && parsed.moduleId) || '';
  $: groups = groupOpen(open, dayNow);
  $: activeFilterCount =
    ($filters.programId !== 'all' ? 1 : 0) + ($filters.moduleId !== 'all' ? 1 : 0);

  const GROUP_ORDER = [
    { key: 'overdue', label: 'Überfällig' },
    { key: 'today', label: 'Heute' },
    { key: 'tomorrow', label: 'Morgen' },
    { key: 'week', label: 'Diese Woche' },
    { key: 'later', label: 'Später' },
    { key: 'none', label: 'Eingang · ohne Datum' },
  ];

  function groupKey(hw, now) {
    if (!hw.dueDate) return 'none';
    const days = daysUntil(hw.dueDate, now);
    if (days === null) return 'none';
    if (days < 0) return 'overdue';
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days <= 7) return 'week';
    return 'later';
  }

  function groupOpen(items, now) {
    return GROUP_ORDER.map((group) => {
      const list = items.filter((hw) => groupKey(hw, now) === group.key);
      return { ...group, items: list, minutes: list.reduce((sum, hw) => sum + (Number(hw.estimateMinutes) || 0), 0) };
    }).filter((group) => group.items.length);
  }

  /* ---------- selection (bulk actions) ---------- */
  let selecting = false;
  let selectedIds = new Set();
  $: selectedItems = open.filter((hw) => selectedIds.has(hw.id));

  function startSelecting() {
    selecting = true;
    selectedIds = new Set();
  }

  function stopSelecting() {
    selecting = false;
    selectedIds = new Set();
  }

  function toggleSelected(hw) {
    const next = new Set(selectedIds);
    if (next.has(hw.id)) next.delete(hw.id);
    else next.add(hw.id);
    selectedIds = next;
  }

  function selectGroup(group) {
    const all = group.items.every((hw) => selectedIds.has(hw.id));
    const next = new Set(selectedIds);
    for (const hw of group.items) {
      if (all) next.delete(hw.id);
      else next.add(hw.id);
    }
    selectedIds = next;
  }

  function plural(n) {
    return n === 1 ? '1 Hausaufgabe' : `${n} Hausaufgaben`;
  }

  function bulkDone() {
    const ids = selectedItems.map((hw) => hw.id);
    if (!ids.length) return;
    ids.forEach((id) => toggleHomework(id));
    stopSelecting();
    toast(`${plural(ids.length)} erledigt`, { action: { label: 'Rückgängig', fn: () => ids.forEach((id) => toggleHomework(id)) } });
  }

  function bulkMove(days) {
    const before = selectedItems.map((hw) => ({ id: hw.id, dueDate: hw.dueDate }));
    if (!before.length) return;
    const target = addDays(todayKey(), days);
    before.forEach(({ id }) => updateHomework(id, { dueDate: target }));
    stopSelecting();
    toast(`${plural(before.length)} auf ${days === 0 ? 'heute' : 'morgen'} gelegt`, {
      action: { label: 'Rückgängig', fn: () => before.forEach(({ id, dueDate: d }) => updateHomework(id, { dueDate: d })) },
    });
  }

  function bulkDelete() {
    const snapshots = selectedItems.map((hw) => ({ ...hw }));
    if (!snapshots.length) return;
    snapshots.forEach((hw) => deleteHomework(hw.id));
    stopSelecting();
    toast(`${plural(snapshots.length)} gelöscht`, {
      action: { label: 'Rückgängig', fn: () => snapshots.forEach((hw) => restoreEntity('homework', hw)) },
    });
  }

  /** Overdue work, moved to today in one go (the most common clean-up). */
  function overdueToToday(group) {
    const before = group.items.map((hw) => ({ id: hw.id, dueDate: hw.dueDate }));
    const today = todayKey();
    before.forEach(({ id }) => updateHomework(id, { dueDate: today }));
    toast(`${plural(before.length)} auf heute gelegt`, {
      action: { label: 'Rückgängig', fn: () => before.forEach(({ id, dueDate: d }) => updateHomework(id, { dueDate: d })) },
    });
  }

  /** Tomorrow, or the next weekday when tomorrow is a weekend. */
  function defaultDueDate() {
    let next = addDays(todayKey(), 1);
    const weekday = parseDateKey(next)?.getDay();
    if (weekday === 6) next = addDays(next, 2);
    else if (weekday === 0) next = addDays(next, 1);
    return next;
  }

  function toggleNoDueDate(event) {
    dueTouched = true;
    dueDate = event.target.checked ? '' : defaultDueDate();
  }

  function pickDue(key) {
    dueDate = key;
    dueTouched = true;
  }

  function pickModule(event) {
    moduleId = event.currentTarget.value;
    moduleTouched = true;
  }

  async function openAddForm() {
    addOpen = true;
    await tick();
    titleInputEl?.focus();
  }

  function resetFilters() {
    filters.update((f) => ({ ...f, programId: 'all', moduleId: 'all' }));
  }

  function setFilter(patch) {
    filters.update((f) => ({ ...f, ...patch }));
  }

  // #/homework?id=<id> (from Kalender or Heute) lands on that entry.
  $: if ($route.query?.id) reveal($route.query.id);
  // #/homework?module=<id> (from Prüfungen) shows that module's open work.
  $: if ($route.query?.module) {
    const id = $route.query.module;
    replacePath('/homework');
    setFilter({ programId: 'all', moduleId: id });
  }

  function reveal(id) {
    replacePath('/homework');
    const hw = ($appState.homework || []).find((h) => h.id === id);
    if (!hw) return;
    if (hw.done && !$filters.showDone) setFilter({ showDone: true });
    if (!matchesFilter(hw)) resetFilters();
    revealItem(id);
  }

  function add() {
    if (!title.trim()) return;
    const p = parsed || {};
    createHomework({
      title: p.title || title.trim(),
      dueDate: shownDue || null,
      moduleId: shownModule || null,
      recurrence: recurrenceFromValue(recurrence),
      important: addImportant || !!p.important,
      estimateMinutes: Number(addEstimate) > 0 ? Math.round(Number(addEstimate)) : p.estimateMinutes || null,
    });
    title = '';
    dueDate = defaultDueDate();
    dueTouched = false;
    // A module picked by hand stays for the next entry of the same subject.
    moduleTouched = Boolean(moduleId);
    addEstimate = '';
    addImportant = false;
    smartOverrides = {};
    recurrence = 'none';
    recurrenceOpen = false;
    toast('Hausaufgabe erfasst');
  }

  function toggle(hw) {
    toggleHomework(hw.id);
  }

  function startEdit(hw) {
    editing = hw;
  }

  function remove(hw) {
    const snapshot = { ...hw };
    deleteHomework(hw.id);
    toast('Hausaufgabe gelöscht', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          restoreEntity('homework', snapshot);
          toast('Wiederhergestellt');
        },
      },
    });
  }
</script>

<div class="page">
  <header class="page-head">
    <div>
      <h1>Hausaufgaben</h1>
      <p class="sub">Nach Fälligkeit gruppiert, Überfälliges zuerst</p>
    </div>
    <div class="head-actions">
      <span class="count mono" aria-live="polite">{open.length} offen</span>
      <AiButton ref="hausaufgaben" prompt="Was ist zuerst dran? Gib mir eine ruhige Reihenfolge." />
    </div>
  </header>

  <div class="add-wrap" class:open={addOpen}>
    <button
      class="add-toggle"
      type="button"
      aria-expanded={addOpen}
      aria-controls="homework-add-form"
      on:click={() => (addOpen = !addOpen)}
    >
      <span class="toggle-icon"><Icon name="plus" size={16} /></span>
      <span>{addOpen ? 'Eingabe schliessen' : 'Hausaufgabe hinzufügen'}</span>
    </button>
    <form class="add add-form" id="homework-add-form" inert={!addOpen} on:submit|preventDefault={add}>
      <div class="add-inner">
        <div class="add-grid">
      <div class="field title-field">
        <span class="field-label">Titel</span>
        <SmartInput
          bind:this={titleInputEl}
          bind:value={title}
          bind:overrides={smartOverrides}
          tokens={parsed.tokens}
          {modules}
          placeholder="z. B. M294 Auftrag 4 morgen 45min"
          ariaLabel="Titel der Hausaufgabe"
        />
      </div>
      <label class="field">
        <span class="field-label">Fällig</span>
        <DatePicker value={shownDue} ariaLabel="Fällig am" on:change={(e) => pickDue(e.detail)} />
      </label>
      <label class="field">
        <span class="field-label">Modul</span>
        <select class="select module-input" value={shownModule} aria-label="Modul" on:change={pickModule}>
          <option value="">Kein Modul</option>
          {#each modules as m (m.id)}
            <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
          {/each}
        </select>
      </label>
    </div>
    <DueSuggestions
      moduleId={shownModule}
      current={shownDue}
      on:pick={(e) => pickDue(e.detail)}
    />
    {#if !title}
      <p class="parse-hint">«morgen», «FR», «Mathe», «45min» oder «!» werden beim Schreiben erkannt.</p>
    {/if}
    <div class="add-foot">
      <label class="check-row">
        <input type="checkbox" checked={!dueDate} on:change={toggleNoDueDate} />
        Ohne Datum
      </label>
      <label class="check-row">
        <input type="checkbox" checked={addImportant || parsed.important} disabled={parsed.important} on:change={(e) => (addImportant = e.currentTarget.checked)} />
        Wichtig
      </label>
      <input
        class="input mono est-input"
        type="number"
        min="5"
        max="1200"
        step="5"
        bind:value={addEstimate}
        placeholder={parsed.estimateMinutes ? String(parsed.estimateMinutes) : 'Min'}
        aria-label="Geschätzter Aufwand in Minuten"
      />
      <button
        class="disclosure"
        type="button"
        aria-expanded={recurrenceOpen}
        aria-controls="homework-recurrence"
        on:click={() => (recurrenceOpen = !recurrenceOpen)}
      >
        <Icon name="repeat" size={15} />
        Wiederholen
        <Icon name={recurrenceOpen ? 'chevronDown' : 'chevronRight'} size={13} />
      </button>
      <button class="btn btn-primary" type="submit" disabled={!title.trim()}>
        <Icon name="plus" size={16} /> Erfassen
      </button>
    </div>
    {#if recurrenceOpen}
      <div class="recurrence-row" id="homework-recurrence">
        <label class="field">
          <span class="field-label">Wiederholen</span>
          <select class="select recur-input" bind:value={recurrence} aria-label="Wiederholen">
            {#each RECURRENCE_OPTIONS as option (option.value)}
              <option value={option.value}>{option.label}</option>
            {/each}
          </select>
        </label>
        <p class="hint">Beim Erledigen wird automatisch die nächste Runde angelegt.</p>
      </div>
    {/if}
      </div>
    </form>
  </div>

  <div class="filters">
    <select
      class="select"
      value={$filters.programId}
      aria-label="Programm filtern"
      on:change={(e) => setFilter({ programId: e.target.value, moduleId: 'all' })}
    >
      <option value="all">Alle Programme</option>
      {#each programs as p (p.id)}
        <option value={p.id}>{p.name}</option>
      {/each}
    </select>
    <select
      class="select"
      value={$filters.moduleId}
      aria-label="Modul filtern"
      on:change={(e) => setFilter({ moduleId: e.target.value })}
    >
      <option value="all">Alle Module</option>
      {#each visibleModules as m (m.id)}
        <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
      {/each}
    </select>
    <button class="chip" type="button" aria-pressed={$filters.showDone} on:click={() => setFilter({ showDone: !$filters.showDone })}>
      Erledigte anzeigen
      {#if done.length}<span class="chip-count">{done.length}</span>{/if}
    </button>
    {#if activeFilterCount}
      <button class="chip reset" type="button" on:click={resetFilters}>
        Filter zurücksetzen ({activeFilterCount})
      </button>
    {/if}
    {#if open.length > 1}
      <button class="chip select-toggle" type="button" aria-pressed={selecting} on:click={() => (selecting ? stopSelecting() : startSelecting())}>
        {selecting ? 'Fertig' : 'Auswählen'}
      </button>
    {/if}
  </div>

  {#if open.length}
    <div class="groups">
      {#each groups as group (group.key)}
        <section class="group" aria-labelledby={`homework-group-${group.key}`}>
          <div class="group-head">
            <h2
              id={`homework-group-${group.key}`}
              class="group-label"
              class:urgent={group.key === 'overdue'}
            >
              {group.label}
            </h2>
            <span class="group-count mono">
              {group.items.length}{#if group.minutes}<span class="group-time">{` · ≈ ${formatMinutes(group.minutes)}`}</span>{/if}
            </span>
            {#if selecting}
              <button class="group-act" type="button" on:click={() => selectGroup(group)}>
                {group.items.every((hw) => selectedIds.has(hw.id)) ? 'Keine' : 'Alle'}
              </button>
            {:else if group.key === 'overdue'}
              <button class="group-act" type="button" on:click={() => overdueToToday(group)}>Auf heute legen</button>
            {/if}
          </div>
          <div class="list card">
            {#each group.items as hw (hw.id)}
              <HomeworkRow
                {hw}
                now={dayNow}
                {selecting}
                selected={selectedIds.has(hw.id)}
                on:select={(e) => toggleSelected(e.detail)}
                on:toggle={(e) => toggle(e.detail)}
                on:edit={(e) => startEdit(e.detail)}
                on:delete={(e) => remove(e.detail)}
              />
            {/each}
          </div>
        </section>
      {/each}
    </div>
  {:else if activeFilterCount}
    <EmptyState
      title="Keine Treffer"
      text="Für diese Filter ist nichts offen."
      actionLabel="Filter zurücksetzen"
      action={resetFilters}
    />
  {:else}
    <EmptyState
      title="Nichts offen"
      text="Neue Hausaufgaben erscheinen hier und auf Heute."
      actionLabel="Hausaufgabe erfassen"
      action={openAddForm}
    />
  {/if}

  {#if selecting}
    <div class="bulk-bar" role="toolbar" aria-label="Auswahl">
      <span class="bulk-count" aria-live="polite">{selectedItems.length ? `${selectedItems.length} ausgewählt` : 'Nichts ausgewählt'}</span>
      <div class="bulk-actions">
        <button class="btn btn-sm btn-primary" type="button" disabled={!selectedItems.length} on:click={bulkDone}><Icon name="check" size={15} />Erledigt</button>
        <button class="btn btn-sm" type="button" disabled={!selectedItems.length} on:click={() => bulkMove(0)}>Heute</button>
        <button class="btn btn-sm" type="button" disabled={!selectedItems.length} on:click={() => bulkMove(1)}>Morgen</button>
        <button class="btn btn-sm bulk-delete" type="button" disabled={!selectedItems.length} on:click={bulkDelete} aria-label="Ausgewählte löschen" title="Löschen"><Icon name="trash" size={15} /></button>
      </div>
      <button class="bulk-close" type="button" on:click={stopSelecting} aria-label="Auswahl beenden" title="Auswahl beenden"><Icon name="x" size={16} /></button>
    </div>
  {/if}

  {#if $filters.showDone}
    <section class="done-block" aria-label="Erledigte Hausaufgaben">
      <h2 class="section-label">Erledigt · {done.length}</h2>
      {#if done.length}
        <div class="list card muted-list">
          {#each done as hw (hw.id)}
            <HomeworkRow {hw} now={dayNow} on:toggle={(e) => toggle(e.detail)} on:edit={(e) => startEdit(e.detail)} on:delete={(e) => remove(e.detail)} />
          {/each}
        </div>
      {:else}
        <p class="muted small">Noch nichts erledigt.</p>
      {/if}
    </section>
  {/if}
</div>

<HomeworkDialog open={!!editing} homework={editing} on:close={() => (editing = null)} />

<style>
  .plain {
    border: 0;
    margin: 0;
    padding: 0;
  }
  .plain legend {
    font-size: var(--text-sm);
    font-weight: 600;
    margin-bottom: 6px;
  }
  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .est-input {
    width: 80px;
  }
  .step-edit {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .step-edit li,
  .step-add {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .step-edit .input,
  .step-add .input {
    flex: 1;
    min-width: 0;
  }
  .icon-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
  }
  .icon-btn:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }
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
  h1 {
  }
  .sub {
    margin-top: 2px;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .count {
    font-size: var(--text-sm);
    color: var(--ink-3);
  }
  .head-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex: none;
  }
  /* The toggle morphs into the editor surface. */
  .add-wrap {
    align-self: stretch;
    width: 100%;
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-shadow);
    transition:
      background var(--motion),
      border-color var(--motion),
      box-shadow var(--motion);
  }
  .add-wrap:hover {
    border-color: var(--rule-strong);
  }
  .add-wrap.open {
    width: 100%;
    border-color: var(--rule-strong);
    background: var(--surface);
    box-shadow: var(--card-elevated);
  }
  .add-toggle {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 46px;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: calc(var(--radius-large) - 1px);
    background: transparent;
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    transition:
      background var(--motion-quick),
      color var(--motion-quick);
  }
  .add-toggle:hover {
    background: var(--surface-soft);
  }
  .add-wrap.open .add-toggle {
    background: transparent;
    border-radius: calc(var(--radius-large) - 1px) calc(var(--radius-large) - 1px) 0 0;
    color: var(--accent-strong);
  }
  .toggle-icon {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex: none;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    transition: transform var(--motion);
  }
  .add-wrap.open .toggle-icon {
    transform: rotate(45deg);
  }
  .add-form {
    display: grid;
    grid-template-rows: 0fr;
    visibility: hidden;
    transition:
      grid-template-rows var(--motion),
      visibility 0s var(--motion);
  }
  .add-wrap.open .add-form {
    grid-template-rows: 1fr;
    visibility: visible;
    transition:
      grid-template-rows var(--motion),
      visibility 0s;
  }
  .add-inner {
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: 0 var(--space-4);
  }
  .add-wrap.open .add-inner {
    padding-bottom: var(--space-4);
  }
  .add-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-4);
  }
  .field-label {
    display: block;
    margin-bottom: 4px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-2);
  }
  .parse-hint {
    margin: -8px 0 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .add-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .add-foot .btn-primary {
    margin-left: auto;
  }
  .disclosure {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .disclosure:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .disclosure[aria-expanded='true'] {
    color: var(--accent-strong);
  }
  .recurrence-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule);
    animation: reveal var(--motion) both;
  }
  @keyframes reveal {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .recurrence-row .field {
    width: min(220px, 100%);
  }
  .hint {
    flex: 1;
    min-width: 180px;
    padding-bottom: 8px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .chip-count {
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: var(--radius-1);
    background: var(--surface-2);
    font-family: var(--font-mono);
    font-size: 11px;
  }
  .chip[aria-pressed='true'] .chip-count {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .chip.reset {
    color: var(--accent-strong);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  /* One height and one shape for the selects and the chips beside them. */
  .filters .select,
  .filters .chip {
    min-height: 36px;
    border-radius: 8px;
  }
  .filters .select {
    width: auto;
    min-width: 150px;
    font-size: var(--text-sm);
  }
  /* Phones: two even rows, everything visible (no hidden sideways scroll). */
  @media (max-width: 560px) {
    .filters .select {
      flex: 1 1 40%;
      min-width: 0;
    }
    .filters .chip {
      flex: 1 1 auto;
      justify-content: center;
    }
    .filters .select-toggle {
      flex: 0 0 auto;
    }
  }
  .groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .group-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 28px;
    margin-bottom: var(--space-1);
    padding: 0 var(--space-1);
  }
  .group-label {
    font-size: var(--text-sm);
    font-weight: 650;
    color: var(--ink);
  }
  .group-label.urgent {
    color: var(--warn);
  }
  .group-count {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .group-act {
    margin-left: auto;
    padding: 4px 8px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .group-act:hover {
    background: var(--surface-2);
  }
  .select-toggle {
    margin-left: auto;
  }
  /* Bulk actions: a bar that stays at the bottom while selecting. */
  .bulk-bar {
    position: sticky;
    bottom: calc(var(--tabbar-h, 0px) + 16px + env(safe-area-inset-bottom, 0px));
    z-index: 20;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 8px 8px 16px;
    border: 1px solid var(--rule);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow-3);
    animation: bulk-in 180ms var(--ease-out);
  }
  :global(:root[data-phone]) .bulk-bar {
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  }
  .bulk-count {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .bulk-actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .bulk-close {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--ink-3);
  }
  .bulk-close:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  @media (max-width: 560px) {
    .bulk-bar {
      grid-template-columns: minmax(0, 1fr) auto;
      padding: 8px 6px 8px 14px;
    }
    .bulk-actions {
      grid-column: 1 / -1;
      grid-row: 2;
    }
    .bulk-actions .btn {
      flex: 1;
      justify-content: center;
    }
    .bulk-actions .bulk-delete {
      flex: none;
    }
  }
  .bulk-actions .btn {
    gap: 6px;
  }
  .bulk-delete:not(:disabled):hover {
    border-color: var(--danger);
    color: var(--danger);
  }
  @keyframes bulk-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bulk-bar {
      animation: none;
    }
  }
  .list {
    overflow: hidden;
    padding: var(--space-1);
  }
  .list :global(.hw-wrap + .hw-wrap) {
    position: relative;
  }
  .list :global(.hw-wrap + .hw-wrap::before) {
    content: '';
    position: absolute;
    top: 0;
    left: 52px;
    right: 12px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .list :global(.hw-wrap:hover::before),
  .list :global(.hw-wrap:hover + .hw-wrap::before) {
    opacity: 0;
  }
  .muted-list {
    color: var(--ink-2);
  }
  .section-label {
    margin-bottom: var(--space-2);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--ink-2);
  }
  .done-block {
    margin-top: var(--space-2);
  }
  .small {
    font-size: var(--text-xs);
  }
  .check-row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    padding: 6px 10px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .check-row input[type='checkbox'] {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    appearance: none;
    cursor: pointer;
    transition: background var(--motion), border-color var(--motion);
  }
  .check-row input[type='checkbox']::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background var(--motion);
  }
  .check-row input[type='checkbox']:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .check-row input[type='checkbox']:checked::before {
    background: var(--accent);
    transform: translateX(14px);
  }
  .check-row input[type='checkbox']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .check-row input[type='checkbox'],
    .check-row input[type='checkbox']::before {
      transition: none;
    }
  }
  @media (min-width: 720px) {
    .add-grid {
      grid-template-columns: minmax(180px, 1fr) 160px 200px;
      align-items: end;
    }
  }
</style>
