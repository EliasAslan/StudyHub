<script>
  /**
   * Unified Module create/edit dialog — Paper Index Card language across
   * mobile and desktop (borderless title + live color ink bar, inline mono
   * code input, segmented program switcher, crisp color swatches).
   */
  import { createEventDispatcher, onDestroy } from 'svelte';
  import { appState, createModule, updateModule } from '../stores/app.js';
  import { navigate, modulePath } from '../router.js';
  import { toast } from '../stores/toast.js';
  import { hapticTap } from '../services/vfx.js';
  import { stampPop } from '../services/motion.js';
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
  let saveBtn = null;
  let stopPop = null;

  onDestroy(() => {
    stopPop?.();
  });

  $: programs = $appState.programs || [];
  $: inkAccent = accent && accent !== DEFAULT_MODULE_ACCENT ? accent : 'var(--accent)';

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
    stopPop?.();
    stopPop = stampPop(saveBtn, { from: 0.92, peak: 1.05 });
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

<Modal {open} title={mod ? 'Modul' : 'Neues Modul'} on:close={close}>
  <form class="paper-form" style:--comp-accent={inkAccent} id={uid} on:submit|preventDefault={save}>
    <!-- Paper Index Card Header -->
    <div class="card-canvas">
      <span class="ink-bar" aria-hidden="true"></span>
      <div class="canvas-fields">
        <input
          class="title-input"
          type="text"
          bind:value={title}
          placeholder="Name des Fachs…"
          aria-label="Titel des Moduls"
          data-autofocus
        />
        <div class="mod-inline">
          <input
            class="code-input mono"
            type="text"
            bind:value={code}
            placeholder="Kürzel (z. B. M294)"
            aria-label="Kürzel"
            maxlength="16"
          />
        </div>
      </div>
    </div>

    {#if programs.length > 1}
      <section class="section">
        <span class="section-label">Programm</span>
        <div class="prog-seg" role="group" aria-label="Programm wählen">
          {#each programs as p (p.id)}
            <button
              type="button"
              class="prog-btn"
              class:active={programId === p.id}
              aria-pressed={programId === p.id}
              on:click={() => { hapticTap(6); programId = p.id; }}
            >
              {p.name}
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <section class="section">
      <span class="section-label">Farbe</span>
      <ModuleColorPicker bind:value={accent} label="Farbe des Moduls" />
    </section>
  </form>

  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form={uid} bind:this={saveBtn} disabled={!title.trim() && !code.trim()}>
      {mod ? 'Speichern' : 'Erstellen'}
    </button>
  </svelte:fragment>
</Modal>

<style>
  .paper-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .card-canvas {
    position: relative;
    display: flex;
    padding: 2px 0 2px 14px;
  }
  .ink-bar {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--comp-accent, var(--accent));
    transition: background-color 200ms var(--ease-out);
  }
  .canvas-fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .title-input {
    width: 100%;
    min-height: 38px;
    padding: 2px 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.25;
    outline: none;
  }
  .title-input::placeholder {
    color: var(--ink-3);
    font-weight: 500;
  }
  .mod-inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .code-input {
    width: min(200px, 100%);
    min-height: 36px;
    padding: 0 11px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-chip);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--text-sm);
    outline: none;
    transition: border-color 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .code-input:focus {
    border-color: var(--accent);
    background: var(--surface);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--rule-soft);
  }
  .section-label {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
    letter-spacing: 0.01em;
  }

  .prog-seg {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 3px;
    border-radius: var(--radius-control);
    background: var(--glass-bg);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
    width: fit-content;
    max-width: 100%;
  }
  .prog-btn {
    min-height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--radius-inner);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .prog-btn:active {
    transform: scale(0.96);
  }
  .prog-btn.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 1px 2px rgb(20 19 17 / 0.08);
  }

  @media (hover: hover) and (pointer: fine) {
    .prog-btn:not(.active):hover {
      color: var(--ink-2);
    }
  }

  @media (pointer: coarse) {
    .code-input,
    .prog-btn {
      min-height: 44px;
    }
    .code-input {
      font-size: 16px;
    }
  }
  :global(:root[data-phone]) .code-input,
  :global(:root[data-phone]) .prog-btn {
    min-height: 44px;
  }

  @media (prefers-reduced-motion: reduce) {
    .ink-bar,
    .prog-btn {
      transition: opacity 140ms ease-out;
    }
  }
</style>
