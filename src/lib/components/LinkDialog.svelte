<script>
  /**
   * Unified Link create/edit dialog — single source of truth across Links,
   * ModuleDetail, and Shell/CommandCenter quick capture.
   */
  import { createEventDispatcher } from 'svelte';
  import { appState, createLink, updateLink } from '../stores/app.js';
  import { defaultLinkColor, LINK_KIND_COLORS } from '../data/entities.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import ColorPicker from './ColorPicker.svelte';

  export let open = false;
  export let link = null;
  export let initialModuleId = '';
  export let lockModule = false;

  const dispatch = createEventDispatcher();
  const uid = `link-dlg-${Math.random().toString(36).slice(2, 7)}`;

  const KINDS = [
    { value: 'teams', label: 'Teams' },
    { value: 'onenote', label: 'OneNote' },
    { value: 'website', label: 'Website' },
    { value: 'youtube', label: 'YouTube' },
    { value: 'custom', label: 'Andere' },
  ];

  const COLOR_PRESETS = [
    { value: LINK_KIND_COLORS.youtube, label: 'YouTube' },
    { value: LINK_KIND_COLORS.teams, label: 'Teams' },
    { value: LINK_KIND_COLORS.onenote, label: 'OneNote' },
    { value: LINK_KIND_COLORS.website, label: 'Website' },
    { value: '#0f766e', label: 'Teal' },
    { value: '#4f46e5', label: 'Indigo' },
  ];

  let wasOpen = false;
  let label = '';
  let url = '';
  let kind = 'custom';
  let color = defaultLinkColor('custom');
  let moduleId = '';
  let error = '';

  $: modules = $appState.modules || [];

  function normaliseUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }

  function init() {
    error = '';
    if (link) {
      label = link.label || '';
      url = link.url || '';
      kind = link.kind || 'custom';
      color = link.color || defaultLinkColor(kind);
      moduleId = link.moduleId || '';
    } else {
      label = '';
      url = '';
      kind = 'custom';
      color = defaultLinkColor('custom');
      moduleId = initialModuleId || '';
    }
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    init();
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  function onKindChange() {
    color = defaultLinkColor(kind);
  }

  function close() {
    open = false;
    dispatch('close');
  }

  function save() {
    const nextLabel = label.trim();
    const nextUrl = normaliseUrl(url);
    if (!nextLabel) {
      error = 'Bezeichnung fehlt.';
      return;
    }
    if (!nextUrl || !/^https?:\/\/[^\s.]+\.[^\s]+/i.test(nextUrl)) {
      error = 'Bitte eine gültige URL angeben.';
      return;
    }
    error = '';
    const nextColor = String(color || '').trim() || defaultLinkColor(kind);
    const nextModule = lockModule ? (initialModuleId || link?.moduleId || null) : (moduleId || null);

    const saved = link
      ? updateLink(link.id, { label: nextLabel, url: nextUrl, kind, color: nextColor, moduleId: nextModule })
      : createLink({ label: nextLabel, url: nextUrl, kind, color: nextColor, moduleId: nextModule });

    toast(link ? 'Link gespeichert' : 'Link erfasst');
    open = false;
    dispatch('saved', saved);
    dispatch('close');
  }
</script>

<Modal {open} title={link ? 'Link bearbeiten' : 'Neuer Link'} on:close={close}>
  <form class="stack" id={uid} on:submit|preventDefault={save}>
    <label class="field">
      <span>Bezeichnung</span>
      <input class="input" bind:value={label} data-autofocus placeholder="z. B. Teams M294" on:input={() => (error = '')} />
    </label>
    <label class="field">
      <span>URL</span>
      <input class="input" bind:value={url} placeholder="https://…" inputmode="url" on:input={() => (error = '')} />
    </label>
    <div class="two" class:single={lockModule}>
      <label class="field">
        <span>Art</span>
        <select class="select" bind:value={kind} on:change={onKindChange}>
          {#each KINDS as k (k.value)}
            <option value={k.value}>{k.label}</option>
          {/each}
        </select>
      </label>
      {#if !lockModule}
        <label class="field">
          <span>Modul</span>
          <select class="select" bind:value={moduleId}>
            <option value="">Kein Modul</option>
            {#each modules as m (m.id)}
              <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
            {/each}
          </select>
        </label>
      {/if}
    </div>
    <div class="field">
      <span>Farbe</span>
      <ColorPicker bind:value={color} label="Eigene Farbe wählen" presets={COLOR_PRESETS} />
    </div>
    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
  </form>
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form={uid} disabled={!label.trim() || !url.trim()}>
      {link ? 'Speichern' : 'Erfassen'}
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
  .two.single {
    grid-template-columns: 1fr;
  }
  .error {
    margin: 0;
    color: var(--danger);
    font-size: var(--text-xs);
  }
  @media (max-width: 520px) {
    .two {
      grid-template-columns: 1fr;
    }
  }
</style>
