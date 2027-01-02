<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { animateEntrance, morphSwap, trayReveal } from '../services/motion.js';
  import { appState } from '../stores/app.js';
  import { navigate, replacePath, route } from '../router.js';
  import { persistedStore } from '../stores/viewPrefs.js';
  import { extractTags } from '../data/markdown.js';
  import NoteListRow from '../components/NoteListRow.svelte';
  import { noteFavorites } from '../stores/notes.js';
  import NoteDetail from './NoteDetail.svelte';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import { now as clockNow } from '../stores/clock.js';
  import { startOfWeek } from '../data/dates.js';
  import EmptyState from '../components/EmptyState.svelte';
  import KnowledgeSummary from '../components/KnowledgeSummary.svelte';
  import Icon from '../components/Icon.svelte';
  import AiButton from '../components/AiButton.svelte';
  import { mobileMode } from '../stores/mobile.js';

  const filters = persistedStore('studyhub_notes_filters', {
    moduleId: 'all',
    topicId: 'all',
    type: 'all',
    tag: 'all',
    query: '',
  });

  // Older saved filters predate the tag field.
  $: if (!('tag' in $filters)) filters.update((f) => ({ ...f, tag: 'all' }));

  // Split view is a large-monitor affordance only. Everything below this
  // uses the single-column focused writing layout (list OR detail).
  const WIDE_QUERY = '(min-width: 1920px)';

  let wide = typeof window !== 'undefined' && window.matchMedia(WIDE_QUERY).matches;
  let filtersOpen = false;
  let listPaneEl = null;
  let listScrollEl = null;
  let filterGridEl = null;
  let cleanupEntrance = () => {};
  let cleanupMorph = () => {};
  let cleanupTray = () => {};
  let lastScopeSig = '';

  onMount(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const update = () => (wide = mq.matches);
    update();
    mq.addEventListener('change', update);
    if (listPaneEl) {
      cleanupEntrance = animateEntrance(listPaneEl, ['.page-head', '.controls', '.part']);
    }
    return () => mq.removeEventListener('change', update);
  });

  onDestroy(() => {
    cleanupEntrance();
    cleanupMorph();
    cleanupTray();
  });

  function syncScopeSig(sig) {
    if (sig === lastScopeSig) return;
    const prev = lastScopeSig;
    lastScopeSig = sig;
    if (prev && listScrollEl) {
      cleanupMorph();
      cleanupMorph = morphSwap(listScrollEl, 0, { blur: 2, duration: 0.2 });
    }
  }

  function syncFilterTray(isOpen) {
    if (!isOpen) return;
    tick().then(() => {
      if (!filtersOpen || !filterGridEl) return;
      cleanupTray();
      cleanupTray = trayReveal(filterGridEl);
    });
  }

  $: scopeSig = `${$filters.moduleId}|${$filters.topicId}|${$filters.type}|${$filters.tag}|${!!$filters.favorites}`;
  $: syncScopeSig(scopeSig);
  $: syncFilterTray(filtersOpen);

  $: modules = $appState.modules || [];
  $: topics = ($appState.topics || []).filter(
    (t) => $filters.moduleId === 'all' || t.moduleId === $filters.moduleId,
  );
  $: allNotes = $appState.notes || [];
  $: favs = new Set(Array.isArray($noteFavorites) ? $noteFavorites : []);
  $: favCount = allNotes.filter((n) => favs.has(n.id)).length;

  $: notes = allNotes
    .filter((n) => $filters.moduleId === 'all' || n.moduleId === $filters.moduleId)
    .filter((n) => $filters.topicId === 'all' || n.topicId === $filters.topicId)
    .filter((n) => $filters.type === 'all' || n.type === $filters.type)
    .filter((n) => $filters.tag === 'all' || extractTags(n.body).includes($filters.tag))
    .filter((n) => !$filters.favorites || favs.has(n.id))
    .filter((n) => {
      const q = $filters.query.toLowerCase().trim();
      if (!q) return true;
      return `${n.title} ${n.body}`.toLowerCase().includes(q);
    })
    .sort((a, b) => Number(favs.has(b.id)) - Number(favs.has(a.id)) || (b.updatedAt || 0) - (a.updatedAt || 0));

  $: tagCounts = (() => {
    const map = new Map();
    for (const n of allNotes) {
      for (const tag of extractTags(n.body)) map.set(tag, (map.get(tag) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  })();

  $: if ($route.query.tag && $route.query.tag !== $filters.tag) {
    filters.update((f) => ({ ...f, tag: $route.query.tag }));
  }

  // Keep the page as it is while the next view is loading.
  let isDetail = false;
  let activeId = null;
  $: if (['notes', 'note'].includes($route.name)) {
    isDetail = $route.name === 'note';
    activeId = isDetail ? $route.id : null;
  }

  $: colors = moduleColorMap(modules);
  $: moduleCounts = modules
    .map((m) => ({ ...m, count: allNotes.filter((n) => n.moduleId === m.id).length }))
    .filter((m) => m.count || m.id === $filters.moduleId);

  $: sections = groupByTime(notes, new Date($clockNow), favs);

  function groupByTime(list, now, favSet) {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = startOfWeek(now).getTime();
    const out = [];
    for (const n of list) {
      const at = n.updatedAt || n.createdAt || 0;
      const label = favSet.has(n.id)
        ? 'Favoriten'
        : at >= todayStart
          ? 'Heute'
          : at >= weekStart
            ? 'Diese Woche'
            : 'Älter';
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(n);
      else out.push({ label, items: [n] });
    }
    return out;
  }

  $: hasFilters =
    $filters.query ||
    $filters.moduleId !== 'all' ||
    $filters.topicId !== 'all' ||
    $filters.type !== 'all' ||
    $filters.tag !== 'all' ||
    !!$filters.favorites;

  $: hasScope = $filters.tag !== 'all' || !!$filters.favorites || $filters.moduleId !== 'all';
  $: activeFilterCount =
    ($filters.topicId !== 'all' ? 1 : 0) +
    ($filters.type !== 'all' ? 1 : 0) +
    ($filters.tag !== 'all' ? 1 : 0);

  function setFilter(patch) {
    filters.update((f) => ({ ...f, ...patch }));
  }

  function setTag(tag) {
    setFilter({ tag });
    replacePath(tag === 'all' ? '/notes' : `/notes?tag=${encodeURIComponent(tag)}`);
  }

  function resetFilters() {
    filters.set({ moduleId: 'all', topicId: 'all', type: 'all', tag: 'all', query: '', favorites: false });
    if ($route.query.tag) replacePath('/notes');
  }

  function openCreate() {
    navigate('/notes/new');
  }
</script>

<div class="page" class:wide class:detail={isDetail}>
  {#if wide || !isDetail}
    <div class="list-pane" class:wide bind:this={listPaneEl}>
      <header class="page-head">
        <div class="head-titles">
          <h1>Notizen</h1>
        </div>
        <div class="head-actions">
          {#if allNotes.length}
            <AiButton
              ref="notizen"
              prompt="Fasse meine wichtigsten Notizen in wenigen Sätzen zusammen."
              label="Zusammenfassen"
              iconOnly={$mobileMode}
            />
          {/if}
          <button class="btn btn-primary" type="button" on:click={openCreate}>
            <Icon name="plus" size={16} /> {$mobileMode ? 'Notiz' : 'Notiz erfassen'}
          </button>
        </div>
      </header>

      {#if allNotes.length > 0 || hasFilters}
      <div class="controls">
        <div class="filter-bar">
          <input
            class="input search"
            type="search"
            placeholder="Notizen durchsuchen"
            aria-label="Notizen durchsuchen"
            value={$filters.query}
            on:input={(e) => setFilter({ query: e.target.value })}
          />
          <button
            class="chip filter-toggle"
            class:is-active={filtersOpen || activeFilterCount > 0}
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="notes-filter-grid"
            on:click={() => (filtersOpen = !filtersOpen)}
          >
            Filter
            {#if activeFilterCount}<span class="filter-count">{activeFilterCount}</span>{/if}
            <Icon name={filtersOpen ? 'chevronDown' : 'chevronRight'} size={13} />
          </button>
        </div>

        {#if filtersOpen}
          <div class="filter-grid" id="notes-filter-grid" bind:this={filterGridEl}>
            <select
              class="select"
              value={$filters.topicId}
              aria-label="Thema filtern"
              on:change={(e) => setFilter({ topicId: e.target.value })}
            >
              <option value="all">Alle Themen</option>
              {#each topics as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
            </select>
            <select
              class="select"
              value={$filters.type}
              aria-label="Typ filtern"
              on:change={(e) => setFilter({ type: e.target.value })}
            >
              <option value="all">Alle Typen</option>
              <option value="note">Notiz</option>
              <option value="mistake">Fehler</option>
              <option value="question">Frage</option>
              <option value="summary">Zusammenfassung</option>
            </select>
            {#if activeFilterCount}
              <button class="btn btn-ghost btn-sm reset" type="button" on:click={resetFilters}>
                Filter zurücksetzen ({activeFilterCount})
              </button>
            {/if}
            {#if tagCounts.length}
              <div class="tag-filter-row" role="group" aria-label="Tags">
                {#each tagCounts as [tag, count] (tag)}
                  <button
                    class="chip"
                    class:is-active={$filters.tag === tag}
                    type="button"
                    aria-pressed={$filters.tag === tag}
                    on:click={() => setTag($filters.tag === tag ? 'all' : tag)}
                  >
                    #{tag}<span class="tag-count">{count}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/if}

        {#if moduleCounts.length || favCount || $filters.tag !== 'all'}
          <div class="scope-row" role="group" aria-label="Notizen eingrenzen">
            <button
              class="chip"
              class:is-active={!hasScope}
              type="button"
              aria-pressed={!hasScope}
              on:click={() => {
                setFilter({ favorites: false, moduleId: 'all', topicId: 'all' });
                setTag('all');
              }}
            >Alle</button>
            {#if favCount}
              <button
                class="chip"
                class:is-active={$filters.favorites}
                type="button"
                aria-pressed={!!$filters.favorites}
                title="Favoriten gelten auf diesem Gerät"
                on:click={() => setFilter({ favorites: !$filters.favorites })}
              >
                <Icon name="star" size={12} /> Favoriten<span class="tag-count">{favCount}</span>
              </button>
            {/if}
            {#each moduleCounts as m (m.id)}
              <button
                class="chip"
                class:is-active={$filters.moduleId === m.id}
                type="button"
                aria-pressed={$filters.moduleId === m.id}
                on:click={() => setFilter({ moduleId: $filters.moduleId === m.id ? 'all' : m.id, topicId: 'all' })}
              >
                <i style:background={moduleColor(colors, m.id)} aria-hidden="true"></i>{m.code || m.title}<span class="tag-count">{m.count}</span>
              </button>
            {/each}
            {#if $filters.tag !== 'all' && !filtersOpen}
              <button class="chip is-active" type="button" aria-pressed="true" on:click={() => setTag('all')}>
                #{$filters.tag} <Icon name="x" size={11} />
              </button>
            {/if}
          </div>
        {/if}
      </div>
      {/if}

      <div class="list-scroll" bind:this={listScrollEl}>
        {#if notes.length}
          {#each sections as section (section.label)}
            <section class="part">
              <h2>{section.label}</h2>
              <div class="rows">
                {#each section.items as note (note.id)}
                  <NoteListRow {note} active={note.id === activeId} />
                {/each}
              </div>
            </section>
          {/each}
        {:else}
          <div class="list-empty">
            <EmptyState
              title={hasFilters ? 'Keine passenden Notizen' : 'Noch keine Notizen'}
              text={hasFilters ? 'Setze die Filter zurück oder erfasse eine neue Notiz.' : 'Halte Stoff, Fotos oder Fragen fest — verknüpft mit deinen Modulen und Prüfungen.'}
              actionLabel={hasFilters ? 'Filter zurücksetzen' : ''}
              action={hasFilters ? resetFilters : null}
            >
              <svelte:fragment slot="icon"><Icon name="notes" size={20} /></svelte:fragment>
            </EmptyState>
          </div>
        {/if}

        {#if allNotes.length}
          <div class="summary-wrap"><KnowledgeSummary /></div>
        {/if}
      </div>
    </div>
  {/if}

  {#if wide || isDetail}
    <div class="detail-pane">
      <!-- No selection: the pane IS the writing surface. NoteDetail's "new"
           draft path creates the note on first keystroke and swaps in its
           real URL, so the list shows it immediately. -->
      <NoteDetail noteId={activeId || 'new'} standalone={!wide} />
    </div>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    max-width: var(--page-width);
    margin-inline: auto;
    min-width: 0;
  }
  .page.detail:not(.wide) {
    margin: 0 auto;
  }
  .page.wide {
    display: grid;
    grid-template-columns: minmax(290px, 340px) minmax(0, 1fr);
    gap: var(--space-6);
    max-width: 1120px;
    align-items: stretch;
  }
  .list-pane {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }
  .list-pane.wide {
    position: sticky;
    top: var(--space-4);
    height: calc(var(--view-h, 100vh) - var(--space-6));
    overflow: hidden;
  }
  .page-head {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
  }
  .head-titles {
    min-width: 0;
  }
  .page:not(.wide) .page-head {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
  .head-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
    flex: none;
  }
  .wide h1 {
    font-size: 1.75rem;
  }
  .controls {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .filter-bar {
    display: flex;
    gap: var(--space-2);
  }
  .filter-bar .search {
    flex: 1;
    min-width: 0;
  }
  .filter-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    min-height: 40px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-medium);
    background: var(--surface);
    color: var(--ink-2);
    cursor: pointer;
    font: inherit;
    font-size: var(--text-sm);
    transition: transform 160ms var(--ease-out), opacity 160ms var(--ease-out);
  }
  .filter-toggle:active {
    transform: scale(0.97);
  }
  .filter-count {
    padding: 1px 6px;
    border-radius: var(--radius-1);
    background: var(--accent);
    color: var(--accent-ink);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
  }
  .filter-grid {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--glass-highlight), var(--card-shadow);
  }
  .filter-grid .select {
    width: 100%;
  }
  .filter-grid .reset {
    justify-self: start;
    color: var(--accent-strong);
  }
  .scope-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .scope-row .chip {
    cursor: pointer;
    border-color: transparent;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    transition: transform 160ms var(--ease-out), opacity 160ms var(--ease-out);
  }
  .scope-row .chip.is-active {
    border-color: var(--accent-soft);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .scope-row .chip:active {
    transform: scale(0.97);
  }
  .scope-row i {
    width: 6px;
    height: 6px;
    margin-right: 5px;
    border-radius: 50%;
    flex: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .scope-row .chip:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
    .scope-row .chip.is-active:hover {
      background: var(--accent-soft);
      color: var(--accent-strong);
    }
  }
  .tag-count {
    margin-left: 4px;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: 0.6875rem;
    color: var(--ink-3);
  }
  .tag-filter-row {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--rule-soft);
  }
  .list-scroll {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .list-empty {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: 100%;
  }
  .list-pane.wide .list-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-right: 2px;
  }
  .part h2 {
    margin: 0 0 6px;
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.01em;
    color: var(--ink-3);
  }
  .part + .part {
    margin-top: var(--space-5);
  }
  .rows {
    display: flex;
    flex-direction: column;
    margin: 0 -10px;
  }
  .wide .rows {
    margin: 0;
  }
  .rows :global(.row + .row) {
    position: relative;
  }
  .rows :global(.row + .row::before) {
    content: '';
    position: absolute;
    top: 0;
    left: 12px;
    right: 12px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
    transition: opacity 160ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .rows :global(.row:hover::before),
    .rows :global(.row:hover + .row::before) {
      opacity: 0;
    }
  }
  .rows :global(.row.active::before),
  .rows :global(.row.active + .row::before) {
    opacity: 0;
  }
  .summary-wrap {
    margin-top: var(--space-5);
  }
  .detail-pane {
    min-width: 0;
  }
  @media (min-width: 640px) {
    .page:not(.wide) .filter-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: center;
    }
    .page:not(.wide) .filter-grid .reset {
      grid-column: 1 / -1;
    }
  }
  @media (max-width: 720px) {
    .scope-row {
      flex-wrap: nowrap;
      margin: 0 calc(-1 * var(--space-4));
      padding: 0 var(--space-4) 2px;
      overflow-x: auto;
      scrollbar-width: none;
      mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 24px), transparent 100%);
      -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 24px), transparent 100%);
    }
    .scope-row .chip {
      flex: none;
    }
    .rows {
      margin: 0 -8px;
    }
  }
  :global([data-phone]) .page-head {
    gap: var(--space-2);
  }
  :global([data-phone]) .head-actions {
    gap: 6px;
  }
  :global([data-phone]) .filter-toggle {
    min-height: 44px;
  }
  :global([data-phone]) .filter-grid {
    border: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0;
    background: transparent;
    padding: var(--space-3) 0 0;
  }
  :global([data-phone]) .tag-filter-row {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 2px;
    scrollbar-width: none;
  }
  :global([data-phone]) .tag-filter-row::-webkit-scrollbar {
    display: none;
  }
  :global([data-phone]) .tag-filter-row .chip {
    flex: none;
    min-height: 44px;
  }
  :global(:root[data-phone]) .scope-row {
    flex-wrap: nowrap;
    margin: 0 calc(-1 * var(--space-4));
    padding: 0 var(--space-4) 2px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  :global(:root[data-phone]) .scope-row::-webkit-scrollbar {
    display: none;
  }
  :global(:root[data-phone]) .scope-row .chip {
    flex: none;
    min-height: 44px;
  }
  @media (prefers-reduced-motion: reduce) {
    .filter-toggle,
    .scope-row .chip,
    .filter-grid,
    .rows :global(.row + .row::before) {
      animation: none;
      transition: none;
    }
  }
</style>
