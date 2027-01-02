<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { animateEntrance, morphSwap, trayReveal } from '../services/motion.js';
  import {
    appState,
    moduleColors,
    openHomework,
    doneHomework,
    createHomework,
    updateHomework,
    toggleHomework,
    deleteHomework,
    restoreEntity,
  } from '../stores/app.js';
  import { todayKey, addDays, parseDateKey, daysUntil } from '../data/dates.js';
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
  import Sheet from '../components/Sheet.svelte';
  import { mobileMode } from '../stores/mobile.js';
  import { requestCapture } from '../stores/ui.js';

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
  let addOpen = false;
  let toolsOpen = false;
  let titleInputEl = null;
  let editing = null;
  let pageEl = null;
  let groupsEl = null;
  let quickOptsEl = null;
  let cleanupEntrance = () => {};
  let cleanupMorph = () => {};
  let cleanupTray = () => {};
  let lastFilterSig = '';

  onMount(() => {
    if (pageEl) {
      cleanupEntrance = animateEntrance(pageEl, ['.page-head', '.quick-bar', '.phone-hw-top', '.phone-subject-rail', '.filters', '.groups > .group']);
    }
  });

  onDestroy(() => {
    cleanupEntrance();
    cleanupMorph();
    cleanupTray();
  });

  function syncFilterSig(sig) {
    if (sig === lastFilterSig) return;
    const prev = lastFilterSig;
    lastFilterSig = sig;
    if (prev && groupsEl) {
      cleanupMorph();
      cleanupMorph = morphSwap(groupsEl, 0, { blur: 2, duration: 0.2 });
    }
  }

  function syncAddTray(isOpen) {
    if (!isOpen) return;
    tick().then(() => {
      if (!addOpen || !quickOptsEl) return;
      cleanupTray();
      cleanupTray = trayReveal(quickOptsEl);
    });
  }

  $: filterSig = `${$filters.programId}|${$filters.moduleId}|${$filters.showDone}`;
  $: syncFilterSig(filterSig);
  $: syncAddTray(addOpen);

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
  $: shownModule = parsed.moduleId && !moduleTouched ? parsed.moduleId : (moduleId || parsed.moduleId || '');
  $: stickyMod = !addOpen && moduleId ? modules.find((m) => m.id === moduleId) : null;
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
    if ($mobileMode) {
      requestCapture('homework');
      return;
    }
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
  // The name check matters: this view stays up while the next one is loading.
  $: if ($route.name === 'homework' && $route.query?.id) reveal($route.query.id);
  // #/homework?module=<id> (from Prüfungen) shows that module's open work.
  $: if ($route.name === 'homework' && $route.query?.module) {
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
    toast('Hausaufgabe erfasst');
    tick().then(() => titleInputEl?.focus?.());
  }

  function toggle(hw) {
    const wasDone = hw.done;
    toggleHomework(hw.id);
    if (!wasDone) {
      toast('Hausaufgabe erledigt', {
        action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) },
      });
    }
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

<div class="page task-page" bind:this={pageEl}>
  {#if $mobileMode}
    <div class="phone-hw-top">
      <button class="phone-add-trigger" type="button" on:click={() => requestCapture('homework')}>
        <span class="phone-add-plus" aria-hidden="true"><Icon name="plus" size={16} stroke={2} /></span>
        <span>Neue Hausaufgabe…</span>
      </button>
      <button
        class="phone-tools-btn"
        class:has-active={activeFilterCount > 0 || $filters.showDone || selecting}
        type="button"
        aria-label="Optionen und Filter"
        aria-haspopup="dialog"
        aria-expanded={toolsOpen}
        on:click={() => (toolsOpen = true)}
      >
        <Icon name="more" size={18} />
      </button>
    </div>

    {#if visibleModules.length > 0}
      <div class="phone-subject-rail" role="group" aria-label="Nach Modul filtern">
        <button
          class="sub-chip"
          class:active={$filters.moduleId === 'all'}
          type="button"
          aria-pressed={$filters.moduleId === 'all'}
          on:click={() => setFilter({ moduleId: 'all' })}
        >
          Alle
        </button>
        {#each visibleModules as m (m.id)}
          <button
            class="sub-chip"
            class:active={$filters.moduleId === m.id}
            type="button"
            aria-pressed={$filters.moduleId === m.id}
            on:click={() => setFilter({ moduleId: $filters.moduleId === m.id ? 'all' : m.id })}
          >
            <i style:background={$moduleColors.get(m.id)} aria-hidden="true"></i>
            <span>{m.code || m.title}</span>
          </button>
        {/each}
      </div>
    {/if}

    <Sheet open={toolsOpen} title="Aufgaben-Optionen" on:close={() => (toolsOpen = false)}>
      <div class="hw-sheet-list">
        <button type="button" on:click={() => { setFilter({ showDone: !$filters.showDone }); toolsOpen = false; }}>
          <Icon name="check" size={18} />
          <span>{$filters.showDone ? 'Erledigte ausblenden' : `Erledigte anzeigen (${done.length})`}</span>
        </button>
        {#if open.length > 1}
          <button type="button" on:click={() => { selecting ? stopSelecting() : startSelecting(); toolsOpen = false; }}>
            <Icon name="menu" size={18} />
            <span>{selecting ? 'Auswahl beenden' : 'Mehrere auswählen'}</span>
          </button>
        {/if}
        {#if programs.length > 1}
          <div class="hw-sheet-programs">
            <span class="hw-sheet-label">Programm</span>
            <div class="hw-prog-pills" role="group" aria-label="Programm filtern">
              <button type="button" class:active={$filters.programId === 'all'} on:click={() => setFilter({ programId: 'all', moduleId: 'all' })}>Alle</button>
              {#each programs as p (p.id)}
                <button type="button" class:active={$filters.programId === p.id} on:click={() => setFilter({ programId: p.id, moduleId: 'all' })}>{p.name}</button>
              {/each}
            </div>
          </div>
        {/if}
        {#if activeFilterCount > 0}
          <button type="button" class="reset-act" on:click={() => { resetFilters(); toolsOpen = false; }}>
            <Icon name="x" size={18} />
            <span>Filter zurücksetzen</span>
          </button>
        {/if}
      </div>
    </Sheet>
  {:else}
  <header class="page-head">
    <div class="head-title">
      <h1>Hausaufgaben</h1>
      <span class="count mono" aria-live="polite">
        {#if activeFilterCount}
          {open.length} von {$openHomework.length} offen
        {:else}
          {open.length} offen
        {/if}
      </span>
    </div>
    <div class="head-actions">
      <AiButton ref="hausaufgaben" prompt="Was ist zuerst dran? Gib mir eine ruhige Reihenfolge." />
    </div>
  </header>

  <form class="quick-bar card" on:submit|preventDefault={add}>
    <div class="quick-row">
      <span class="quick-plus" aria-hidden="true"><Icon name="plus" size={16} /></span>
      <div class="quick-input">
        <SmartInput
          bind:this={titleInputEl}
          bind:value={title}
          bind:overrides={smartOverrides}
          tokens={parsed.tokens}
          {modules}
          placeholder="Neue Hausaufgabe…"
          ariaLabel="Neue Hausaufgabe"
        />
      </div>
      {#if stickyMod}
        <button
          class="sticky-mod"
          type="button"
          title="Vorgewähltes Modul entfernen"
          on:click={() => {
            moduleId = '';
            moduleTouched = false;
          }}
        >
          <span>{stickyMod.code || stickyMod.title}</span>
          <Icon name="x" size={12} />
        </button>
      {/if}
      <button
        class="btn btn-ghost btn-xs quick-opt-btn"
        class:is-open={addOpen || !dueDate || addImportant || Boolean(addEstimate) || recurrence !== 'none'}
        type="button"
        aria-expanded={addOpen}
        aria-controls="homework-add-options"
        on:click={() => (addOpen = !addOpen)}
      >
        Optionen
        <Icon name={addOpen ? 'chevronDown' : 'chevronRight'} size={13} />
      </button>
      <button class="btn btn-primary btn-sm quick-submit" class:is-idle={!title.trim()} type="submit" disabled={!title.trim()}>
        Erfassen
      </button>
    </div>
    {#if addOpen}
      <div class="quick-options" id="homework-add-options" bind:this={quickOptsEl}>
        <div class="add-grid">
          <div class="field">
            <span class="field-label">Fällig</span>
            <DatePicker value={shownDue} ariaLabel="Fällig am" on:change={(e) => pickDue(e.detail)} />
          </div>
          <label class="field">
            <span class="field-label">Modul</span>
            <select class="select module-input" value={shownModule} aria-label="Modul" on:change={pickModule}>
              <option value="">Kein Modul</option>
              {#each modules as m (m.id)}
                <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
              {/each}
            </select>
          </label>
          <label class="field">
            <span class="field-label">Aufwand (Min)</span>
            <input
              class="input mono est-input"
              type="number"
              min="5"
              max="1200"
              step="5"
              bind:value={addEstimate}
              placeholder={parsed.estimateMinutes ? String(parsed.estimateMinutes) : 'z. B. 30'}
              aria-label="Geschätzter Aufwand in Minuten"
            />
          </label>
          <label class="field">
            <span class="field-label">Wiederholen</span>
            <select class="select recur-input" bind:value={recurrence} aria-label="Wiederholen">
              {#each RECURRENCE_OPTIONS as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </select>
          </label>
        </div>
        <DueSuggestions
          moduleId={shownModule}
          current={shownDue}
          on:pick={(e) => pickDue(e.detail)}
        />
        <div class="add-foot">
          <label class="check-row">
            <input type="checkbox" checked={!dueDate} on:change={toggleNoDueDate} />
            Ohne Datum
          </label>
          <label class="check-row">
            <input type="checkbox" checked={addImportant || parsed.important} disabled={parsed.important} on:change={(e) => (addImportant = e.currentTarget.checked)} />
            Wichtig
          </label>
        </div>
      </div>
    {/if}
  </form>

  {#if $openHomework.length > 0 || $doneHomework.length > 0 || activeFilterCount > 0}
  <div class="filters" role="region" aria-label="Filter">
    <select
      class="select filter-select"
      class:active={$filters.programId !== 'all'}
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
      class="select filter-select"
      class:active={$filters.moduleId !== 'all'}
      value={$filters.moduleId}
      aria-label="Modul filtern"
      on:change={(e) => setFilter({ moduleId: e.target.value })}
    >
      <option value="all">Alle Module</option>
      {#each visibleModules as m (m.id)}
        <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
      {/each}
    </select>
    {#if activeFilterCount}
      <button class="filter-pill reset" type="button" on:click={resetFilters}>
        Zurücksetzen ({activeFilterCount})
      </button>
    {/if}
    <div class="filters-end">
      <button class="filter-pill" class:active={$filters.showDone} type="button" aria-pressed={$filters.showDone} on:click={() => setFilter({ showDone: !$filters.showDone })}>
        Erledigte
        {#if done.length}<span class="pill-count">{done.length}</span>{/if}
      </button>
      {#if open.length > 1}
        <button class="filter-pill select-toggle" class:active={selecting} type="button" aria-pressed={selecting} on:click={() => (selecting ? stopSelecting() : startSelecting())}>
          {selecting ? 'Fertig' : 'Auswählen'}
        </button>
      {/if}
    </div>
  </div>
  {/if}
  {/if}

  {#if open.length}
    <div class="groups" bind:this={groupsEl}>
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
              {group.items.length}{#if group.minutes}<span class="group-time">{` · ${formatMinutes(group.minutes)}`}</span>{/if}
            </span>
            {#if selecting}
              <button class="group-act" type="button" on:click={() => selectGroup(group)}>
                {group.items.every((hw) => selectedIds.has(hw.id)) ? 'Keine' : 'Alle'}
              </button>
            {:else if group.key === 'overdue'}
              <button class="group-act" type="button" on:click={() => overdueToToday(group)}>Auf heute legen</button>
            {/if}
          </div>
          <div class="list" class:urgent-list={group.key === 'overdue'} class:card={group.key === 'overdue'}>
            {#each group.items as hw (hw.id)}
              <HomeworkRow
                {hw}
                now={dayNow}
                group={group.key}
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
            <HomeworkRow {hw} now={dayNow} group="done" on:toggle={(e) => toggle(e.detail)} on:edit={(e) => startEdit(e.detail)} on:delete={(e) => remove(e.detail)} />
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
  .head-title {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }
  .quick-bar {
    display: flex;
    flex-direction: column;
    padding: 8px 10px 8px 14px;
    border-radius: var(--radius-card);
    box-shadow: var(--glass-highlight), var(--card-shadow);
    transition: border-color 160ms var(--ease-out), box-shadow 160ms var(--ease-out);
  }
  .quick-bar:focus-within {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--rule-strong));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .quick-opt-btn {
    color: var(--ink-3);
  }
  .quick-opt-btn.is-open {
    background: var(--surface-2);
    color: var(--ink);
  }
  .quick-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .quick-plus {
    display: grid;
    place-items: center;
    color: var(--ink-3);
    flex: none;
  }
  .quick-input {
    flex: 1;
    min-width: 0;
  }
  @media (max-width: 560px) {
    .quick-bar {
      padding: 6px 8px;
    }
    .quick-row {
      flex-wrap: wrap;
      gap: 4px 8px;
    }
    .quick-row .btn-xs {
      margin-left: auto;
      min-height: 44px;
    }
    .quick-row .btn-sm {
      min-height: 44px;
    }
    .quick-input {
      flex: 1 1 calc(100% - 28px);
    }
    .quick-input :global(.input) {
      min-height: 44px;
    }
  }
  .quick-input :global(.input) {
    border-color: transparent;
    background: transparent;
    box-shadow: none;
    padding-left: 2px;
  }
  .quick-options {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-2);
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule-soft);
  }
  .sticky-mod {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
    height: 24px;
    padding: 0 8px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: transform 150ms var(--ease-out);
  }
  .sticky-mod:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .sticky-mod:hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
  }
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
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
  }
  :global(:root[data-phone]) .page-head h1 {
    display: none;
  }
  .count {
    font-size: var(--text-sm);
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .head-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex: none;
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
  .add-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .filters-end {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  .quick-submit.is-idle {
    background: var(--surface-2);
    color: var(--ink-3);
    border-color: transparent;
    opacity: 0.65;
  }
  .filter-select {
    width: auto;
    min-height: 32px;
    max-width: 190px;
    padding-block: 4px;
    padding-left: 10px;
    border-color: var(--rule);
    border-radius: 9px;
    background-color: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .filter-select.active {
    border-color: var(--accent);
    background-color: var(--surface);
    color: var(--ink);
  }
  .filter-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 32px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: transform 150ms var(--ease-out);
  }
  .filter-pill:active {
    transform: scale(0.97);
  }
  .filter-pill.active {
    border-color: var(--rule-strong);
    background: var(--surface);
    color: var(--ink);
  }
  .filter-pill.reset {
    color: var(--accent-strong);
    background: var(--surface-2);
  }
  .pill-count {
    padding: 1px 5px;
    border-radius: var(--radius-1);
    background: var(--surface-2);
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .filter-pill.active .pill-count {
    background: var(--accent);
    color: var(--accent-ink);
  }
  @media (hover: hover) and (pointer: fine) {
    .filter-select:hover {
      color: var(--ink);
    }
    .filter-pill:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  /* Compact layout on phones: single-row horizontal filter scroll, all controls >= 44px. */
  @media (max-width: 560px) {
    .filters {
      flex-wrap: nowrap;
      overflow-x: auto;
      gap: 6px;
      margin-inline: calc(-1 * var(--space-4));
      padding: 0 var(--space-4) 2px;
      scrollbar-width: none;
    }
    .filters::-webkit-scrollbar {
      display: none;
    }
    .filter-select {
      flex: none;
      max-width: 170px;
      min-height: 44px;
      background-color: var(--surface-sunken);
      color: var(--ink-2);
    }
    .filter-pill {
      flex: none;
      min-height: 44px;
    }
    .filters-end {
      flex: none;
      margin-left: 0;
    }
  }
  :global(:root[data-phone]) .sticky-mod {
    min-height: 44px;
    padding: 0 12px;
  }
  .phone-hw-top {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .phone-add-trigger {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 10px;
    min-height: 46px;
    padding: 0 14px;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-control);
    background: var(--glass-surface);
    box-shadow: var(--glass-highlight);
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .phone-add-trigger:active {
    background: var(--surface-2);
    transform: scale(0.985);
  }
  .phone-add-plus {
    display: grid;
    place-items: center;
    color: var(--accent-strong);
  }
  .phone-tools-btn {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 46px;
    height: 46px;
    padding: 0;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-control);
    background: var(--glass-surface);
    box-shadow: var(--glass-highlight);
    color: var(--ink-2);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .phone-tools-btn.has-active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .phone-tools-btn:active {
    transform: scale(0.95);
  }
  .phone-subject-rail {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
    margin-inline: calc(-1 * var(--space-4));
    padding: 0 var(--space-4) 2px;
    scrollbar-width: none;
  }
  .phone-subject-rail::-webkit-scrollbar {
    display: none;
  }
  .sub-chip {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .sub-chip i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: none;
  }
  .sub-chip.active {
    border-color: transparent;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .sub-chip:active {
    transform: scale(0.96);
  }
  .hw-sheet-list {
    display: flex;
    flex-direction: column;
    padding-bottom: 4px;
  }
  .hw-sheet-list > button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    padding: 0 6px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-base);
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .hw-sheet-list > button + button::before {
    content: '';
    position: absolute;
    top: 0;
    left: 38px;
    right: 6px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .hw-sheet-list > button :global(svg) {
    color: var(--ink-2);
    flex: none;
  }
  .hw-sheet-list > button:active {
    background: var(--surface-2);
    transform: scale(0.985);
  }
  .hw-sheet-list .reset-act,
  .hw-sheet-list .reset-act :global(svg) {
    color: var(--accent-strong);
  }
  .hw-sheet-programs {
    margin-top: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--rule-soft);
  }
  .hw-sheet-label {
    display: block;
    margin-bottom: 6px;
    padding-left: 4px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .hw-prog-pills {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 4px;
    padding: 4px;
    border-radius: 12px;
    background: var(--surface-sunken);
  }
  .hw-prog-pills button {
    min-height: 44px;
    padding: 0 8px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .hw-prog-pills button:active {
    transform: scale(0.97);
  }
  .hw-prog-pills button.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 1px 2px rgb(20 19 17 / 0.08);
  }
  :global(:root[data-phone]) .quick-bar {
    border: 0;
    background: var(--surface-sunken);
    box-shadow: none;
  }
  :global(:root[data-phone]) .list.card {
    border: 0;
    border-radius: 12px;
    box-shadow: none;
  }
  :global(:root[data-phone]) .group-act {
    min-height: 44px;
    padding: 0 10px;
  }
  :global(:root[data-phone][data-phone-density='compact']) .groups {
    gap: var(--space-3);
  }
  .groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .list:not(.card) {
    border-top: 1px solid var(--rule);
    padding-top: 4px;
  }
  .list.urgent-list {
    border-color: color-mix(in srgb, var(--danger) 24%, var(--rule));
    background: color-mix(in srgb, var(--danger-soft) 32%, var(--surface));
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
    font-weight: 600;
    color: var(--ink);
  }
  .group-label.urgent {
    color: var(--danger);
  }
  .group-count {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .group-act {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    min-height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    transition: transform 150ms var(--ease-out);
  }
  .group-act:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .group-act:hover {
      background: var(--surface-2);
    }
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
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-outer);
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    animation: bulk-in 180ms var(--ease-out);
  }
  @media (prefers-reduced-transparency: reduce) {
    .bulk-bar {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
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
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .bulk-close:active {
    transform: scale(0.96);
  }
  :global(:root[data-phone]) .bulk-close {
    width: 44px;
    height: 44px;
  }
  @media (hover: hover) and (pointer: fine) {
    .bulk-close:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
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
  @media (hover: hover) and (pointer: fine) {
    .bulk-delete:not(:disabled):hover {
      border-color: var(--danger);
      color: var(--danger);
    }
  }
  @keyframes bulk-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bulk-bar,
    .quick-options {
      animation: none;
    }
    .quick-bar,
    .sticky-mod,
    .filter-pill,
    .group-act,
    .bulk-close,
    .hw-sheet-list > button,
    .hw-prog-pills button {
      transition: none;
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
  @media (hover: hover) and (pointer: fine) {
    .list :global(.hw-wrap:hover::before),
    .list :global(.hw-wrap:hover + .hw-wrap::before) {
      opacity: 0;
    }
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
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 4px 2px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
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
    transition: background-color var(--motion), border-color var(--motion);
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
    transition: transform var(--motion), background-color var(--motion);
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
      grid-template-columns: repeat(4, minmax(0, 1fr));
      align-items: end;
    }
  }
</style>
