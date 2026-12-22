<script>
  /**
   * Desktop Month Grid: hairline-divided calendar matrix with semantic ARIA
   * gridcells (no nested interactive buttons). Entries drag across days to
   * reschedule via calendarMoves.js; Alt+ArrowLeft/Right moves the focused entry.
   */
  import { createEventDispatcher } from 'svelte';
  import { formatDate, addDays } from '../../data/dates.js';
  import { rowMenu } from '../../stores/contextMenu.js';
  import { moveToDate } from '../../services/calendarMoves.js';

  export let weeks = [];
  export let weekdayLabels = [];
  export let selected = '';
  export let year = 2026;
  export let month = 0;
  export let entriesForFn = () => [];
  export let dayMenuFn = () => ({ label: '', items: () => [] });

  const dispatch = createEventDispatcher();

  let drag = null; // { entry, fromKey, x0, y0, moving }
  let dropKey = '';
  let lastMovedAt = 0;
  let ghostEl;
  let ghostTitleEl;

  // The model always has six weeks; a last row that only shows the next month goes.
  $: rows = weeks.filter((week, i) => i < 4 || week.some((day) => day.key.slice(0, 7) === monthPrefix));
  $: monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const monthName = new Intl.DateTimeFormat('de-CH', { month: 'short' });
  /** The first day of a month names it, so the edge between two months is clear. */
  function dayLabel(key) {
    const n = Number(key.slice(8, 10));
    return n === 1 ? `1. ${monthName.format(new Date(`${key}T12:00:00`))}` : String(n);
  }

  function isInMonth(key) {
    return key.slice(0, 7) === monthPrefix;
  }

  function dayKeyAt(x, y) {
    const el = typeof document !== 'undefined'
      ? document.elementFromPoint(x, y)?.closest?.('.month-grid .day[data-key]')
      : null;
    return el?.getAttribute('data-key') || '';
  }

  function onEntryDown(event, entry, fromKey) {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    event.stopPropagation();
    drag = { entry, fromKey, x0: event.clientX, y0: event.clientY, moving: false };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', cancelDrag);
  }

  function onDragMove(event) {
    if (!drag) return;
    if (!drag.moving && Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 6) return;
    if (!drag.moving) {
      drag.moving = true;
      drag = drag;
      if (ghostEl && ghostTitleEl) {
        ghostEl.style.setProperty('--c', drag.entry.color || 'var(--accent)');
        ghostTitleEl.textContent = drag.entry.title;
        ghostEl.style.opacity = '1';
      }
    }
    if (ghostEl) {
      ghostEl.style.transform = `translate3d(${event.clientX + 10}px, ${event.clientY - 12}px, 0)`;
    }
    dropKey = dayKeyAt(event.clientX, event.clientY);
  }

  function hideGhost() {
    if (ghostEl) {
      ghostEl.style.opacity = '0';
      ghostEl.style.transform = 'translate3d(-9999px, 0, 0)';
    }
  }

  function cleanupListeners() {
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
    window.removeEventListener('pointercancel', cancelDrag);
  }

  function onDragUp() {
    cleanupListeners();
    hideGhost();
    if (!drag) return;
    const { entry, fromKey, moving } = drag;
    const to = dropKey;
    drag = null;
    dropKey = '';
    if (!moving) return;
    lastMovedAt = Date.now();
    if (!to || to === fromKey) return;
    const kind = entry.kind === 'hw' ? 'homework' : entry.kind;
    if (moveToDate(kind, entry.id.slice(2), to).ok) dispatch('select', to);
  }

  function cancelDrag() {
    cleanupListeners();
    hideGhost();
    drag = null;
    dropKey = '';
  }

  function onEntryClick(event, entry) {
    event.stopPropagation();
    if (Date.now() - lastMovedAt < 180) return;
    dispatch('entryClick', { event, entry });
  }

  function onEntryKey(event, entry, fromKey) {
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      event.stopPropagation();
      const kind = entry.kind === 'hw' ? 'homework' : entry.kind;
      const to = addDays(fromKey, event.key === 'ArrowLeft' ? -1 : 1);
      if (moveToDate(kind, entry.id.slice(2), to).ok) dispatch('select', to);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      dispatch('entryClick', { event, entry });
    }
  }

  function onCellClick(event, key) {
    if (Date.now() - lastMovedAt < 180) return;
    dispatch('dayClick', { event, key });
  }

  function onCellKey(event, key) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dispatch('dayClick', { event, key });
    }
  }
</script>

<svelte:window on:keydown={(e) => e.key === 'Escape' && drag && cancelDrag()} />

<div class="month-wrap">
  <div class="drag-pill" bind:this={ghostEl} aria-hidden="true">
    <i class="e-dot"></i>
    <span class="e-title" bind:this={ghostTitleEl}></span>
  </div>
  <div class="weekdays" aria-hidden="true">
    {#each weekdayLabels as label}
      <span>{label}</span>
    {/each}
  </div>

  <div
    class="grid month-grid"
    role="grid"
    aria-label="Monatsraster"
    style={`--rows:${rows.length}`}
  >
    {#each rows as week, wi (wi)}
      <div class="row" role="row">
      {#each week as day (day.key)}
        {@const entries = entriesForFn(day)}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          class="day"
          class:out={!isInMonth(day.key)}
          class:today={day.isToday}
          class:selected={selected === day.key}
          class:drop={drag?.moving && dropKey === day.key}
          class:dragging={drag?.moving}
          data-key={day.key}
          role="gridcell"
          tabindex={selected === day.key ? 0 : -1}
          aria-selected={selected === day.key}
          aria-label={`${formatDate(day.key, 'long')}${day.isToday ? ', heute' : ''}${day.homework.length ? `, ${day.homework.length} Hausaufgaben` : ''}${day.exams.length ? `, ${day.exams.length} Prüfungen` : ''}${day.sessions.length ? `, ${day.sessions.length} Lernzeiten` : ''}`}
          on:click={(e) => onCellClick(e, day.key)}
          on:dblclick={() => dispatch('openDay', day.key)}
          on:keydown={(e) => onCellKey(e, day.key)}
          use:rowMenu={dayMenuFn(day.key)}
        >
          <div class="day-head">
            <button
              class="num-btn mono"
              type="button"
              tabindex="-1"
              aria-label={`${formatDate(day.key, 'long')} öffnen`}
              on:click|stopPropagation={() => dispatch('openDay', day.key)}
            >
              {dayLabel(day.key)}
            </button>
          </div>

          <div class="entries">
            {#each entries.slice(0, 3) as entry (entry.id)}
              <button
                class="entry {entry.kind}"
                class:lifted={drag?.moving && drag.entry.id === entry.id}
                type="button"
                style={`--c:${entry.color}`}
                title="Ziehen oder Alt + ←/→, um den Tag zu ändern"
                on:click={(e) => onEntryClick(e, entry)}
                on:keydown={(e) => onEntryKey(e, entry, day.key)}
                on:pointerdown={(e) => onEntryDown(e, entry, day.key)}
              >
                <i class="e-dot" aria-hidden="true"></i>
                {#if entry.time}<b class="e-time mono">{entry.time}</b>{/if}
                <span class="e-title">{entry.title}</span>
              </button>
            {/each}
            {#if entries.length > 3}
              <button
                class="more"
                type="button"
                tabindex="-1"
                on:click|stopPropagation={() => dispatch('openDay', day.key)}
              >
                +{entries.length - 3} weitere
              </button>
            {/if}
          </div>
        </div>
      {/each}
      </div>
    {/each}
  </div>
</div>

<style>
  .month-wrap {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .drag-pill {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 100;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 220px;
    padding: 4px 10px;
    border-radius: 7px;
    border: 1px solid color-mix(in srgb, var(--c, var(--accent)) 55%, transparent);
    background: var(--surface);
    box-shadow: var(--shadow-2);
    color: var(--ink);
    font-size: 0.72rem;
    font-weight: 500;
    pointer-events: none;
    opacity: 0;
    transform: translate3d(-9999px, 0, 0);
    will-change: transform;
  }
  .weekdays {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-bottom: 1px solid var(--rule);
    background: var(--frame);
    flex: none;
  }
  .weekdays span {
    padding: 8px 10px;
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--ink-3);
    text-align: left;
    border-left: 1px solid var(--rule-soft);
  }
  .weekdays span:first-child {
    border-left: 0;
  }

  .grid.month-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows, 6), minmax(76px, 1fr));
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0;
    gap: 0;
  }

  .day {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    min-height: 0;
    padding: 6px 6px 8px;
    border-left: 1px solid var(--rule-soft);
    border-bottom: 1px solid var(--rule-soft);
    background: transparent;
    color: var(--ink);
    overflow: hidden;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out);
  }
  .row {
    display: contents;
  }
  .day:first-child {
    border-left: 0;
  }
  @media (hover: hover) and (pointer: fine) {
    .day:hover {
      background: var(--surface-soft);
    }
  }
  .day:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    z-index: 2;
  }
  .day.out {
    background: color-mix(in srgb, var(--surface-sunken) 65%, transparent);
    color: var(--ink-3);
  }
  .day.selected {
    background: color-mix(in srgb, var(--accent) 4%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 32%, transparent);
  }
  .day.dragging {
    cursor: grabbing;
  }
  .day.drop {
    background: color-mix(in srgb, var(--accent) 9%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--accent);
    z-index: 2;
  }

  .day-head {
    display: flex;
    align-items: center;
    justify-content: flex-start;
  }
  .num-btn {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 5px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    font-size: 0.75rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .num-btn:hover {
      background: var(--surface-2);
    }
  }
  .day.today .num-btn {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }

  .entries {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .entry {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 100%;
    min-width: 0;
    padding: 2px 6px;
    border: 0;
    border-radius: 5px;
    background: color-mix(in srgb, var(--c) 12%, var(--surface));
    color: var(--ink);
    font: inherit;
    font-size: 0.7rem;
    line-height: 1.35;
    text-align: left;
    cursor: grab;
    transition: background-color 120ms var(--ease-out), opacity 120ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .entry:hover {
      background: color-mix(in srgb, var(--c) 20%, var(--surface));
    }
  }
  .entry:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .entry.exam {
    background: color-mix(in srgb, var(--c) 18%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 55%, transparent);
    font-weight: 600;
  }
  .entry.hw {
    background: transparent;
    color: var(--ink-2);
  }
  @media (hover: hover) and (pointer: fine) {
    .entry.hw:hover {
      background: var(--surface-2);
    }
  }
  .entry.lifted {
    opacity: 0.35;
  }
  .e-dot {
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: 50%;
    background: var(--c);
  }
  .e-time {
    flex: none;
    font-weight: 500;
    font-size: 0.66rem;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .e-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .more {
    align-self: flex-start;
    padding: 1px 6px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: 0.68rem;
    font-weight: 500;
    cursor: pointer;
  }
  @media (hover: hover) and (pointer: fine) {
    .more:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
</style>
