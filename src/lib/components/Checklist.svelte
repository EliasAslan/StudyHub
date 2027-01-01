<script>
  import { createEventDispatcher, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { formatDate } from '../data/dates.js';

  export let items = [];
  /** Show the "Punkt hinzufügen" row (off for the homework list on Heute). */
  export let addable = true;
  const dispatch = createEventDispatcher();

  let newText = '';
  let adding = false;
  let inputEl = null;

  async function openAdd() {
    adding = true;
    await tick();
    inputEl?.focus();
  }

  function toggle(item) {
    dispatch('toggle', item);
  }

  /** Keep the visible row text inside the accessible name for axe/AT. */
  function itemLabel(item) {
    const state = item.checked ? 'Erledigt' : 'Offen';
    let label = `${state}: ${item.text}`;
    if (item.kind === 'homework') {
      const due = item.dueDate
        ? `${formatDate(item.dueDate, 'short') || item.dueDate}${item.dueLabel ? ` · ${item.dueLabel}` : ''}`
        : 'Kein Termin';
      label += ` ${due}, Hausaufgabe`;
    }
    return label;
  }

  function add() {
    const value = newText.trim();
    if (!value) return;
    dispatch('add', value);
    newText = '';
    adding = false;
  }
</script>

<div class="checklist">
  {#each items as item (item.id)}
    <div class="item" class:done={item.checked}>
      <button
        class="item-toggle"
        type="button"
        aria-pressed={item.checked}
        aria-label={itemLabel(item)}
        on:click={() => toggle(item)}
      >
        <span class="check" aria-hidden="true">
          {#if item.checked}<Icon name="check" size={12} />{/if}
        </span>
        <span class="text"><span class="text-word">{item.text}</span></span>
        {#if item.kind === 'homework'}
          <span class="homework-due" class:overdue={item.isOverdue}>
            {#if item.dueDate}{formatDate(item.dueDate, 'short') || item.dueDate}{#if item.dueLabel}{' · '}{item.dueLabel}{/if}{:else}Kein Termin{/if}
          </span>
        {/if}
      </button>
      {#if item.kind === 'custom'}
        <button class="remove" type="button" aria-label={`${item.text} entfernen`} on:click={() => dispatch('remove', item)}>
          <Icon name="x" size={14} />
        </button>
      {/if}
    </div>
  {/each}

  {#if !addable}
    <!-- read-only list -->
  {:else if adding}
    <div class="add-row">
      <input
        class="input"
        bind:value={newText}
        bind:this={inputEl}
        placeholder="Neuer Punkt"
        aria-label="Neuer Checklisten-Punkt"
        on:keydown={(e) => {
          if (e.key === 'Enter') add();
          if (e.key === 'Escape') {
            adding = false;
            newText = '';
          }
        }}
      />
      <button class="btn btn-primary btn-sm" type="button" on:click={add}>Hinzufügen</button>
    </div>
  {:else}
    <button class="add-btn" type="button" on:click={openAdd}>
      <Icon name="plus" size={14} /> Punkt hinzufügen
    </button>
  {/if}
</div>

<style>
  .checklist {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .item {
    display: flex;
    align-items: center;
    min-height: 40px;
    padding: 2px 6px;
    border-radius: var(--radius-2);
    transition: background var(--motion);
  }
  .item:hover {
    background: var(--surface-tint);
  }
  .item.done {
    opacity: 0.72;
    transition: opacity var(--motion), background var(--motion);
  }
  .item-toggle {
    display: flex;
    align-items: center;
    flex: 1;
    gap: var(--space-3);
    min-width: 0;
    min-height: 36px;
    padding: 4px 6px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .item-toggle:focus-visible,
  .remove:focus-visible,
  .add-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .check {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    flex: none;
    border: 1.5px solid var(--rule-strong);
    border-radius: 50%;
    background: var(--surface);
    color: var(--accent-ink);
    transition:
      background var(--motion),
      border-color var(--motion),
      transform var(--motion),
      box-shadow var(--motion);
  }
  .item-toggle:hover .check {
    border-color: var(--accent);
  }
  .item.done .check {
    background: var(--accent);
    border-color: var(--accent);
    color: white;
    animation: check-pop 160ms ease-out;
  }
  @keyframes check-pop {
    from { transform: scale(0.85); }
  }
  .item.done .text {
    color: var(--ink-3);
    transition: color var(--motion);
  }
  .text {
    position: relative;
    flex: 1;
    min-width: 0;
    font-size: var(--text-sm);
  }
  /* The strike draws itself across the word only — not the empty flex space. */
  .text-word {
    position: relative;
    display: inline;
  }
  .text-word::after {
    content: '';
    position: absolute;
    top: 52%;
    left: 0;
    width: 0;
    height: 1.5px;
    background: var(--rule-strong);
    transition: width 240ms cubic-bezier(0.2, 0.7, 0.3, 1);
    pointer-events: none;
  }
  .item.done .text-word::after {
    width: 100%;
  }
  .remove {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    flex: none;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
  }
  .remove:hover {
    background: var(--surface);
    color: var(--danger);
  }
  .add-btn {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    align-self: flex-start;
    min-height: 36px;
    padding: var(--space-1) var(--space-2);
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .add-btn:hover {
    color: var(--ink);
    background: var(--surface-2);
  }
  .add-row {
    display: flex;
    gap: var(--space-2);
    padding: var(--space-2);
  }
  .homework-due {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
    white-space: nowrap;
  }
  .homework-due.overdue {
    color: var(--warn);
    font-weight: 600;
  }
  @media (max-width: 620px) {
    .item-toggle {
      flex-wrap: wrap;
      column-gap: var(--space-2);
      row-gap: 3px;
      min-height: 44px;
    }
    .item-toggle .text {
      min-width: calc(100% - 28px);
    }
    .homework-due {
      margin-left: 30px;
      white-space: normal;
    }
    .remove {
      width: 44px;
      height: 44px;
    }
    .add-btn {
      min-height: 44px;
    }
  }
</style>
