<script>
  import {
    appState,
    modulesByProgram,
    deleteModule,
    snapshotModule,
    restoreModuleSnapshot,
  } from '../stores/app.js';
  import { navigate, modulePath } from '../router.js';
  import { moduleColorMap } from '../data/moduleColors.js';
  import { toast } from '../stores/toast.js';
  import Modal from '../components/Modal.svelte';
  import ModuleDialog from '../components/ModuleDialog.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import AiButton from '../components/AiButton.svelte';
  import { rowMenu } from '../stores/contextMenu.js';
  import { hint } from '../actions/hint.js';

  let modalOpen = false;
  let editing = null;
  let confirmDelete = null;

  $: moduleColors = moduleColorMap($appState.modules || []);
  $: programs = $appState.programs || [];
  $: grouped = $modulesByProgram;

  function openCreate() {
    editing = null;
    modalOpen = true;
  }

  function openEdit(mod) {
    editing = mod;
    modalOpen = true;
  }

  function moduleMenu(mod) {
    const open = (tab) => navigate(modulePath(mod.id, tab || undefined));
    return {
      label: `Aktionen für ${mod.title || mod.code}`,
      items: () => [
        { label: 'Öffnen', icon: 'modules', run: () => open('') },
        { label: 'Notizen', icon: 'notes', run: () => open('notes') },
        { label: 'Hausaufgaben', icon: 'homework', run: () => open('homework') },
        { separator: true },
        { label: 'Bearbeiten', icon: 'edit', run: () => openEdit(mod) },
        { label: 'Löschen', icon: 'trash', danger: true, run: () => remove(mod) },
      ],
    };
  }

  function remove(mod) {
    confirmDelete = mod;
  }

  function doDelete() {
    if (!confirmDelete) return;
    const mod = confirmDelete;
    const snapshot = snapshotModule(mod.id);
    deleteModule(mod.id);
    confirmDelete = null;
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

  function counts(mod) {
    return {
      homework: ($appState.homework || []).filter((h) => h.moduleId === mod.id && !h.done).length,
      notes: ($appState.notes || []).filter((n) => n.moduleId === mod.id).length,
      exams: ($appState.exams || []).filter((e) => e.moduleId === mod.id).length,
    };
  }
</script>

<div class="page">
  <header class="page-head">
    <div>
      <h1>Module</h1>
    </div>
    <button class="btn btn-primary" type="button" on:click={openCreate}><Icon name="plus" size={16} /> Modul erfassen</button>
  </header>

  {#if ($appState.modules || []).length === 0}
    <EmptyState
      title="Noch keine Module"
      text="Ein Modul bündelt Notizen, Hausaufgaben, Prüfungen, Links und Dateien."
      actionLabel="Modul erstellen"
      action={openCreate}
    />
  {:else}
    {#each programs as program (program.id)}
      {@const mods = grouped.get(program.id) || []}
      {#if mods.length}
        <section class="program-block" aria-labelledby={`program-${program.id}`}>
          <div class="program-head">
            <h2 id={`program-${program.id}`}>{program.name}</h2>
            <span class="count">{mods.length}</span>
          </div>
          <div class="module-grid">
            {#each mods as mod (mod.id)}
              {@const c = counts(mod)}
              <article class="module-card" style:--mod={moduleColors.get(mod.id) || mod.accent} use:rowMenu={moduleMenu(mod)}>
                <a class="module-link" href="#{modulePath(mod.id)}">
                  <span class="mod-code"><i aria-hidden="true"></i>{mod.code || '—'}</span>
                  <h3>{mod.title || 'Ohne Titel'}</h3>
                  {#if c.homework || c.notes || c.exams}
                    <span class="stats">
                      {#if c.homework}<span>{c.homework} offen</span>{/if}
                      {#if c.notes}<span>{c.notes} {c.notes === 1 ? 'Notiz' : 'Notizen'}</span>{/if}
                      {#if c.exams}<span>{c.exams} {c.exams === 1 ? 'Prüfung' : 'Prüfungen'}</span>{/if}
                    </span>
                  {/if}
                </a>
                <div class="card-actions">
                  <AiButton kind="module" id={mod.id} label="KI fragen" iconOnly />
                  <button class="icon-btn icon-btn-sm" type="button" aria-label={`${mod.title} bearbeiten`} use:hint={{ text: 'Bearbeiten' }} on:click={() => openEdit(mod)}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" aria-label={`${mod.title} löschen`} use:hint={{ text: 'Löschen' }} on:click={() => remove(mod)}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </article>
            {/each}
          </div>
        </section>
      {/if}
    {/each}
  {/if}
</div>

<ModuleDialog open={modalOpen} mod={editing} navigateOnCreate on:close={() => (modalOpen = false)} />

<Modal open={!!confirmDelete} title="Modul löschen" on:close={() => (confirmDelete = null)}>
  <p>
    «{confirmDelete?.title || confirmDelete?.code}» und alle zugehörigen Notizen, Hausaufgaben, Prüfungen und Links werden entfernt.
    Hochgeladene Dateien werden endgültig gelöscht und lassen sich nicht wiederherstellen.
  </p>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => (confirmDelete = null)}>Abbrechen</button>
    <button class="btn btn-danger" type="button" on:click={doDelete}>Löschen</button>
  </svelte:fragment>
</Modal>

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
  .program-head {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .program-head h2 {
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .count {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .module-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: var(--space-3);
  }
  .module-card {
    position: relative;
    display: flex;
    border: 1px solid var(--rule);
    border-radius: var(--radius-3);
    background: var(--surface);
    overflow: hidden;
  }

  .module-link {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex: 1;
    min-width: 0;
    padding: var(--space-4);
    color: var(--ink);
    text-decoration: none;
  }
  .mod-code {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--ink-2);
  }
  .mod-code i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--mod, var(--accent));
  }
  .module-link h3 {
    font-size: var(--text-base);
    font-weight: 650;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
    font-size: 10px;
    color: var(--ink-3);
  }
  .card-actions {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2);
    opacity: 0.5;
  }
  .module-card:hover .card-actions,
  .card-actions:focus-within {
    opacity: 1;
  }
  @media (pointer: coarse) {
    .card-actions {
      opacity: 1;
    }
  }
</style>
