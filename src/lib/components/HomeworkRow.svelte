<script>
  import { createEventDispatcher } from 'svelte';
  import { appState, moduleTitle, updateHomework, toggleSubtask, addSubtask } from '../stores/app.js';
  import { tick } from 'svelte';
  import { MAX_SUBTASKS } from '../data/entities.js';
  import { formatDate, relativeDayLabel, daysUntil, addDays, todayKey } from '../data/dates.js';
  import { swipe } from '../actions/swipe.js';
  import { mobileMode } from '../stores/mobile.js';
  import { toast } from '../stores/toast.js';
  import { navigate } from '../router.js';
  import Sheet from './Sheet.svelte';
  import { subtaskCount, nextSessionFor, formatMinutes } from '../data/planning.js';
  import { describeRecurrence } from '../data/recurrence.js';
  import { notesForItem } from '../data/wikiLinks.js';
  import { noteLinkIndex } from '../stores/notes.js';
  import { hint } from '../actions/hint.js';
  import { focusPath } from '../stores/viewPrefs.js';
  import { contextMenu, openContextMenu, rowMenu } from '../stores/contextMenu.js';
  import Icon from './Icon.svelte';
  import PlanSessionDialog from './PlanSessionDialog.svelte';
  import RescheduleDialog from './RescheduleDialog.svelte';

  export let hw;
  /** Shared clock value so due labels roll over at midnight. */
  export let now = new Date();
  /** Selection mode (bulk actions): the box and the row select instead. */
  export let selecting = false;
  export let selected = false;
  const dispatch = createEventDispatcher();

  $: days = hw.dueDate ? daysUntil(hw.dueDate, now) : null;
  $: overdue = !hw.done && days !== null && days < 0;
  $: module = hw.moduleId ? moduleTitle($appState, hw.moduleId) : '';
  $: recurrenceLabel = describeRecurrence(hw.recurrence);
  $: steps = subtaskCount(hw);
  $: noteCount = notesForItem($appState, 'homework', hw.id, $noteLinkIndex).length;
  $: nextSession = hw.done ? null : nextSessionFor($appState, 'homework', hw.id, now);
  let stepsOpen = false;
  let newStep = '';
  let stepInput;

  /** Tick a step; when it was the last open one, offer to finish the homework. */
  function tickStep(st) {
    const before = subtaskCount(hw);
    toggleSubtask(hw.id, st.id);
    if (!st.done && !hw.done && before.done + 1 === before.total) {
      toast('Alle Schritte erledigt', { action: { label: 'Aufgabe abhaken', fn: () => dispatch('toggle', hw) } });
    }
  }

  function addStep() {
    if (addSubtask(hw.id, newStep)) newStep = '';
  }

  async function openSteps() {
    stepsOpen = true;
    await tick();
    stepInput?.focus();
  }
  let planOpen = false;
  let moveOpen = false;
  let actionsOpen = false;

  // Phone mode: swipe right to tick off, left to move to tomorrow. Both also
  // exist as buttons (the box and the ⋯ menu).
  $: swipeOptions = {
    enabled: $mobileMode,
    right: { label: hw.done ? 'Wieder öffnen' : 'Erledigt', run: () => dispatch('toggle', hw) },
    left: hw.done ? null : { label: 'Morgen', run: postpone },
  };

  function postpone() {
    const before = hw.dueDate;
    const id = hw.id;
    updateHomework(id, { dueDate: addDays(todayKey(now), 1) });
    toast('Auf morgen verschoben', { action: { label: 'Rückgängig', fn: () => updateHomework(id, { dueDate: before }) } });
  }

  function sheetAction(fn) {
    actionsOpen = false;
    fn();
  }

  /* ---- Actions: a sheet in phone mode; elsewhere one menu for ⋯ and right-click ---- */
  let menuBtn;
  let wrap;

  function toggleImportant() {
    updateHomework(hw.id, { important: !hw.important });
  }

  function menuItems() {
    const items = [{ label: hw.done ? 'Wieder öffnen' : 'Erledigt', icon: 'check', run: () => dispatch('toggle', hw) }];
    if (!hw.done) {
      items.push(
        { label: 'Fokus starten', icon: 'focus', run: () => navigate(focusPath('homework', hw.id)) },
        { label: 'Lernzeit planen', icon: 'plan', run: () => (planOpen = true) },
        { separator: true },
        { label: 'Auf morgen', icon: 'move', disabled: hw.dueDate === addDays(todayKey(now), 1), run: postpone },
        { label: 'Verschieben…', icon: 'calendar', run: () => (moveOpen = true) },
        { label: hw.important ? 'Nicht mehr wichtig' : 'Als wichtig markieren', icon: 'star', run: toggleImportant },
        { label: 'Notiz dazu schreiben', icon: 'notes', run: () => navigate(`/notes/new?for=homework:${hw.id}`) },
        { label: 'Schritt hinzufügen', icon: 'plus', disabled: steps.total >= MAX_SUBTASKS, run: openSteps },
      );
    }
    items.push(
      { separator: true },
      { label: 'Bearbeiten', icon: 'edit', run: () => dispatch('edit', hw) },
      { label: 'Löschen', icon: 'trash', danger: true, run: () => dispatch('delete', hw) },
    );
    return items;
  }

  function openMenu(event) {
    if ($mobileMode) actionsOpen = true;
    else openContextMenu(event, menuItems, { label: `Aktionen für ${hw.title}` });
  }


  $: menuHere = !!$contextMenu && !!wrap && wrap.contains($contextMenu.from);

  /** Keep only the rows' own space: subtasks open below the row. */
  $: stepsId = `hw-steps-${hw.id}`;

  function sessionLabel(s) {
    const day = relativeDayLabel(s.date, now) || formatDate(s.date, 'short');
    return s.start ? `${day} ${s.start}` : day;
  }
</script>

<div class="hw-wrap" class:done={hw.done} data-item-id={hw.id} use:swipe={selecting ? { enabled: false } : swipeOptions} bind:this={wrap} use:rowMenu={{ items: menuItems, label: `Aktionen für ${hw.title}`, enabled: !selecting }}>
<div class="hw-row" class:done={hw.done} class:overdue class:selecting class:selected class:menu-open={menuHere}>
  {#if selecting}
    <button
      class="check select"
      type="button"
      aria-pressed={selected}
      aria-label={`Auswählen: ${hw.title}`}
      on:click={() => dispatch('select', hw)}
    >
      <span class="box round" aria-hidden="true">
        {#if selected}<Icon name="check" size={14} />{/if}
      </span>
    </button>
  {:else}
    <button
      class="check"
      type="button"
      aria-pressed={hw.done}
      aria-label={`${hw.done ? 'Erledigt' : 'Offen'}: ${hw.title}`}
      on:click={() => dispatch('toggle', hw)}
      use:hint={{ text: hw.done ? 'Wieder öffnen' : 'Als erledigt markieren' }}
    >
      <span class="box" aria-hidden="true">
        {#if hw.done}<Icon name="check" size={14} />{/if}
      </span>
    </button>
  {/if}

  <button
    class="body"
    type="button"
    tabindex={selecting ? -1 : undefined}
    on:click={() => (selecting ? dispatch('select', hw) : dispatch('edit', hw))}
    use:hint={{ text: selecting ? '' : 'Bearbeiten' }}
  >
    <span class="title">{#if hw.important}<span class="imp" aria-label="Wichtig"><Icon name="star" size={12} /></span>{/if}{hw.title}</span>
    <span class="meta">
      {#if module}<span class="module">{module}</span>{/if}
      {#if hw.dueDate}
        <span class="due mono">{formatDate(hw.dueDate, 'short')}</span>
        {#if !hw.done && relativeDayLabel(hw.dueDate, now)}
          <span class="rel" class:overdue-text={overdue}>{relativeDayLabel(hw.dueDate, now)}</span>
        {/if}
      {:else}
        <span class="rel">ohne Datum</span>
      {/if}
      {#if recurrenceLabel}<span class="recur">{recurrenceLabel}</span>{/if}
      {#if hw.estimateMinutes}<span class="est">≈ {formatMinutes(hw.estimateMinutes)}</span>{/if}
      {#if noteCount}<span class="noted"><Icon name="notes" size={12} /> {noteCount === 1 ? 'Notiz' : `${noteCount} Notizen`}</span>{/if}
      {#if nextSession}<span class="planned">geplant {sessionLabel(nextSession)}</span>{/if}
    </span>
  </button>

  {#if steps.total}
    <button
      class="steps mono"
      type="button"
      aria-expanded={stepsOpen}
      aria-controls={stepsId}
      aria-label={`Teilaufgaben: ${steps.done} von ${steps.total} erledigt`}
      on:click={() => (stepsOpen = !stepsOpen)}
    >{steps.done}/{steps.total}</button>
  {/if}

  {#if !selecting}
    <!-- One action stays visible: start working on it. Hovering adds two quick ones; the rest is in ⋯ or a right-click. -->
    {#if !hw.done}
      <span class="quick">
        {#if hw.dueDate !== addDays(todayKey(now), 1)}
          <button class="quick-btn" type="button" on:click={postpone} aria-label={`${hw.title} auf morgen verschieben`} use:hint={{ text: 'Auf morgen' }}>
            <Icon name="move" size={15} />
          </button>
        {/if}
        <button class="quick-btn" class:on={hw.important} type="button" on:click={toggleImportant} aria-pressed={!!hw.important} aria-label={hw.important ? `${hw.title} nicht mehr wichtig` : `${hw.title} als wichtig markieren`} use:hint={{ text: hw.important ? 'Nicht mehr wichtig' : 'Wichtig' }}>
          <Icon name="star" size={15} />
        </button>
      </span>
      <a
        class="focus-btn"
        href={`#${focusPath('homework', hw.id)}`}
        aria-label={`Fokus starten: ${hw.title}`}
        use:hint={{ text: 'Fokus starten' }}
      >
        <Icon name="play" size={14} />
        <span class="focus-label">Fokus</span>
      </a>
    {/if}
    <button
      class="more-btn"
      type="button"
      bind:this={menuBtn}
      aria-label={`Aktionen für ${hw.title}`}
      aria-haspopup={$mobileMode ? 'dialog' : 'menu'}
      aria-expanded={menuHere || actionsOpen}
      use:hint={{ text: 'Weitere Aktionen' }}
      on:click={openMenu}
    >
      <Icon name="more" size={18} />
    </button>
  {/if}
</div>
{#if stepsOpen}
  <ul class="step-list" id={stepsId}>
    {#each hw.subtasks || [] as st (st.id)}
      <li>
        <label class="step" class:done={st.done}>
          <input type="checkbox" checked={st.done} on:change={() => tickStep(st)} />
          <span>{st.text}</span>
        </label>
      </li>
    {/each}
    {#if !hw.done && steps.total < MAX_SUBTASKS}
      <li>
        <form class="step-add" on:submit|preventDefault={addStep}>
          <input
            class="step-input"
            bind:this={stepInput}
            bind:value={newStep}
            placeholder="Schritt hinzufügen…"
            aria-label={`Schritt zu ${hw.title} hinzufügen`}
            maxlength="200"
            on:keydown={(e) => e.key === 'Escape' && !newStep && (stepsOpen = false)}
          />
        </form>
      </li>
    {/if}
  </ul>
{/if}
</div>
{#if planOpen}<PlanSessionDialog open homeworkId={hw.id} on:close={() => (planOpen = false)} />{/if}
{#if moveOpen}<RescheduleDialog open {hw} on:close={() => (moveOpen = false)} />{/if}
{#if actionsOpen}
  <Sheet open title={hw.title} on:close={() => (actionsOpen = false)}>
    <div class="sheet-actions">
      {#if !hw.done}
        <button type="button" on:click={() => sheetAction(() => navigate(focusPath('homework', hw.id)))}><Icon name="focus" size={18} />Fokus starten</button>
        <button type="button" on:click={() => sheetAction(() => (planOpen = true))}><Icon name="plan" size={18} />Lernzeit planen</button>
        <button type="button" on:click={() => sheetAction(postpone)}><Icon name="move" size={18} />Auf morgen</button>
        <button type="button" on:click={() => sheetAction(() => (moveOpen = true))}><Icon name="calendar" size={18} />Verschieben…</button>
        <button type="button" on:click={() => sheetAction(() => updateHomework(hw.id, { important: !hw.important }))}><Icon name="star" size={18} />{hw.important ? 'Nicht mehr wichtig' : 'Als wichtig markieren'}</button>
        {#if steps.total < MAX_SUBTASKS}<button type="button" on:click={() => sheetAction(openSteps)}><Icon name="plus" size={18} />Schritt hinzufügen</button>{/if}
      {/if}
      <button type="button" on:click={() => sheetAction(() => dispatch('edit', hw))}><Icon name="edit" size={18} />Bearbeiten</button>
      <button type="button" class="danger" on:click={() => sheetAction(() => dispatch('delete', hw))}><Icon name="trash" size={18} />Löschen</button>
    </div>
  </Sheet>
{/if}

<style>
  /* Row actions: one visible primary action (Fokus) and ⋯ for the rest. */
  .focus-btn {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-medium);
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    text-decoration: none;
    opacity: 0.78;
    pointer-events: auto;
    transition: opacity 140ms var(--ease-out), border-color var(--motion-quick), color var(--motion-quick);
  }
  .hw-row:hover .focus-btn,
  .hw-row:focus-within .focus-btn,
  .hw-row.menu-open .focus-btn {
    opacity: 1;
  }
  .hw-row .focus-btn:hover {
    border-color: var(--accent);
    color: var(--accent-strong);
  }
  .more-btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-medium);
    background: none;
    color: var(--ink-3);
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .more-btn:hover,
  .more-btn[aria-expanded='true'] {
    background: var(--surface);
    color: var(--ink);
  }

  /* Phone mode: icon-only focus button, a sheet for ⋯; rows can be swiped. */
  :global(:root[data-phone]) .focus-btn {
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink-3);
    opacity: 1;
    pointer-events: auto;
  }
  :global(:root[data-phone]) .focus-label {
    display: none;
  }
  :global(:root[data-phone]) .more-btn {
    width: 44px;
    height: 44px;
  }
  /* Quick actions: shown while the pointer is on the row (never in phone mode). */
  .quick {
    display: none;
    flex: none;
    align-items: center;
    gap: 2px;
  }
  .hw-row:hover .quick,
  .hw-row:focus-within .quick,
  .hw-row.menu-open .quick {
    display: flex;
  }
  :global(:root[data-phone]) .quick {
    display: none;
  }
  .quick-btn {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-3);
    transition: background-color 120ms ease, color 120ms ease;
  }
  .quick-btn:hover {
    background: var(--surface);
    color: var(--ink);
  }
  .quick-btn.on {
    color: var(--warn);
  }
  .hw-row.menu-open {
    background: var(--surface-2);
  }
  /* Selection mode */
  .box.round {
    border-radius: 50%;
  }
  .selected .box {
    background: var(--accent);
    border-color: var(--accent);
  }
  .hw-row.selected {
    background: color-mix(in srgb, var(--accent) 7%, transparent);
  }
  :global(:root[data-phone]) .hw-wrap {
    position: relative;
    touch-action: pan-y;
    overflow: hidden;
    border-radius: var(--radius-2);
  }
  :global(:root[data-phone]) .hw-row {
    position: relative;
    z-index: 1;
    background: var(--frame);
    transform: translateX(var(--swipe-x, 0));
    transition: transform 220ms var(--ease-out);
  }
  :global(.hw-wrap.swiping) .hw-row {
    transition: none;
  }
  /* What lets go would do, behind the row. */
  :global(.hw-wrap[data-swipe])::before {
    content: attr(data-swipe-label);
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    padding: 0 20px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 650;
  }
  :global(.hw-wrap[data-swipe='left'])::before {
    justify-content: flex-end;
  }
  :global(.hw-wrap[data-swipe='right'][data-swipe-ready])::before {
    background: var(--ok);
    color: var(--accent-ink);
  }
  :global(.hw-wrap[data-swipe='left'][data-swipe-ready])::before {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .sheet-actions {
    display: flex;
    flex-direction: column;
    padding-bottom: 4px;
  }
  .sheet-actions button {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    padding: 0 6px;
    border: 0;
    border-radius: 12px;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-base);
    text-align: left;
  }
  .sheet-actions button :global(svg) {
    color: var(--ink-2);
  }
  .sheet-actions button:active {
    background: var(--surface-2);
  }
  .sheet-actions .danger,
  .sheet-actions .danger :global(svg) {
    color: var(--danger);
  }
  .hw-row {
    display: flex;
    align-items: center;
    gap: 2px;
    min-height: 56px;
    padding: 2px var(--space-1);
    border-radius: var(--radius-2);
  }
  .hw-row:hover {
    background: var(--surface-2);
  }
  .check {
    display: grid;
    place-items: center;
    width: 40px;
    height: 44px;
    flex: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent-ink);
  }
  .box {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 7px;
    background: var(--surface);
    transition: background var(--motion), border-color var(--motion);
  }
  .check:hover .box {
    border-color: var(--accent);
  }
  .done .box {
    background: var(--accent);
    border-color: var(--accent);
  }
  .noted {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    flex: 1;
    min-width: 0;
    min-height: 44px;
    border: 0;
    background: transparent;
    padding: var(--space-1) var(--space-1);
    text-align: left;
  }
  .title {
    font-size: var(--text-sm);
    font-weight: 550;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .done .title {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .meta > span + span::before {
    content: '·';
    margin-right: 8px;
    color: var(--ink-3);
    font-weight: 400;
  }
  .module {
    color: var(--ink-2);
  }
  .overdue-text {
    color: var(--warn);
    font-weight: 600;
  }
  .imp {
    display: inline-flex;
    margin-right: 4px;
    color: var(--warn);
    vertical-align: -1px;
  }
  .imp :global(svg) {
    fill: currentColor;
  }
  .est,
  .planned {
    color: var(--ink-2);
  }
  .planned {
    color: var(--accent);
  }
  .steps {
    flex: none;
    min-width: 40px;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-1);
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .steps[aria-expanded='true'] {
    border-color: var(--accent);
    color: var(--ink);
  }
  .step-list {
    list-style: none;
    margin: 0 0 var(--space-2);
    padding: 0 var(--space-2) 0 52px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .step-add {
    display: flex;
    min-height: 32px;
    align-items: center;
  }
  .step-input {
    flex: 1;
    min-width: 0;
    padding: 4px 6px;
    border: 1px dashed var(--rule);
    border-radius: var(--radius-soft, 6px);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
  }
  .step-input:focus {
    outline: none;
    border-style: solid;
    border-color: var(--accent);
  }
  .step.done span {
    color: var(--ink-3);
    text-decoration: line-through;
  }
</style>
