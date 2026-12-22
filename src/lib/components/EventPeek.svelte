<script>
  /**
   * Quick view of a homework or test, opened from the calendar where it was
   * clicked: a card beside the pointer on larger screens, a bottom sheet on
   * the phone. The common actions are on the card; "Mehr" unfolds the rest
   * in the same card instead of leaving the calendar.
   */
  import { createEventDispatcher, onMount, tick } from 'svelte';
  import {
    appState,
    toggleHomework,
    toggleSubtask,
    updateHomework,
    deleteHomework,
    updateExam,
    deleteExam,
    restoreEntity,
    moduleById,
  } from '../stores/app.js';
  import { mobileMode } from '../stores/mobile.js';
  import { toast } from '../stores/toast.js';
  import { formatDate, relativeDayLabel, addDays } from '../data/dates.js';
  import { formatMinutes, rescheduleTargets, examConflicts, examConflictText, subtaskCount } from '../data/planning.js';
  import { moduleColorMap, moduleColor as colorOf } from '../data/moduleColors.js';
  import { startFocusOn } from '../services/focusStart.js';
  import { navigate } from '../router.js';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import { isDeleteKey } from '../actions/deleteKey.js';

  /** 'homework' | 'exam' */
  export let kind = 'homework';
  export let id = '';
  export let x = 0;
  export let y = 0;

  const dispatch = createEventDispatcher();
  const uid = `peek-${Math.random().toString(36).slice(2, 7)}`;

  let card;
  let left = x;
  let top = y;
  let originX = 'left';
  let moreOpen = false;

  $: item = kind === 'exam' ? ($appState.exams || []).find((e) => e.id === id) : ($appState.homework || []).find((h) => h.id === id);
  $: mod = item?.moduleId ? moduleById($appState, item.moduleId) : null;
  $: color = colorOf(moduleColorMap($appState.modules || []), item?.moduleId, kind === 'exam' ? 'var(--ev-exam)' : 'var(--ev-homework)');
  $: steps = kind === 'homework' && item ? subtaskCount(item) : { done: 0, total: 0 };
  $: targets = kind === 'homework' && item ? rescheduleTargets($appState, item) : [];
  $: warning = kind === 'exam' && item ? examConflictText(examConflicts($appState, item)) : '';
  $: dateKey = kind === 'exam' ? item?.date : item?.dueDate;
  // Deleted elsewhere (or undone): nothing left to show.
  $: if (!item && id) dispatch('close');

  onMount(async () => {
    if ($mobileMode) return;
    await tick();
    place();
    card?.querySelector('[data-autofocus]')?.focus();
  });

  /** Beside the pointer, flipped and clamped so the card stays on screen. */
  function place() {
    if (!card || $mobileMode) return;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let l = x + 14;
    if (l + w > vw - 12) {
      l = x - w - 14;
      originX = 'right';
    } else {
      originX = 'left';
    }
    left = Math.max(12, Math.min(l, vw - w - 12));
    top = Math.max(12, Math.min(y - 30, vh - h - 12));
  }

  $: if (moreOpen !== undefined && card) tick().then(place);

  function close() {
    dispatch('close');
  }

  function outside(event) {
    if ($mobileMode || !card) return;
    if (card.contains(event.target)) return;
    // A click on another calendar entry opens that one instead (the calendar handles it).
    close();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (item && isDeleteKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      remove();
    }
  }

  function toggleDone() {
    const wasDone = item.done;
    toggleHomework(item.id);
    toast(wasDone ? 'Wieder offen' : `«${item.title}» erledigt`, {
      action: { label: 'Rückgängig', fn: () => toggleHomework(item.id) },
    });
  }

  function moveHomework(date) {
    const before = item.dueDate;
    updateHomework(item.id, { dueDate: date });
    toast(`Fällig ${formatDate(date, 'short')}`, { action: { label: 'Rückgängig', fn: () => updateHomework(item.id, { dueDate: before }) } });
  }

  function moveExam(days) {
    const before = item.date;
    const next = addDays(item.date, days);
    updateExam(item.id, { date: next });
    const fresh = ($appState.exams || []).find((e) => e.id === item.id);
    const note = fresh ? examConflictText(examConflicts($appState, fresh)) : '';
    toast(`Prüfung auf ${formatDate(next, 'short')}${note ? `. ${note}.` : ''}`, {
      action: { label: 'Rückgängig', fn: () => updateExam(item.id, { date: before }) },
    });
  }

  function remove() {
    const snapshot = JSON.parse(JSON.stringify(item));
    const exam = kind === 'exam';
    // Toast first: deleting closes the card, and the calendar then drops it.
    toast(exam ? 'Prüfung gelöscht' : 'Hausaufgabe gelöscht', {
      action: { label: 'Rückgängig', fn: () => restoreEntity(exam ? 'exams' : 'homework', snapshot) },
    });
    if (exam) deleteExam(snapshot.id);
    else deleteHomework(snapshot.id);
    close();
  }

  function focus() {
    const result = startFocusOn({ kind, id: item.id });
    toast(result === 'busy' ? 'Gerade läuft eine Pause' : 'Fokus gestartet');
    close();
    navigate('/focus');
  }

  function edit() {
    dispatch('edit', { kind, item });
    close();
  }

  function plan() {
    dispatch('plan', { kind, item });
    close();
  }
</script>

<svelte:window on:pointerdown|capture={outside} on:resize={place} />

{#if item}
  {#if $mobileMode}
    <Sheet open label={kind === 'exam' ? 'Prüfung' : 'Hausaufgabe'} on:close={close}>
      <div class="peek-body sheet-body">
        {@render body()}
      </div>
    </Sheet>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="peek"
      bind:this={card}
      role="dialog"
      tabindex="-1"
      aria-labelledby="{uid}-title"
      style={`left:${left}px;top:${top}px;--c:${color};transform-origin:top ${originX};`}
      on:keydown={onKey}
    >
      <div class="peek-body">
        {@render body()}
      </div>
    </div>
  {/if}
{/if}

{#snippet body()}
  <div class="p-head" style={`--c:${color}`}>
    <span class="p-kind"><Icon name={kind === 'exam' ? 'exams' : 'homework'} size={13} /> {kind === 'exam' ? 'Prüfung' : 'Hausaufgabe'}</span>
    <button class="icon-btn p-close" type="button" aria-label="Schliessen" on:click={close}><Icon name="x" size={15} /></button>
  </div>
  <h2 class="p-title" id="{uid}-title" class:done={kind === 'homework' && item.done}>{item.title || (kind === 'exam' ? 'Prüfung' : 'Hausaufgabe')}</h2>
  <p class="p-meta">
    {#if mod}<span class="p-mod" style={`--c:${color}`}><i aria-hidden="true"></i>{mod.code || mod.title}</span>{/if}
    {#if dateKey}
      <span>{kind === 'exam' ? '' : 'Fällig '}{formatDate(dateKey, 'short')} · {relativeDayLabel(dateKey)}</span>
    {:else}
      <span>Ohne Datum (Eingang)</span>
    {/if}
    {#if kind === 'exam' && item.time}<span class="mono">{item.time}{item.durationMinutes ? ` · ${formatMinutes(item.durationMinutes)}` : ''}</span>{/if}
    {#if kind === 'homework' && item.estimateMinutes}<span>≈ {formatMinutes(item.estimateMinutes)}</span>{/if}
    {#if kind === 'homework' && item.important}<span class="p-imp">Wichtig</span>{/if}
  </p>
  {#if warning}<p class="p-warn" role="status">{warning}</p>{/if}
  {#if kind === 'exam' && item.notes}<p class="p-notes">{item.notes.slice(0, 240)}{item.notes.length > 240 ? ' …' : ''}</p>{/if}
  {#if kind === 'exam' && typeof item.grade === 'number'}<p class="p-grade">Note <b class="mono">{item.grade}</b>{item.gradeNote ? ` · ${item.gradeNote}` : ''}</p>{/if}

  {#if steps.total}
    <ul class="p-steps" aria-label="Teilaufgaben, {steps.done} von {steps.total} erledigt">
      {#each item.subtasks as st (st.id)}
        <li>
          <label><input type="checkbox" checked={st.done} on:change={() => toggleSubtask(item.id, st.id)} /> <span class:done={st.done}>{st.text}</span></label>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="p-actions">
    {#if kind === 'homework'}
      <button class="btn btn-sm btn-primary" type="button" data-autofocus on:click={toggleDone}>
        <Icon name="check" size={14} /> {item.done ? 'Wieder öffnen' : 'Erledigt'}
      </button>
      {#if !item.done}<button class="btn btn-sm" type="button" on:click={focus}><Icon name="play" size={13} /> Fokus</button>{/if}
    {:else}
      <button class="btn btn-sm btn-primary" type="button" data-autofocus on:click={plan}><Icon name="plan" size={14} /> Lernzeit planen</button>
    {/if}
    <button class="btn btn-sm" type="button" on:click={edit}><Icon name="edit" size={13} /> Bearbeiten</button>
    <button class="btn btn-sm btn-ghost" type="button" aria-expanded={moreOpen} aria-controls="{uid}-more" on:click={() => (moreOpen = !moreOpen)}>
      Mehr <Icon name={moreOpen ? 'chevronDown' : 'chevronRight'} size={13} />
    </button>
  </div>

  {#if moreOpen}
    <div class="p-more" id="{uid}-more">
      {#if kind === 'homework'}
        {#if !item.done}
          <p class="p-label">Verschieben</p>
          <div class="p-chips">
            {#each targets as t (t.key)}
              <button class="chip" type="button" on:click={() => moveHomework(t.date)}>{t.label}</button>
            {/each}
          </div>
          <button class="btn btn-sm btn-ghost p-row" type="button" on:click={plan}><Icon name="plan" size={14} /> Lernzeit planen</button>
        {/if}
        <button class="btn btn-sm btn-ghost p-row" type="button" on:click={() => { close(); navigate(`/homework?id=${item.id}`); }}><Icon name="homework" size={14} /> In den Hausaufgaben zeigen</button>
      {:else}
        <p class="p-label">Verschieben</p>
        <div class="p-chips">
          <button class="chip" type="button" on:click={() => moveExam(-1)}>1 Tag früher</button>
          <button class="chip" type="button" on:click={() => moveExam(1)}>1 Tag später</button>
        </div>
        <button class="btn btn-sm btn-ghost p-row" type="button" on:click={() => { close(); navigate(`/exams?id=${item.id}`); }}><Icon name="exams" size={14} /> Auf der Prüfungsseite zeigen</button>
      {/if}
      <button class="btn btn-sm btn-ghost p-row danger" type="button" on:click={remove}><Icon name="trash" size={14} /> Löschen</button>
    </div>
  {/if}
{/snippet}

<style>
  .peek {
    position: fixed;
    z-index: 120;
    width: 340px;
    max-width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    padding: 10px 14px 14px;
    border: 1px solid var(--rule);
    border-top: 2px solid var(--c);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-3, 0 12px 32px rgb(0 0 0 / 0.18));
    animation: p-in 140ms var(--ease-out, ease-out);
  }
  @keyframes p-in {
    from {
      opacity: 0;
      transform: translateY(3px) scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .peek {
      animation: none;
    }
  }
  .peek-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sheet-body {
    padding: 0 var(--space-4, 16px) var(--space-4, 16px);
  }
  .p-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-right: -6px;
  }
  .p-kind {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 600;
  }
  .p-kind :global(svg) {
    color: var(--c);
  }
  .p-close {
    width: 28px;
    height: 28px;
    color: var(--ink-3);
  }
  .p-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .p-title.done {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .p-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 0;
    color: var(--ink-2);
    font-size: 13px;
  }
  .p-mod {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
  }
  .p-mod i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c);
  }
  .p-imp {
    color: var(--warn);
    font-weight: 600;
  }
  .p-warn {
    margin: 0;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 13px;
  }
  .p-notes,
  .p-grade {
    margin: 0;
    color: var(--ink-2);
    font-size: 13px;
    white-space: pre-line;
  }
  .p-steps {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 14px;
  }
  .p-steps label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    cursor: pointer;
  }
  .p-steps .done {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .p-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }
  .p-more {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--rule);
  }
  .p-label {
    margin: 0;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 600;
  }
  .p-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .p-row {
    justify-content: flex-start;
  }
  .p-row.danger {
    color: var(--danger);
  }
</style>
