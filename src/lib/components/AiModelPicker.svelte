<script>
  /**
   * The model of the next question, chosen where it is written: every
   * connection with its models, the last ones used, and "Automatisch".
   */
  import { tick } from 'svelte';
  import { aiSettings, connectionLabel, saveAiSettings, selectModel } from '../stores/ai.js';
  import { loadAllModels, modelLists, shortModelName } from '../services/ai/models.js';
  import { describeAiError } from '../services/ai/client.js';
  import { navigate } from '../router.js';
  import Icon from './Icon.svelte';

  /** Some services list hundreds of models. The search finds the rest. */
  const SHOWN = 40;

  let open = false;
  let query = '';
  let root = null;
  let trigger = null;
  let search = null;
  let shownId = '';

  $: ai = $aiSettings;
  $: active = ai.connections.find((c) => c.id === ai.active);
  $: label = ai.auto ? 'Automatisch' : active ? shortModelName(active.model, $modelLists[active.id]?.models) || 'Modell wählen' : 'Modell wählen';
  $: needle = query.trim().toLowerCase();
  $: groups = open ? ai.connections.map((c) => groupOf(c, $modelLists[c.id], needle)) : [];
  $: recent = needle ? [] : ai.recent.filter((r) => ai.connections.some((c) => c.id === r.id));

  function groupOf(connection, list, text) {
    const name = connectionLabel(connection, ai);
    const models = [...(list?.models || [])];
    // The chosen model is always there, also when the list could not be loaded.
    if (connection.model && !models.some((m) => m.id === connection.model)) {
      models.unshift({ id: connection.model, label: connection.model, tools: null, ready: true });
    }
    const words = text.split(/\s+/).filter(Boolean);
    const found = models.filter((m) => words.every((w) => `${name} ${m.id} ${m.label}`.toLowerCase().includes(w)));
    return { id: connection.id, name, model: connection.model, status: list?.status, error: list?.error, count: found.length, models: found.slice(0, SHOWN) };
  }

  function nameOf(id) {
    return connectionLabel(ai.connections.find((c) => c.id === id), ai);
  }

  async function toggle() {
    open = !open;
    if (!open) return;
    query = '';
    shownId = ai.auto ? ai.connections[0].id : ai.active;
    loadAllModels();
    await tick();
    // On a phone the keyboard would cover the list.
    if (window.matchMedia?.('(pointer: fine)').matches) search?.focus();
  }

  function close() {
    open = false;
    trigger?.focus();
  }

  function choose(id, model) {
    selectModel(id, model);
    close();
  }

  function chooseAuto() {
    saveAiSettings({ auto: true });
    close();
  }

  function onPointerDown(event) {
    if (open && !root?.contains(event.target)) open = false;
  }

  function onKeydown(event) {
    if (!open || event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  }
</script>

<svelte:window on:pointerdown={onPointerDown} />

<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="picker" bind:this={root} on:keydown={onKeydown}>
  <button bind:this={trigger} class="trigger" type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Modell: ${label}`} on:click={toggle}>
    <span class="trigger-label">{label}</span>
    <span class="chevron" class:open aria-hidden="true"></span>
  </button>

  {#if open}
    <div class="menu" role="dialog" aria-label="Modell wählen">
      <input bind:this={search} bind:value={query} class="input search" type="search" placeholder="Modell suchen" aria-label="Modell suchen" autocomplete="off" spellcheck="false" />

      {#if groups.length > 1 && !needle}
        <div class="tabs" role="group" aria-label="Zugang">
          {#each groups as group (group.id)}
            <button class="tab" class:shown={group.id === shownId} type="button" aria-pressed={group.id === shownId} on:click={() => (shownId = group.id)}>
              <span class="dot" class:ok={group.status === 'ok'} class:error={group.status === 'error'} aria-hidden="true"></span>
              {group.name}
            </button>
          {/each}
        </div>
      {/if}

      <div class="scroll">
        {#if ai.connections.length > 1 && !needle}
          <button class="row" class:chosen={ai.auto} type="button" aria-pressed={ai.auto} on:click={chooseAuto}>
            <span class="row-text">
              <span class="row-name">Automatisch</span>
              <span class="row-sub">Nimmt den ersten Zugang, der antwortet</span>
            </span>
            {#if ai.auto}<Icon name="check" size={16} />{/if}
          </button>
        {/if}

        {#if recent.length}
          <p class="group-title">Zuletzt verwendet</p>
          {#each recent as r (`${r.id}|${r.model}`)}
            {@const chosen = !ai.auto && r.id === ai.active && r.model === active?.model}
            <button class="row" class:chosen type="button" aria-pressed={chosen} on:click={() => choose(r.id, r.model)}>
              <span class="row-text">
                <span class="row-name">{shortModelName(r.model, $modelLists[r.id]?.models)}</span>
                <span class="row-sub">{nameOf(r.id)}</span>
              </span>
              {#if chosen}<Icon name="check" size={16} />{/if}
            </button>
          {/each}
        {/if}

        {#each groups as group (group.id)}
          {#if needle ? group.count : group.id === shownId}
            <p class="group-title">{group.name}{group.status === 'checking' ? ' · lädt…' : ''}</p>
            {#if group.error}<p class="hint">{describeAiError(group.error, { ...ai, auto: false, active: group.id })}</p>{/if}
            {#each group.models as m (m.id)}
              {@const chosen = !ai.auto && group.id === ai.active && m.id === group.model}
              <button class="row" class:chosen type="button" aria-pressed={chosen} title={m.id} on:click={() => choose(group.id, m.id)}>
                <span class="row-text"><span class="row-name">{shortModelName(m.id, group.models)}</span></span>
                {#if m.id.includes('/')}<span class="vendor">{m.id.split('/')[0]}</span>{/if}
                {#if m.free}<span class="tag">gratis</span>{/if}
                {#if m.tools === false}<span class="tag">nur Fragen</span>{/if}
                {#if m.ready === false}<span class="tag">nicht bereit</span>{/if}
                {#if chosen}<Icon name="check" size={16} />{/if}
              </button>
            {/each}
            {#if group.count > SHOWN}<p class="hint">{group.count - SHOWN} weitere findest du über die Suche.</p>{/if}
          {/if}
        {/each}
        {#if needle && groups.every((g) => !g.count)}<p class="hint">Kein Modell gefunden.</p>{/if}
      </div>

      <button class="manage" type="button" on:click={() => navigate('/settings/ai')}>
        <Icon name="plus" size={14} /> Zugänge hinzufügen und verwalten
      </button>
    </div>
  {/if}
</div>

<style>
  .picker {
    min-width: 0;
  }
  .trigger {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    max-width: 260px;
    min-height: 32px;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .trigger:hover,
  .trigger[aria-expanded='true'] {
    border-color: var(--rule-strong);
    color: var(--ink);
  }
  .trigger-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chevron {
    flex: none;
    width: 7px;
    height: 7px;
    margin-top: -3px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: rotate(45deg);
    transition: transform var(--motion);
  }
  .chevron.open {
    margin-top: 3px;
    transform: rotate(-135deg);
  }
  .menu {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    width: min(440px, 100%);
    max-height: min(480px, 58dvh);
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    box-shadow: var(--shadow-3);
  }
  .search {
    flex: none;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .row,
  .manage {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 38px;
    padding: 5px var(--space-2);
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink);
    font-size: var(--text-sm);
    text-align: left;
  }
  .row:hover,
  .manage:hover {
    background: var(--surface-2);
  }
  .row.chosen {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .row-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .row-name,
  .row-sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-sub {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .row.chosen .row-sub {
    color: inherit;
  }
  .tag {
    flex: none;
    padding: 1px 7px;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: 10px;
  }
  .vendor {
    flex: none;
    max-width: 40%;
    overflow: hidden;
    color: var(--ink-3);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row.chosen .vendor {
    color: inherit;
  }
  .tabs {
    display: flex;
    flex: none;
    gap: var(--space-1);
    padding: 2px 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tab {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 4px 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .tab.shown {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .dot.ok {
    background: var(--ok);
  }
  .dot.error {
    background: var(--warn);
  }
  .group-title {
    margin: var(--space-2) 0 2px;
    padding: 0 var(--space-2);
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .hint {
    margin: 0;
    padding: 4px var(--space-2);
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .manage {
    flex: none;
    border-top: 1px solid var(--rule);
    border-radius: 0 0 var(--radius-1) var(--radius-1);
    color: var(--accent-strong);
    font-size: var(--text-xs);
  }
  @media (pointer: coarse) {
    .trigger {
      max-width: 190px;
      min-height: 44px;
    }
    .tab {
      min-height: 44px;
    }
    .row,
    .manage {
      min-height: 48px;
    }
  }
</style>
