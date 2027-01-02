<script>
  import { onMount, onDestroy } from 'svelte';
  import { appState, deleteLink, restoreEntity } from '../stores/app.js';
  import { animateEntrance, morphSwap } from '../services/motion.js';
  import { persistedStore } from '../stores/viewPrefs.js';
  import { toast } from '../stores/toast.js';
  import LinkRow from '../components/LinkRow.svelte';
  import LinkDialog from '../components/LinkDialog.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import { hint } from '../actions/hint.js';

  const filters = persistedStore('studyhub_links_filters', { moduleId: 'all' });

  let open = false;
  let editing = null;
  let initialModuleId = '';
  let pageEl = null;
  let listEl = null;
  let cleanupEntrance = () => {};
  let cleanupMorph = () => {};
  let lastFilterMod = undefined;

  onMount(() => {
    if (pageEl) {
      cleanupEntrance = animateEntrance(pageEl, ['.page-head', '.filters', '.list']);
    }
  });

  onDestroy(() => {
    cleanupEntrance();
    cleanupMorph();
  });

  function syncFilterMod(next) {
    if (next === lastFilterMod) return;
    const prev = lastFilterMod;
    lastFilterMod = next;
    if (prev !== undefined && listEl) {
      cleanupMorph();
      cleanupMorph = morphSwap(listEl, 0, { blur: 2, duration: 0.2 });
    }
  }

  $: syncFilterMod($filters.moduleId);

  $: modules = $appState.modules || [];
  $: links = ($appState.links || [])
    .filter((l) => $filters.moduleId === 'all' || ($filters.moduleId === '' ? !l.moduleId : l.moduleId === $filters.moduleId))
    .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0));

  function setFilter(value) {
    filters.update((f) => ({ ...f, moduleId: value }));
  }

  function openCreate() {
    editing = null;
    initialModuleId = $filters.moduleId === 'all' ? '' : $filters.moduleId;
    open = true;
  }

  function openEdit(link) {
    editing = link;
    initialModuleId = '';
    open = true;
  }

  function remove(link) {
    const snapshot = { ...link };
    deleteLink(link.id);
    toast('Link gelöscht', {
      action: {
        label: 'Rückgängig',
        fn: () => restoreEntity('links', snapshot),
      },
    });
  }
</script>

<div class="page" bind:this={pageEl}>
  <header class="page-head">
    <div>
      <h1>Links</h1>
    </div>
    <button class="btn btn-primary" type="button" on:click={openCreate}>
      <Icon name="plus" size={16} /> Link erfassen
    </button>
  </header>

  {#if ($appState.links || []).length > 0 || $filters.moduleId !== 'all'}
    <div class="filters">
      <select class="select" value={$filters.moduleId} aria-label="Modul filtern" on:change={(e) => setFilter(e.target.value)}>
        <option value="all">Alle Links</option>
        <option value="">Ohne Modul</option>
        {#each modules as m (m.id)}
          <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
        {/each}
      </select>
      <span class="count">{links.length} {links.length === 1 ? 'Link' : 'Links'}</span>
    </div>
  {/if}

  {#if links.length}
    <div class="card list" bind:this={listEl}>
      {#each links as link (link.id)}
        <LinkRow {link} showModule={$filters.moduleId === 'all'} onEdit={openEdit} onRemove={remove}>
          <svelte:fragment slot="actions">
            <button class="icon-btn icon-btn-sm" type="button" aria-label={`${link.label} bearbeiten`} use:hint={{ text: 'Bearbeiten' }} on:click={() => openEdit(link)}>
              <Icon name="edit" size={16} />
            </button>
            <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" aria-label={`${link.label} löschen`} use:hint={{ text: 'Löschen' }} on:click={() => remove(link)}>
              <Icon name="trash" size={16} />
            </button>
          </svelte:fragment>
        </LinkRow>
      {/each}
    </div>
  {:else}
    <EmptyState
      title="Keine Links"
      text="Teams, OneNote, Schulwebsite oder YouTube an einem Ort."
      actionLabel="Link erfassen"
      action={openCreate}
    />
  {/if}
</div>

<LinkDialog {open} link={editing} {initialModuleId} on:close={() => (open = false)} />

<style>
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
  .filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .filters .select {
    width: auto;
    min-width: 180px;
    min-height: 34px;
    border-color: var(--rule);
    border-radius: var(--radius-chip);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .count {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--ink-3);
  }
  .list {
    padding: var(--space-1);
  }
  .list :global(.link-row + .link-row) {
    position: relative;
  }
  .list :global(.link-row + .link-row::before) {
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
    .list :global(.link-row:hover::before),
    .list :global(.link-row:hover + .link-row::before) {
      opacity: 0;
    }
  }
  :global(:root[data-phone]) .list.card {
    border: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0;
    background: transparent;
    padding: 4px 0 0;
  }
  :global(:root[data-phone]) .list :global(.link-row + .link-row::before) {
    left: 46px;
    right: 0;
  }
  :global(:root[data-phone]) .filters .select {
    flex: 1;
    min-height: 44px;
  }
</style>
