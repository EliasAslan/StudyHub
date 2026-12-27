<script>
  /**
   * Unified Module create/edit dialog — single source of truth across
   * Modules, ModuleDetail, and Shell/CommandCenter quick capture.
   */
  import { createEventDispatcher } from 'svelte';
  import { appState, createModule, updateModule } from '../stores/app.js';
  import { navigate, modulePath } from '../router.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';

  export let open = false;
  export let mod = null;
  export let navigateOnCreate = false;

  const dispatch = createEventDispatcher();
  const uid = `mod-dlg-${Math.random().toString(36).slice(2, 7)}`;

  const ACCENTS = ['#4f46e5', '#0f766e', '#b45309', '#be123c', '#7c3aed', '#0369a1', '#4d7c0f', '#9a3412'];

  let wasOpen = false;
  let programId = 'program-emvs';
  let code = '';
  let title = '';
  let accent = '#4f46e5';

  $: programs = $appState.programs || [];

  function init() {
    if (mod) {
      programId = mod.programId || programs[0]?.id || 'program-emvs';
      code = mod.code || '';
      title = mod.title || '';
      accent = mod.accent || '#4f46e5';
    } else {
      programId = $appState.settings.currentProgramId || programs[0]?.id || 'program-emvs';
      code = '';
      title = '';
      accent = ACCENTS[(($appState.modules || []).length || 0) % ACCENTS.length];
    }
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    init();
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  function close() {
    open = false;
    dispatch('close');
  }

  function save() {
    if (!title.trim() && !code.trim()) return;
    let saved;
    if (mod) {
      saved = updateModule(mod.id, { programId, code: code.trim(), title: title.trim(), accent });
      toast('Modul gespeichert');
    } else {
      saved = createModule({ programId, code: code.trim(), title: title.trim(), accent });
      toast('Modul erstellt');
      if (navigateOnCreate && saved?.id) navigate(modulePath(saved.id));
    }
    open = false;
    dispatch('saved', saved);
    dispatch('close');
  }
</script>

<Modal {open} title={mod ? 'Modul bearbeiten' : 'Neues Modul'} on:close={close}>
  <form class="stack" id={uid} on:submit|preventDefault={save}>
    <label class="field">
      <span>Programm</span>
      <select class="select" bind:value={programId}>
        {#each programs as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
    </label>
    <div class="two">
      <label class="field">
        <span>Kürzel</span>
        <input class="input" bind:value={code} placeholder="z. B. M294" data-autofocus />
      </label>
      <div class="field">
        <span>Farbe</span>
        <div class="swatches">
          {#each ACCENTS as color}
            <button
              class="swatch"
              class:active={accent === color}
              type="button"
              style:--swatch={color}
              aria-label={`Farbe ${color}`}
              aria-pressed={accent === color}
              on:click={() => (accent = color)}
            ></button>
          {/each}
        </div>
      </div>
    </div>
    <label class="field">
      <span>Titel</span>
      <input class="input" bind:value={title} placeholder="z. B. Datenbanken" />
    </label>
  </form>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form={uid} disabled={!title.trim() && !code.trim()}>
      {mod ? 'Speichern' : 'Erstellen'}
    </button>
  </svelte:fragment>
</Modal>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 4px;
  }
  .swatch {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid transparent;
    background: var(--swatch);
    cursor: pointer;
    transition: transform var(--motion-quick);
  }
  .swatch:hover {
    transform: scale(1.1);
  }
  .swatch.active {
    border-color: var(--ink);
    box-shadow: 0 0 0 2px var(--surface) inset;
  }
  @media (max-width: 520px) {
    .two {
      grid-template-columns: 1fr;
    }
  }
</style>
