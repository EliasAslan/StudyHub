<script>
  /**
   * Open homework that is overdue or due within `days`, ticked off in place.
   *
   * Mouse: hovering a row shows quick buttons (move to tomorrow, important,
   * more); a right-click or the "…" button opens every action; a double click
   * opens the task on the website. Keyboard: the "…" button, or Shift+F10 /
   * the menu key on a row.
   */
  import { appState, toggleHomework, updateHomework, deleteHomework, restoreEntity } from '../../../../src/lib/stores/app.js';
  import { now as clockNow } from '../../../../src/lib/stores/clock.js';
  import { todayKey, addDays, daysBetween, formatDate } from '../../../../src/lib/data/dates.js';
  import { formatMinutes } from '../../../../src/lib/data/planning.js';
  import { toast } from '../../../../src/lib/stores/toast.js';
  import { openWeb } from '../native.js';
  import Icon from '../../../../src/lib/components/Icon.svelte';
  import ContextMenu from '../../../../src/lib/components/ContextMenu.svelte';

  export let days = 7;
  export let limit = 8;
  /** Plan a study block for a task; the menu item shows only when set. */
  export let onPlan = null;

  let menu = null;
  /** A press on the open menu's own ⋯ button closes it; the click after must not reopen it. */
  let lastClosed = { from: null, at: 0 };

  function closeMenu({ byTrigger = false } = {}) {
    lastClosed = byTrigger ? { from: menu?.from || null, at: Date.now() } : { from: null, at: 0 };
    menu = null;
  }

  $: today = todayKey(new Date($clockNow));
  $: until = addDays(today, days);
  $: open = ($appState.homework || [])
    .filter((h) => !h.done && (!h.dueDate || h.dueDate <= until))
    .sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : (b.important ? 1 : 0) - (a.important ? 1 : 0));
  $: shown = open.slice(0, limit);

  function when(h) {
    if (!h.dueDate) return 'ohne Datum';
    const d = daysBetween(today, h.dueDate);
    if (d < 0) return d === -1 ? 'seit gestern' : `seit ${-d} Tagen`;
    if (d === 0) return 'heute';
    if (d === 1) return 'morgen';
    return formatDate(h.dueDate, 'short');
  }

  function moduleOf(id) {
    return ($appState.modules || []).find((x) => x.id === id) || null;
  }

  function code(id) {
    const m = moduleOf(id);
    return m ? m.code || m.title : '';
  }

  function tooltip(h) {
    const m = moduleOf(h.moduleId);
    const lines = [h.title, [m?.title, h.dueDate ? `fällig ${when(h)}` : 'ohne Datum', h.estimateMinutes ? formatMinutes(h.estimateMinutes) : ''].filter(Boolean).join(' · ')];
    if (h.notes) lines.push(String(h.notes).slice(0, 160));
    lines.push('Doppelklick: in Study Hub öffnen · Rechtsklick: mehr');
    return lines.join('\n');
  }

  /** The coming Monday (a week ahead when today is Monday). */
  function nextMonday() {
    const d = new Date(`${today}T12:00:00`);
    const ahead = ((8 - d.getDay()) % 7) || 7;
    return addDays(today, ahead);
  }

  function tick(h) {
    toggleHomework(h.id);
    toast('Erledigt', { action: { label: 'Rückgängig', fn: () => toggleHomework(h.id) } });
  }

  function moveTo(h, dueDate, label) {
    if (h.dueDate === dueDate) return;
    const before = h.dueDate || '';
    updateHomework(h.id, { dueDate });
    toast(`Verschoben auf ${label}`, { action: { label: 'Rückgängig', fn: () => updateHomework(h.id, { dueDate: before }) } });
  }

  function toggleImportant(h) {
    updateHomework(h.id, { important: !h.important });
  }

  function remove(h) {
    const copy = JSON.parse(JSON.stringify(h));
    deleteHomework(h.id);
    toast('Aufgabe gelöscht', { action: { label: 'Rückgängig', fn: () => restoreEntity('homework', copy) } });
  }

  function openTask(h) {
    openWeb(`#/homework?id=${encodeURIComponent(h.id)}`);
  }

  function itemsFor(h) {
    const tomorrow = addDays(today, 1);
    const monday = nextMonday();
    return [
      { label: 'Erledigt', icon: 'check', run: () => tick(h) },
      { label: h.important ? 'Nicht mehr wichtig' : 'Als wichtig markieren', icon: 'star', run: () => toggleImportant(h) },
      { separator: true },
      { label: 'Auf heute', icon: 'today', disabled: h.dueDate === today, run: () => moveTo(h, today, 'heute') },
      { label: 'Auf morgen', icon: 'clock', disabled: h.dueDate === tomorrow, run: () => moveTo(h, tomorrow, 'morgen') },
      { label: 'Auf nächsten Montag', icon: 'week', hint: formatDate(monday, 'short'), disabled: h.dueDate === monday, run: () => moveTo(h, monday, formatDate(monday, 'short')) },
      ...(h.dueDate ? [{ label: 'Eine Woche später', icon: 'calendar', hint: formatDate(addDays(h.dueDate, 7), 'short'), run: () => moveTo(h, addDays(h.dueDate, 7), formatDate(addDays(h.dueDate, 7), 'short')) }] : []),
      { separator: true },
      ...(onPlan ? [{ label: 'Lernblock planen', icon: 'plan', run: () => onPlan({ homeworkId: h.id }) }] : []),
      { label: 'In Study Hub öffnen', icon: 'website', run: () => openTask(h) },
      { separator: true },
      { label: 'Löschen', icon: 'trash', danger: true, run: () => remove(h) },
    ];
  }

  function openMenu(h, x, y, from) {
    menu = { h, x, y, from };
  }

  function contextMenu(event, h) {
    event.preventDefault();
    openMenu(h, event.clientX, event.clientY, event.currentTarget.querySelector('.more') || event.currentTarget);
  }

  function moreButton(event, h) {
    if (lastClosed.from === event.currentTarget && Date.now() - lastClosed.at < 400) return;
    const r = event.currentTarget.getBoundingClientRect();
    openMenu(h, r.left, r.bottom + 2, event.currentTarget);
  }

  function rowKey(event, h) {
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      const r = event.currentTarget.getBoundingClientRect();
      openMenu(h, r.left + 36, r.top + r.height / 2, event.currentTarget.querySelector('.more'));
    }
  }
</script>

{#if shown.length}
  <ul class="tasks">
    {#each shown as h (h.id)}
      {@const late = h.dueDate && h.dueDate < today}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions (the same actions are on the buttons inside) -->
      <li class:menu-open={menu?.h.id === h.id} on:contextmenu={(e) => contextMenu(e, h)} on:keydown={(e) => rowKey(e, h)}>
        <button class="check" type="button" on:click={() => tick(h)} aria-label={`${h.title} erledigt`} title="Erledigt">
          <span class="box"><Icon name="check" size={12} stroke={2.4} /></span>
        </button>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span class="body" title={tooltip(h)} on:dblclick={() => openTask(h)}>
          <span class="title">{#if h.important}<span class="imp" aria-label="Wichtig">★</span>{/if}{h.title}</span>
          <span class="meta">
            {#if code(h.moduleId)}<span>{code(h.moduleId)}</span>{/if}
            <span class:late>{when(h)}</span>
            {#if h.estimateMinutes}<span>{formatMinutes(h.estimateMinutes)}</span>{/if}
          </span>
        </span>
        <span class="quick">
          {#if h.dueDate !== addDays(today, 1)}
            <button class="qa hover-only" type="button" on:click={() => moveTo(h, addDays(today, 1), 'morgen')} aria-label={`${h.title} auf morgen verschieben`} title="Auf morgen verschieben">
              <Icon name="clock" size={14} />
            </button>
          {/if}
          <button class="qa hover-only" class:on={h.important} type="button" on:click={() => toggleImportant(h)} aria-label={h.important ? `${h.title} nicht mehr wichtig` : `${h.title} als wichtig markieren`} aria-pressed={!!h.important} title={h.important ? 'Nicht mehr wichtig' : 'Als wichtig markieren'}>
            <Icon name="star" size={14} />
          </button>
          <button class="qa more" type="button" on:click={(e) => moreButton(e, h)} aria-label={`Aktionen für ${h.title}`} aria-haspopup="menu" aria-expanded={menu?.h.id === h.id} title="Mehr (Rechtsklick)">
            <Icon name="more" size={14} />
          </button>
        </span>
      </li>
    {/each}
  </ul>
  {#if open.length > shown.length}<p class="more-count">+ {open.length - shown.length} weitere in <button class="link" type="button" on:click={() => openWeb('#/homework')}>Study Hub</button></p>{/if}
{:else}
  <p class="empty">Nichts fällig in den nächsten {days} Tagen.</p>
{/if}

{#if menu}
  {#key menu}
    <ContextMenu x={menu.x} y={menu.y} items={itemsFor(menu.h)} label={`Aktionen für ${menu.h.title}`} returnFocus={menu.from} onClose={closeMenu} />
  {/key}
{/if}

<style>
  .tasks {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 4px 4px 4px 0;
    border-radius: 8px;
    transition: background-color var(--motion-quick);
  }
  li + li {
    box-shadow: 0 -1px 0 var(--rule);
  }
  li:hover,
  li.menu-open {
    background: var(--c-fill);
    box-shadow: none;
  }
  li:hover + li,
  li.menu-open + li {
    box-shadow: none;
  }
  .check {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 32px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  .box {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 6px;
    color: transparent;
    transition: border-color var(--motion-quick), color var(--motion-quick), background var(--motion-quick);
  }
  .check:hover .box {
    border-color: var(--accent);
    color: var(--accent);
  }
  .check:active .box {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    padding-top: 6px;
    cursor: default;
    user-select: none;
  }
  .title {
    overflow: hidden;
    font-size: var(--text-sm);
    font-weight: 550;
    line-height: 1.3;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .imp {
    margin-right: 4px;
    color: var(--warn);
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .late {
    color: var(--warn);
    font-weight: 600;
  }
  /* Quick buttons: only "…" takes room at rest; the others appear on hover or focus. */
  .quick {
    display: flex;
    flex: none;
    align-items: center;
    gap: 1px;
    align-self: center;
  }
  .qa {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ink-3);
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick), opacity var(--motion-quick);
  }
  .qa:hover {
    background: var(--c-fill-hover, var(--chrome-hover));
    color: var(--ink);
  }
  .qa.on {
    color: var(--warn);
  }
  .hover-only {
    display: none;
  }
  li:hover .hover-only,
  li:focus-within .hover-only,
  li.menu-open .hover-only {
    display: grid;
  }
  .more {
    opacity: 0;
  }
  li:hover .more,
  li:focus-within .more,
  li.menu-open .more,
  .more:focus-visible {
    opacity: 1;
  }
  .more-count,
  .empty {
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .more-count {
    padding: 6px 0 0 36px;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
  @media (hover: none) {
    .more {
      opacity: 1;
    }
  }
</style>
