<script>
  /**
   * Spatial Calendar — Continuous Multi-Month Week-Row Tape.
   * - Scroll smoothly across month boundaries at your own tempo (you can see
   *   in between two months seamlessly, e.g. late Dec + early Jan).
   * - Gently snaps to the nearest week-row grid line on settle (never cut mid-row,
   *   never yanked a whole month at once).
   * - Full mouse matrix: click/hover `+` for QuickAdd, double-click or middle-click
   *   for Day view, right-click for context menus, and silky drag-and-drop with
   *   exact grab offset + live dashed drop placeholder inside the target cell.
   */
  import { createEventDispatcher, onMount, onDestroy, tick } from 'svelte';
  import { formatDate, addDays, parseDateKey, startOfWeek, dateKey, todayKey } from '../../data/dates.js';
  import { rowMenu, openContextMenu } from '../../stores/contextMenu.js';
  import { moveToDate } from '../../services/calendarMoves.js';
  import { hapticTap } from '../../services/vfx.js';
  import { createTapeScroller, isDiscreteMouseWheel, normalizeWheelDelta } from './wheelPhysics.js';

  /** Monday YYYY-MM-DD of the first visible week row (or derived from year/month). */
  export let firstWeekStart = '';
  /** One month exactly, no tape: MonthPager.svelte moves it sideways. */
  export let fixed = false;
  export let weeks = []; // Fallback when passed from legacy/snapshot callers
  export let weekdayLabels = [];
  export let selected = '';
  export let year = 2026;
  export let month = 0;
  export let appStateData = null;
  export let entriesForFn = () => [];
  export let dayMenuFn = () => ({ label: '', items: () => [] });

  const dispatch = createEventDispatcher();
  const VISIBLE_ROWS = 6;

  let viewportEl;
  let tapeEl;
  let cachedRowH = 110;
  let tapeResizeObs = null;
  let tapeScroller = null;
  let localStart = '';
  let drag = null;
  let dropKey = '';
  let lastMovedAt = 0;
  let ghostEl;
  let ghostTitleEl;
  let ghostTimeEl;

  $: today = todayKey();
  $: propStart = firstWeekStart || (weeks[0]?.[0]?.key) || dateKey(startOfWeek(new Date(year, month, 1)));
  $: if (propStart && propStart !== localStart) {
    localStart = propStart;
  }
  $: effectiveStart = localStart || propStart;

  // Build 8 continuous week rows (1 before + 6 visible + 1 after) so scrolling across months is infinite!
  function buildWeekRow(monKey, state) {
    return Array.from({ length: 7 }, (_, i) => {
      const key = addDays(monKey, i);
      const homework = state ? (state.homework || []).filter((h) => !h.done && h.dueDate === key) : [];
      const exams = state ? (state.exams || []).filter((e) => e.date === key) : [];
      const sessions = state ? (state.sessions || []).filter((s) => s.date === key && s.status !== 'skipped') : [];
      return { key, isToday: key === today, homework, exams, sessions };
    });
  }

  $: tapeWeeks = appStateData
    ? Array.from({ length: fixed ? VISIBLE_ROWS : VISIBLE_ROWS + 2 }, (_, wi) => buildWeekRow(addDays(effectiveStart, (fixed ? wi : wi - 1) * 7), appStateData))
    : weeks;

  // Determine the dominant visible month (from the middle visible row) for subtle alternate-month tinting
  $: midKey = addDays(effectiveStart, 17);
  $: dominantMonthPrefix = midKey ? midKey.slice(0, 7) : `${year}-${String(month + 1).padStart(2, '0')}`;

  function isDominantMonth(key) {
    return key.slice(0, 7) === dominantMonthPrefix;
  }

  function shortMonthLabel(key) {
    const d = parseDateKey(key);
    if (!d) return '';
    return new Intl.DateTimeFormat('de-CH', { month: 'short' }).format(d).replace('.', '');
  }

  function isoWeekNum(key) {
    const d = parseDateKey(key);
    if (!d) return '';
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  }

  function updateCachedRowH() {
    const h = viewportEl?.clientHeight;
    if (h && h > 0) cachedRowH = h / VISIBLE_ROWS;
  }

  function applyTapeY(px) {
    if (!tapeEl) return;
    tapeEl.style.transition = 'none';
    tapeEl.style.transform = `translate3d(0, ${px}px, 0)`;
  }

  function onMonthWheel(event) {
    // Ctrl/Cmd + wheel belongs to CalendarWorkspace zoom!
    if (!appStateData || event.ctrlKey || event.metaKey || !tapeScroller) return;
    // Both vertical scroll and horizontal swipe smoothly drive the continuous week-row tape
    const primary = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (Math.abs(primary) < 1.5) return;
    event.preventDefault();
    event.stopPropagation();

    if (isDiscreteMouseWheel(event, primary)) {
      // Discrete mouse wheel (works at any Windows DPI 100%-200% & Firefox deltaMode=1):
      // Every notch cleanly glides 1 full week row (stacks seamlessly when spinning faster!)
      tapeScroller.scrollDiscrete(primary > 0 ? 1 : -1);
      return;
    }

    // Continuous trackpad: 1:1 direct finger tracking, then smooth easeOutCubic snap to nearest week row
    const deltaPx = normalizeWheelDelta(event, primary);
    tapeScroller.scrollContinuous(deltaPx * 0.95, { autoSettle: true, settleDelayMs: 110 });
  }

  onMount(() => {
    if (viewportEl && appStateData && !fixed) {
      tapeScroller = createTapeScroller({
        getStepSize: () => cachedRowH,
        onShift: async (steps) => {
          const nextStart = addDays(effectiveStart, steps * 7);
          localStart = nextStart;
          dispatch('monthTapeShift', { firstWeekStart: nextStart, deltaWeeks: steps });
          await tick();
        },
        applyTransform: applyTapeY,
        onTickHaptic: hapticTap,
      });
      viewportEl.addEventListener('wheel', onMonthWheel, { passive: false });
      updateCachedRowH();
      if (typeof ResizeObserver !== 'undefined') {
        tapeResizeObs = new ResizeObserver(updateCachedRowH);
        tapeResizeObs.observe(viewportEl);
      }
    }
  });

  onDestroy(() => {
    if (viewportEl) viewportEl.removeEventListener('wheel', onMonthWheel);
    tapeResizeObs?.disconnect();
    tapeScroller?.destroy();
    cleanupListeners();
  });

  function dayKeyAt(x, y) {
    const el = typeof document !== 'undefined'
      ? document.elementFromPoint(x, y)?.closest?.('.sp-month-grid .day[data-key]')
      : null;
    return el?.getAttribute('data-key') || '';
  }

  function onEntryDown(event, entry, fromKey) {
    if (event.button !== 0 || event.pointerType === 'touch' || entry.kind === 'external') return;
    event.stopPropagation();
    const r = event.currentTarget.getBoundingClientRect();
    drag = {
      entry,
      fromKey,
      x0: event.clientX,
      y0: event.clientY,
      grabX: event.clientX - r.left,
      grabY: event.clientY - r.top,
      width: Math.min(230, Math.max(120, Math.round(r.width))),
      moving: false,
    };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', cancelDrag);
  }

  function onDragMove(event) {
    if (!drag) return;
    if (!drag.moving && Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 5) return;
    if (!drag.moving) {
      drag.moving = true;
      drag = drag;
      if (typeof document !== 'undefined') document.body.style.cursor = 'grabbing';
      if (ghostEl && ghostTitleEl) {
        ghostEl.style.setProperty('--c', drag.entry.color || 'var(--accent)');
        ghostEl.style.width = `${drag.width}px`;
        ghostTitleEl.textContent = drag.entry.title;
        if (ghostTimeEl) ghostTimeEl.textContent = drag.entry.time || '';
        ghostEl.style.opacity = '1';
      }
    }
    if (ghostEl) {
      const tx = event.clientX - drag.grabX;
      const ty = event.clientY - drag.grabY;
      ghostEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(1.03)`;
    }
    const nextDrop = dayKeyAt(event.clientX, event.clientY);
    if (nextDrop !== dropKey) {
      dropKey = nextDrop;
      if (nextDrop) hapticTap(4);
    }
  }

  function hideGhost() {
    if (typeof document !== 'undefined') document.body.style.cursor = '';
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
    if (moveToDate(kind, entry.id.slice(2), to).ok) {
      hapticTap(8);
      dispatch('select', to);
    }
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

  function onEntryContextMenu(event, entry, dayKey) {
    event.preventDefault();
    event.stopPropagation();
    const kind = entry.kind === 'hw' ? 'homework' : entry.kind;
    const items = [
      { label: 'Details öffnen', icon: 'edit', run: () => dispatch('entryClick', { event, entry }) },
      { label: 'Tag öffnen', icon: 'calendar', run: () => dispatch('openDay', dayKey) },
    ];
    if (kind !== 'external') {
      items.push({ separator: true });
      items.push({
        label: 'Um 1 Tag verschieben',
        icon: 'chevronRight',
        run: () => moveToDate(kind, entry.id.slice(2), addDays(dayKey, 1)),
      });
    }
    openContextMenu(event, items, { label: entry.title });
  }

  function onEntryKey(event, entry, fromKey) {
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      event.stopPropagation();
      const kind = entry.kind === 'hw' ? 'homework' : entry.kind;
      if (kind === 'external') return;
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

  function onCellAuxClick(event, key) {
    if (event.button !== 1) return;
    event.preventDefault();
    dispatch('openDay', key);
  }

  function onCellKey(event, key) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dispatch('dayClick', { event, key });
    }
  }

  function openWeek(event, week, wi) {
    const rowEl = event.currentTarget.closest?.('[data-week-row]');
    const anchor = week[0]?.key;
    dispatch('openWeek', {
      anchor,
      rowIndex: wi,
      rect: rowEl?.getBoundingClientRect?.() || null,
    });
  }
</script>

<svelte:window on:keydown={(e) => e.key === 'Escape' && drag && cancelDrag()} />

<div class="month-wrap">
  <div class="drag-pill" bind:this={ghostEl} aria-hidden="true">
    <i class="e-dot"></i>
    <b class="e-time mono" bind:this={ghostTimeEl}></b>
    <span class="e-title" bind:this={ghostTitleEl}></span>
  </div>

  <div class="weekdays" aria-hidden="true">
    <span class="wk-gutter-head">KW</span>
    {#each weekdayLabels as label, i}
      <span class:weekend={i >= 5}>{label}</span>
    {/each}
  </div>

  <div class="month-viewport" bind:this={viewportEl}>
    <div
      class="sp-month-grid"
      class:is-tape={!!appStateData && !fixed}
      bind:this={tapeEl}
      role="grid"
      aria-label="Monatsraster"
      style={`--rows:${tapeWeeks.length}`}
    >
      {#each tapeWeeks as week, wi (week[0]?.key || wi)}
        {@const isBuffer = !!appStateData && !fixed && (wi === 0 || wi === tapeWeeks.length - 1)}
        <div
          class="week-row"
          class:buffer-row={isBuffer}
          data-week-row={wi}
          role="row"
          aria-hidden={isBuffer ? 'true' : undefined}
          inert={isBuffer || undefined}
        >
          <div class="wk-cell" role="rowheader">
          <button
            class="wk-num mono"
            type="button"
            aria-label={`Kalenderwoche ${isoWeekNum(week[0].key)} öffnen`}
            title={`KW ${isoWeekNum(week[0].key)} in Wochenansicht öffnen`}
            on:click={(e) => openWeek(e, week, wi)}
          >
            {isoWeekNum(week[0].key)}
          </button>
          </div>

          {#each week as day, di (day.key)}
            {@const entries = entriesForFn(day)}
            {@const dayNum = Number(day.key.slice(8, 10))}
            {@const isMonthFirst = dayNum === 1}
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <div
              class="day"
              class:weekend={di >= 5}
              class:out={!isDominantMonth(day.key)}
              class:today={day.isToday}
              class:selected={selected === day.key}
              class:month-first={isMonthFirst}
              class:drop={drag?.moving && dropKey === day.key}
              class:dragging={drag?.moving}
              data-key={day.key}
              data-week-index={wi}
              role="gridcell"
              tabindex={selected === day.key ? 0 : -1}
              aria-selected={selected === day.key}
              on:click={(e) => onCellClick(e, day.key)}
              on:dblclick={() => dispatch('openDay', day.key)}
              on:auxclick={(e) => onCellAuxClick(e, day.key)}
              on:keydown={(e) => onCellKey(e, day.key)}
              use:rowMenu={dayMenuFn(day.key)}
            >
              <div class="day-head">
                <button
                  class="num-btn mono"
                  type="button"
                  tabindex="-1"
                  aria-label={`${formatDate(day.key, 'long')}${day.isToday ? ', heute,' : ''} öffnen`}
                  on:click|stopPropagation={() => dispatch('openDay', day.key)}
                >
                  {dayNum}
                </button>
                {#if isMonthFirst}<span class="m-tag" aria-hidden="true">{shortMonthLabel(day.key)}</span>{/if}
                <button
                  class="cell-add"
                  type="button"
                  tabindex="-1"
                  aria-label={`Eintrag am ${formatDate(day.key, 'long')} hinzufügen`}
                  title="Eintrag hinzufügen"
                  on:click|stopPropagation={(e) => onCellClick(e, day.key)}
                >
                  +
                </button>
              </div>

              <div class="entries">
                {#each entries.slice(0, 4) as entry (entry.id)}
                  <button
                    class="entry {entry.kind}"
                    class:lifted={drag?.moving && drag.entry.id === entry.id}
                    type="button"
                    style={`--c:${entry.color}`}
                    title={entry.kind === 'external' ? entry.title : 'Ziehen oder Alt + ←/→, um den Tag zu ändern'}
                    on:click={(e) => onEntryClick(e, entry)}
                    on:contextmenu={(e) => onEntryContextMenu(e, entry, day.key)}
                    on:keydown={(e) => onEntryKey(e, entry, day.key)}
                    on:pointerdown={(e) => onEntryDown(e, entry, day.key)}
                  >
                    <i class="e-dot" aria-hidden="true"></i>
                    {#if entry.time}<b class="e-time mono">{entry.time}</b>{/if}
                    <span class="e-title">{entry.title}</span>
                  </button>
                {/each}
                {#if drag?.moving && dropKey === day.key && dropKey !== drag.fromKey}
                  <div class="drop-preview" style={`--c:${drag.entry.color || 'var(--accent)'}`} aria-hidden="true">
                    <i class="e-dot"></i>
                    <span class="e-title">{drag.entry.title}</span>
                  </div>
                {/if}
                {#if entries.length > 4}
                  <button
                    class="more"
                    type="button"
                    tabindex="-1"
                    on:click|stopPropagation={() => dispatch('openDay', day.key)}
                  >
                    +{entries.length - 4} weitere
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .month-wrap {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    background: var(--frame);
  }
  .drag-pill {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 100;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 240px;
    padding: 5px 10px;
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
    grid-template-columns: 36px repeat(7, minmax(0, 1fr));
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
  .weekdays .wk-gutter-head {
    padding: 8px 4px;
    text-align: center;
    border-left: 0;
    font-family: var(--font-mono);
    font-size: 0.625rem;
  }
  .weekdays span.weekend {
    background: color-mix(in srgb, var(--surface-sunken) 55%, transparent);
  }

  .month-viewport {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .sp-month-grid {
    display: grid;
    grid-template-rows: repeat(var(--rows, 6), minmax(0, 1fr));
    height: 100%;
  }
  /* 8-row continuous multi-month tape: 1 row above + 6 visible + 1 row below */
  .sp-month-grid.is-tape {
    /* `top` counts from the viewport's height; a margin in % would count from its width. */
    position: absolute;
    inset: calc(-100% / 6) 0 auto;
    height: calc(800% / 6);
    will-change: transform;
  }

  .week-row {
    display: grid;
    grid-template-columns: 36px repeat(7, minmax(0, 1fr));
    min-height: 0;
    border-bottom: 1px solid var(--rule-soft);
  }
  .week-row:last-child {
    border-bottom-color: transparent;
  }

  .wk-cell {
    display: grid;
    min-width: 0;
    min-height: 0;
  }
  .wk-num {
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 8px 2px 0;
    border: 0;
    background: transparent;
    color: var(--ink-3);
    font-size: 0.65rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: color var(--motion-quick), background-color var(--motion-quick), transform 90ms var(--ease-out);
  }
  .wk-num:hover {
    background: var(--surface-soft);
    color: var(--ink);
  }
  .wk-num:active,
  .num-btn:active {
    transform: scale(0.92);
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
    background: transparent;
    color: var(--ink);
    overflow: hidden;
    cursor: pointer;
    transition: background-color 110ms var(--ease-out);
  }
  .day.weekend {
    background: color-mix(in srgb, var(--surface-sunken) 52%, transparent);
  }
  .day.out {
    background: color-mix(in srgb, var(--surface-sunken) 78%, transparent);
    color: var(--ink-2);
  }
  .day.month-first {
    border-left: 1.5px solid var(--rule-strong);
  }
  @media (hover: hover) and (pointer: fine) {
    .day:hover {
      background: var(--surface-soft);
    }
  }
  .day.today {
    background: color-mix(in srgb, var(--accent) 4%, transparent);
  }
  .day.selected {
    background: color-mix(in srgb, var(--accent) 5%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 34%, transparent);
  }
  .day.dragging { cursor: grabbing; }
  .day.drop {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--accent);
    z-index: 2;
  }

  .day-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }
  .num-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    font-size: 0.75rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 110ms var(--ease-out);
  }
  .num-btn:hover { background: var(--surface-2); }
  .day.today .num-btn {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }
  .m-tag {
    margin: 0 auto 0 -4px;
    font-family: var(--font-ui);
    font-size: 0.65rem;
    font-weight: 600;
    opacity: 0.85;
  }

  .cell-add {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-3);
    font-size: 0.9rem;
    line-height: 1;
    cursor: pointer;
    opacity: 0;
    transition: opacity 120ms var(--ease-out), background-color 110ms var(--ease-out), color 110ms var(--ease-out);
  }
  .day:hover .cell-add,
  .day:focus-within .cell-add { opacity: 1; }
  .cell-add:hover { background: var(--surface-2); color: var(--ink); }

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
    background: color-mix(in srgb, var(--c) 11%, var(--surface));
    color: var(--ink);
    font: inherit;
    font-size: 0.7rem;
    line-height: 1.35;
    text-align: left;
    cursor: grab;
    transition: background-color 110ms var(--ease-out), opacity 110ms var(--ease-out), transform 90ms var(--ease-out);
  }
  .entry.external { cursor: pointer; }
  .entry:hover { background: color-mix(in srgb, var(--c) 19%, var(--surface)); }
  .entry:active { transform: scale(0.97); }
  .entry.exam {
    background: color-mix(in srgb, var(--c) 16%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 38%, transparent);
    font-weight: 600;
  }
  .entry.hw { background: transparent; color: var(--ink-2); }
  .entry.hw:hover { background: var(--surface-2); }
  .entry.lifted { opacity: 0.35; }
  .e-dot { width: 5px; height: 5px; flex: none; border-radius: 50%; background: var(--c); }
  .e-time { flex: none; font-weight: 500; font-size: 0.65rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .e-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .drop-preview {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 100%;
    min-width: 0;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1.5px dashed var(--c, var(--accent));
    background: color-mix(in srgb, var(--c, var(--accent)) 12%, var(--surface));
    color: var(--ink);
    font-size: 0.7rem;
    line-height: 1.35;
    pointer-events: none;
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
  .more:hover { background: var(--surface-2); color: var(--ink); }
</style>
