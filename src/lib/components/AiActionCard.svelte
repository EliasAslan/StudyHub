<script>
  /**
   * One batch of assistant changes in the chat: waiting for the user's OK,
   * applied (with undo), declined, undone, or cut off by a reload.
   */
  import { createEventDispatcher } from 'svelte';
  import { actionVerb } from '../data/aiTools.js';
  import Icon from './Icon.svelte';

  /** 'pending' | 'running' | 'applied' | 'declined' | 'undoing' | 'undone' | 'undo-failed' | 'expired' | 'unknown' */
  export let status = 'pending';
  export let actions = [];
  /** Executed results, aligned with actions: [{ok, error?}] */
  export let results = [];
  export let canUndo = false;

  const HEADINGS = {
    running: 'Wird ausgeführt…',
    declined: 'Abgelehnt, nichts geändert.',
    undoing: 'Wird rückgängig gemacht…',
    undone: 'Rückgängig gemacht.',
    'undo-failed': 'Nicht alles liess sich rückgängig machen.',
    expired: 'Nicht bestätigt, nichts geändert.',
    unknown: 'Unterbrochen. Prüfe, ob die Änderung angekommen ist.',
  };

  const dispatch = createEventDispatcher();

  $: failed = results.filter((r) => !r.ok).length;
  $: done = results.filter((r) => r.ok).length;
  $: heading =
    status === 'pending'
      ? actions.length === 1
        ? 'Diese Änderung ausführen?'
        : `Diese ${actions.length} Änderungen ausführen?`
      : HEADINGS[status] ||
        (failed ? `${done} von ${actions.length} ausgeführt` : done === 1 ? 'Erledigt' : `${done} Änderungen erledigt`);
</script>

<div class="card-actions" class:pending={status === 'pending'} class:muted-card={['declined', 'undone', 'expired'].includes(status)} role="group" aria-label="Änderungen des Assistenten">
  <p class="head">
    {#if status === 'applied' && !failed}<Icon name="check" size={14} />{/if}
    {heading}
  </p>
  <ul>
    {#each actions as action, i (i)}
      <li class:failed={results[i] && !results[i].ok} class:delete={action.op === 'delete'}>
        <span class="verb">{actionVerb(action)}</span>
        <span class="title">{action.title}</span>
        {#if action.lines?.length}
          <span class="lines">{action.lines.join(' · ')}</span>
        {/if}
        {#if action.warning}<span class="warning">{action.warning}</span>{/if}
        {#if results[i] && !results[i].ok}<span class="warning">{results[i].error}</span>{/if}
      </li>
    {/each}
  </ul>
  {#if status === 'pending'}
    <div class="buttons">
      <button class="btn btn-sm btn-primary" type="button" on:click={() => dispatch('confirm')}>Ausführen</button>
      <button class="btn btn-sm btn-ghost" type="button" on:click={() => dispatch('decline')}>Abbrechen</button>
    </div>
  {:else if canUndo}
    <div class="buttons">
      <button class="btn btn-sm btn-ghost" type="button" on:click={() => dispatch('undo')}>Rückgängig</button>
    </div>
  {/if}
</div>

<style>
  .card-actions {
    align-self: flex-start;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: min(100%, 560px);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    font-size: var(--text-sm);
  }
  .card-actions.pending {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .muted-card {
    color: var(--ink-3);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin: 0;
    font-weight: 600;
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px var(--space-2);
    padding: var(--space-1) 0;
    border-top: 1px solid var(--rule);
  }
  li:first-child {
    border-top: 0;
  }
  .verb {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  li.delete .verb {
    color: var(--warn);
  }
  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .lines {
    flex-basis: 100%;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .warning {
    flex-basis: 100%;
    color: var(--warn);
    font-size: var(--text-xs);
  }
  .buttons {
    display: flex;
    gap: var(--space-2);
  }
</style>
