<script>
  import { isAppointment, sessionIcon, sessionKind, sessionName } from '../../data/appointments.js';
  import { createEventDispatcher } from 'svelte';
  import Icon from '../Icon.svelte';
  import CalendarSyncChip from '../CalendarSyncChip.svelte';
  import CalendarToggles from '../CalendarToggles.svelte';
  import { formatMonth, formatDate, relativeDayLabel } from '../../data/dates.js';
  import { formatMinutes } from '../../data/planning.js';

  export let view = 'week';
  export let width = 264;
  export let minWidth = 220;
  export let maxWidth = 420;
  export let defaultWidth = 264;

  export let miniYear = 2026;
  export let miniMonth = 0;
  export let miniPrefix = '';
  export let weekdayLabels = [];
  export let miniWeeks = [];
  export let weekDays = [];
  export let sideKey = '';

  export let sideHomework = [];
  export let sideExams = [];
  export let sideSessions = [];
  export let sideLessons = [];
  export let deadlines = [];
  export let todayNow = new Date();
  export let moduleCodeFn = () => '';

  const dispatch = createEventDispatcher();

  // Ephemeral resize width: avoids writing to localStorage on every pointermove.
  let resizing = false;
  let draftWidth = null;
  let startX = 0;
  let startWidth = 0;

  $: displayWidth = draftWidth ?? width;

  function clamp(px) {
    return Math.round(Math.min(maxWidth, Math.max(minWidth, px)));
  }

  function onResizeDown(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    resizing = true;
    startX = event.clientX;
    startWidth = width;
    draftWidth = width;
    const move = (e) => {
      draftWidth = clamp(startWidth + (startX - e.clientX));
    };
    const up = () => {
      const committed = draftWidth;
      resizing = false;
      draftWidth = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (committed != null && committed !== width) dispatch('resize', committed);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function onResizeKey(event) {
    const step = event.shiftKey ? 40 : 16;
    let next = null;
    if (event.key === 'ArrowLeft') next = clamp(width + step);
    else if (event.key === 'ArrowRight') next = clamp(width - step);
    else if (event.key === 'Home') next = minWidth;
    else if (event.key === 'End') next = maxWidth;
    else return;
    event.preventDefault();
    event.stopPropagation();
    dispatch('resize', next);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions -->
<div
  class="side-resize"
  class:active={resizing}
  role="separator"
  aria-orientation="vertical"
  aria-label="Breite der Seitenleiste"
  aria-valuemin={minWidth}
  aria-valuemax={maxWidth}
  aria-valuenow={displayWidth}
  tabindex="0"
  title="Ziehen, um die Breite zu ändern (Doppelklick: Standard)"
  style={`right:${displayWidth - 3}px;`}
  on:pointerdown={onResizeDown}
  on:dblclick={() => dispatch('resize', defaultWidth)}
  on:keydown={onResizeKey}
></div>

<aside
  class="cal-side"
  aria-label="Kalender-Seitenleiste"
  style={`width:${displayWidth}px;`}
>
  {#if view !== 'month'}
    <section class="mini" aria-labelledby="mini-title">
      <div class="mini-head">
        <h2 id="mini-title">{formatMonth(miniYear, miniMonth)}</h2>
        <div class="mini-nav">
          <button
            class="mini-nav-btn"
            type="button"
            aria-label="Vorheriger Monat in der Übersicht"
            on:click={() => dispatch('miniShift', -1)}
          >
            <Icon name="chevronLeft" size={14} />
          </button>
          <button
            class="mini-nav-btn"
            type="button"
            aria-label="Nächster Monat in der Übersicht"
            on:click={() => dispatch('miniShift', 1)}
          >
            <Icon name="chevronRight" size={14} />
          </button>
        </div>
      </div>
      <div class="mini-grid" role="group" aria-label="Datum wählen">
        {#each weekdayLabels as label}
          <span class="mini-wd" aria-hidden="true">{label.slice(0, 2)}</span>
        {/each}
        {#each miniWeeks as wk, wi (wi)}
          {#each wk as day (day.key)}
            <button
              class="mini-day"
              class:out={day.key.slice(0, 7) !== miniPrefix}
              class:today={day.isToday}
              class:focus={day.key === sideKey}
              class:in-range={view === 'week' && weekDays.includes(day.key)}
              type="button"
              aria-label={`${formatDate(day.key, 'long')}${day.isToday ? ', heute' : ''}`}
              aria-current={day.key === sideKey ? 'date' : undefined}
              on:click={() => dispatch('pickDate', day.key)}
            >
              {Number(day.key.slice(8))}
              {#if day.exams.length || day.homework.length || day.sessions.length}
                <i class="mini-dot" class:exam={day.exams.length > 0} aria-hidden="true"></i>
              {/if}
            </button>
          {/each}
        {/each}
      </div>
    </section>
  {/if}

  {#if view !== 'day'}
    <section class="side-sec day-panel" aria-labelledby="day-title">
      <div class="side-head">
        <h2 id="day-title">{formatDate(sideKey, 'long')}</h2>
        {#if relativeDayLabel(sideKey, todayNow)}
          <span class="meta-label">{relativeDayLabel(sideKey, todayNow)}</span>
        {/if}
      </div>
      {#if sideExams.length || sideSessions.length || sideHomework.length}
        <div class="side-list">
          {#each sideExams as exam (exam.id)}
            <a
              class="item"
              href={`#/exams?id=${exam.id}`}
              on:click={(e) => dispatch('peekLink', { event: e, kind: 'exam', id: exam.id })}
            >
              <span class="kind exam" title="Prüfung">
                <Icon name="exams" size={14} /><span class="sr-only">Prüfung:</span>
              </span>
              <span class="item-title">{exam.title}</span>
              <span class="item-meta mono">{exam.time || moduleCodeFn(exam.moduleId)}</span>
            </a>
          {/each}
          {#each sideSessions as se (se.id)}
            <button
              class="item as-btn"
              class:done={se.status !== 'planned'}
              type="button"
              on:click={() => dispatch('openSession', se)}
            >
              <span class="kind session" class:appointment={isAppointment(se)} title={sessionKind(se)}>
                <Icon name={sessionIcon(se)} size={14} /><span class="sr-only">{sessionKind(se)}:</span>
              </span>
              <span class="item-title">{sessionName(se)}</span>
              <span class="item-meta mono">{se.start || (isAppointment(se) ? 'ganztägig' : formatMinutes(se.minutes))}</span>
            </button>
          {/each}
          {#each sideHomework as hw (hw.id)}
            <a
              class="item"
              class:done={hw.done}
              href={`#/homework?id=${hw.id}`}
              on:click={(e) => dispatch('peekLink', { event: e, kind: 'homework', id: hw.id })}
            >
              <span class="kind hw" title="Hausaufgabe">
                <Icon name="homework" size={14} /><span class="sr-only">Hausaufgabe:</span>
              </span>
              <span class="item-title">{hw.title}</span>
              <span class="item-meta">{hw.done ? 'erledigt' : 'fällig'}</span>
            </a>
          {/each}
        </div>
      {:else}
        <p class="side-empty">
          {sideLessons.length
            ? `${sideLessons.length} ${sideLessons.length === 1 ? 'Lektion' : 'Lektionen'}, sonst frei`
            : 'Nichts geplant'}
        </p>
      {/if}
      <div class="side-actions">
        <button class="side-btn" type="button" on:click={() => dispatch('openDay', sideKey)}>
          Tag öffnen
        </button>
        <button
          class="side-btn ghost"
          type="button"
          on:click={() => dispatch('addSession', sideKey)}
        >
          <Icon name="plus" size={13} /> Lernzeit
        </button>
      </div>
    </section>
  {/if}

  {#if view !== 'agenda'}
    <section class="side-sec" aria-labelledby="deadlines-title">
      <div class="side-head">
        <h2 id="deadlines-title">Nächste Fristen</h2>
      </div>
      {#if deadlines.length}
        <div class="side-list">
          {#each deadlines as d (d.kind + d.item.id)}
            <a class="item" href={`#/${d.kind === 'exam' ? 'exams' : 'homework'}?id=${d.item.id}`}>
              <span
                class="kind"
                class:exam={d.kind === 'exam'}
                class:hw={d.kind !== 'exam'}
                title={d.kind === 'exam' ? 'Prüfung' : 'Hausaufgabe'}
              >
                <Icon name={d.kind === 'exam' ? 'exams' : 'homework'} size={14} />
                <span class="sr-only">{d.kind === 'exam' ? 'Prüfung:' : 'Hausaufgabe:'}</span>
              </span>
              <span class="item-title">{d.item.title}</span>
              <span
                class="item-meta"
                class:overdue={d.days < 0}
                title={formatDate(d.date, 'long')}
              >
                {relativeDayLabel(d.date, todayNow) || formatDate(d.date, 'short')}
              </span>
            </a>
          {/each}
        </div>
      {:else}
        <p class="side-empty">Keine offenen Fristen</p>
      {/if}
    </section>
  {/if}

  <section class="side-sec side-cals" aria-label="Kalender ein- und ausblenden">
    <CalendarToggles />
  </section>

  <div class="side-foot">
    <CalendarSyncChip />
    <button
      class="side-btn ghost export-btn"
      type="button"
      on:click={() => dispatch('exportWeek')}
      title="Diese Woche als .ics-Datei für andere Kalender"
    >
      <Icon name="download" size={14} /> Woche exportieren
    </button>
    <a class="side-btn ghost export-btn" href="#/settings/schedule">
      <Icon name="settings" size={14} /> Kalender einstellen
    </a>
  </div>
</aside>

<style>
  .side-resize {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 7px;
    cursor: col-resize;
    touch-action: none;
    z-index: 6;
  }
  .side-resize::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 3px;
    width: 1px;
    background: transparent;
    transition: background-color 140ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .side-resize:hover::after {
      background: var(--accent);
    }
  }
  .side-resize.active::after,
  .side-resize:focus-visible::after {
    width: 2px;
    left: 2px;
    background: var(--accent);
  }
  .side-resize:focus-visible {
    outline: none;
  }

  .cal-side {
    display: flex;
    flex-direction: column;
    gap: 20px;
    flex: none;
    min-height: 0;
    overflow-y: auto;
    padding: 16px;
    border-left: 1px solid var(--rule);
    background: var(--surface-sunken);
  }

  .mini-head,
  .side-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }
  .mini-head {
    align-items: center;
  }
  .mini-head h2,
  .side-head h2 {
    margin: 0;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink);
  }
  .meta-label {
    font-size: 0.7rem;
    color: var(--ink-3);
  }
  .mini-nav {
    display: inline-flex;
    gap: 2px;
  }
  .mini-nav-btn {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
    transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .mini-nav-btn:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .mini-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 1px;
  }
  .mini-wd {
    padding: 2px 0 6px;
    text-align: center;
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--ink-3);
  }
  .mini-day {
    position: relative;
    display: grid;
    place-items: center;
    height: 30px;
    padding: 0 0 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .mini-day:hover {
      background: var(--surface-2);
    }
  }
  .mini-day.out {
    color: var(--ink-3);
  }
  .mini-day.in-range {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    border-radius: 0;
  }
  .mini-day.focus {
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
    border-radius: 6px;
  }
  .mini-day.today {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
    border-radius: 6px;
  }
  .mini-dot {
    position: absolute;
    bottom: 3px;
    left: 50%;
    width: 3px;
    height: 3px;
    margin-left: -1.5px;
    border-radius: 50%;
    background: var(--ev-session);
  }
  .mini-dot.exam {
    background: var(--ev-exam);
  }
  .mini-day.today .mini-dot {
    background: var(--accent-ink);
  }

  .side-sec {
    display: flex;
    flex-direction: column;
    padding-top: 16px;
    border-top: 1px solid var(--rule-soft);
  }
  .side-sec:first-child {
    padding-top: 0;
    border-top: 0;
  }
  .side-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0 -6px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 4px 6px;
    border-radius: 6px;
    color: var(--ink);
    font-size: var(--text-xs);
    text-decoration: none;
    transition: background-color 120ms var(--ease-out);
  }
  .as-btn {
    width: 100%;
    border: 0;
    background: transparent;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) and (pointer: fine) {
    .item:hover {
      background: var(--surface-2);
    }
  }
  .item.done .item-title {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .item-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .kind {
    display: inline-flex;
    flex: none;
    color: var(--ink-3);
  }
  .kind.exam {
    color: var(--ev-exam);
  }
  .kind.session {
    color: var(--ev-session);
  }
  .kind.session.appointment {
    color: var(--ev-event);
  }
  .kind.hw {
    color: var(--ev-homework);
  }
  .item-meta {
    flex: none;
    font-size: 0.6875rem;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .item-meta.overdue {
    color: var(--warn);
    font-weight: 600;
  }
  .side-empty {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .side-actions {
    display: flex;
    gap: 6px;
    margin-top: 10px;
  }
  .side-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 7px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out), border-color 120ms var(--ease-out);
  }
  .side-btn.ghost {
    border-color: transparent;
    background: transparent;
    color: var(--ink-2);
  }
  @media (hover: hover) and (pointer: fine) {
    .side-btn:hover {
      background: var(--surface-2);
      border-color: var(--rule-strong);
    }
    .side-btn.ghost:hover {
      background: var(--surface-2);
      border-color: transparent;
      color: var(--ink);
    }
  }
  .side-foot {
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px solid var(--rule-soft);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .export-btn {
    margin-left: -10px;
  }
  .side-foot :global(.connect) {
    height: 28px;
    min-height: 0;
    margin-left: -10px;
    padding: 0 10px;
    gap: 5px;
    border-radius: 7px;
    font-size: var(--text-xs);
    font-weight: 500;
    color: var(--accent-strong);
  }

  .mini-nav-btn:active,
  .mini-day:active,
  .side-btn:active {
    transform: scale(0.97);
  }
  .mini-nav-btn:focus-visible,
  .mini-day:focus-visible,
  .item:focus-visible,
  .side-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .side-cals:not(:has(*)) {
    display: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .mini-nav-btn,
    .mini-day,
    .item,
    .side-btn {
      transition: none;
    }
  }
</style>
