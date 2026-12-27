<script>
  /**
   * Unified Module create/edit dialog — single source of truth across
   * Modules, ModuleDetail, and Shell/CommandCenter quick capture.
   */
  import { createEventDispatcher } from 'svelte';
  import { appState, createModule, updateModule } from '../stores/app.js';
  import { navigate, modulePath } from '../router.js';
  import { toast } from '../stores/toast.js';
  import { DEFAULT_MODULE_ACCENT, freeModuleColor } from '../data/moduleColors.js';
  import Modal from './Modal.svelte';
  import ModuleColorPicker from './ModuleColorPicker.svelte';

  export let open = false;
  export let mod = null;
  export let navigateOnCreate = false;

  const dispatch = createEventDispatcher();
  const uid = `mod-dlg-${Math.random().toString(36).slice(2, 7)}`;

  let wasOpen = false;
  let programId = 'program-emvs';
  let code = '';
  let title = '';
  let accent = DEFAULT_MODULE_ACCENT;

  $: programs = $appState.programs || [];

  function init() {
    if (mod) {
      programId = mod.programId || programs[0]?.id || 'program-emvs';
      code = mod.code || '';
      title = mod.title || '';
      accent = mod.accent || DEFAULT_MODULE_ACCENT;
    } else {
      programId = $appState.settings.currentProgramId || programs[0]?.id || 'program-emvs';
      code = '';
      title = '';
      accent = freeModuleColor($appState.modules || []);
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
      <label class="field">
        <span>Titel</span>
        <input class="input" bind:value={title} placeholder="z. B. Datenbanken" />
      </label>
    </div>
    <div class="field">
      <span>Farbe</span>
      <ModuleColorPicker bind:value={accent} label="Farbe des Moduls" />
    </div>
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
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: var(--space-3);
  }
  @media (max-width: 520px) {
    .two {
      grid-template-columns: 1fr;
    }
  }
</style>
