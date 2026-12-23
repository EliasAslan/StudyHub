<script>
  /** Notes that belong to a homework entry or exam, and a blank one for it. */
  import { createEventDispatcher } from 'svelte';
  import { appState } from '../stores/app.js';
  import { noteLinkIndex } from '../stores/notes.js';
  import { notesForItem } from '../data/wikiLinks.js';
  import { notePath } from '../router.js';
  import Icon from './Icon.svelte';

  export let kind;
  export let id;
  const dispatch = createEventDispatcher();

  $: notes = notesForItem($appState, kind, id, $noteLinkIndex);
  const open = (path) => dispatch('open', path);
</script>

<div class="item-notes" role="group" aria-label="Notizen dazu">
  <span class="head">Notizen</span>
  <div class="list">
    {#each notes as note (note.id)}
      <button class="chip" type="button" on:click={() => open(notePath(note.id))}><Icon name="notes" size={14} /><span>{note.title || 'Ohne Titel'}</span></button>
    {/each}
    <button class="chip add" type="button" on:click={() => open(`/notes/new?for=${kind}:${id}`)}><Icon name="plus" size={14} />Notiz schreiben</button>
  </div>
</div>

<style>
  .item-notes {
    display: grid;
    gap: 6px;
  }
  .head {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
  }
  .chip span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add {
    border-style: dashed;
    color: var(--ink-2);
  }
</style>
