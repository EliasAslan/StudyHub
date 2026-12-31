<script>
  /**
   * Spatial Calendar — Year View (12-month responsive overview).
   * Matte surfaces, restrained activity heat/dots, and spatial click/zoom into
   * any month or day. Exposes `data-month-index` on each month card for
   * cursor-anchored Ctrl+wheel zoom and shared-geometry rect measurement.
   */
  import { createEventDispatcher } from 'svelte';
  import { formatDate } from '../../data/dates.js';
  import { openContextMenu } from '../../stores/contextMenu.js';
  import { hapticTap } from '../../services/vfx.js';

  export let months = [];
  export let selectedDate = '';

  const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const dispatch = createEventDispatcher();

  function openMonth(event, m) {
    hapticTap(6);
    const card = event.currentTarget.closest?.('[data-month-index]');
    dispatch('openMonth', {
      year: m.year,
      monthIndex: m.monthIndex,
      rect: card?.getBoundingClientRect?.() || null,
    });
  }

  function auxMonth(event, m) {
    if (event.button !== 1) return;
    event.preventDefault();
    openMonth(event, m);
  }

  function clickDay(event, m, day) {
    event.stopPropagation();
    hapticTap(4);
    const card = event.currentTarget.closest?.('[data-month-index]');
    dispatch('selectDay', {
      key: day.key,
      monthIndex: m.monthIndex,
      rect: card?.getBoundingClientRect?.() || null,
    });
  }

  function dblClickDay(event, m, day) {
    event.stopPropagation();
    hapticTap(7);
    const card = event.currentTarget.closest?.('[data-month-index]');
    dispatch('openDay', {
      key: day.key,
      monthIndex: m.monthIndex,
      rect: card?.getBoundingClientRect?.() || null,
    });
  }

  function auxDay(event, m, day) {
    if (event.button !== 1 || !day.inMonth) return;
    event.preventDefault();
    dblClickDay(event, m, day);
  }

  function dayContextMenu(event, m, day) {
    if (!day.inMonth) return;
    event.preventDefault();
    event.stopPropagation();
    const card = event.currentTarget.closest?.('[data-month-index]');
    const rect = card?.getBoundingClientRect?.() || null;
    openContextMenu(
      event,
      [
        { label: 'Tag öffnen', icon: 'calendar', run: () => dispatch('openDay', { key: day.key, monthIndex: m.monthIndex, rect }) },
        { label: `${m.label} öffnen`, icon: 'calendar', run: () => dispatch('openMonth', { year: m.year, monthIndex: m.monthIndex, rect }) },
      ],
      { label: formatDate(day.key, 'long') },
    );
  }
</script>

<div class="year-scroll">
  <div class="year-legend" aria-hidden="true">
    <span><i class="lg-dot exam"></i>Prüfung</span>
    <span><strong class="lg-pill">P</strong>Anzahl Prüfungen</span>
    <span><i class="lg-heat"></i>Aufgaben & Lernzeiten</span>
  </div>
  <div class="year-grid" role="grid" aria-label="Jahresübersicht">
    {#each months as m (m.monthIndex)}
      <section
        class="month-card"
        class:current={m.isCurrentMonth}
        data-month-index={m.monthIndex}
        aria-label={m.label}
      >
        <button
          class="month-head"
          type="button"
          on:click={(e) => openMonth(e, m)}
          on:auxclick={(e) => auxMonth(e, m)}
          title={`${m.label} öffnen`}
        >
          <span class="month-name">{m.label}</span>
          {#if m.totalCount > 0}
            <span class="month-meta">
              {#if m.examCount > 0}
                <span class="meta-pill exam">{m.examCount} P</span>
              {/if}
              {#if m.homeworkCount + m.sessionCount > 0}
                <span class="meta-count">{m.homeworkCount + m.sessionCount}</span>
              {/if}
            </span>
          {/if}
        </button>

        <div class="wd-row" aria-hidden="true">
          {#each WEEKDAYS_SHORT as wd, i}
            <span class:weekend={i >= 5}>{wd}</span>
          {/each}
        </div>

        <div class="days-matrix">
          {#each m.weeks as wk, wi (wi)}
            {#each wk as day, di (day.key)}
              <button
                class="y-day"
                class:out={!day.inMonth}
                class:weekend={di >= 5}
                class:today={day.isToday}
                class:selected={day.inMonth && day.key === selectedDate}
                class:heat-1={day.inMonth && day.intensity === 1}
                class:heat-2={day.inMonth && day.intensity === 2}
                class:heat-3={day.inMonth && day.intensity === 3}
                class:has-exam={day.inMonth && day.hasExam}
                type="button"
                tabindex={day.inMonth ? 0 : -1}
                aria-label={`${formatDate(day.key, 'long')}${day.total ? `, ${day.total} Einträge` : ''}`}
                on:click={(e) => clickDay(e, m, day)}
                on:dblclick={(e) => dblClickDay(e, m, day)}
                on:auxclick={(e) => auxDay(e, m, day)}
                on:contextmenu={(e) => dayContextMenu(e, m, day)}
              >
                <span class="y-num">{day.inMonth ? day.dayNum : ''}</span>
                {#if day.inMonth && day.hasExam}
                  <i class="exam-dot" aria-hidden="true"></i>
                {/if}
              </button>
            {/each}
          {/each}
        </div>
      </section>
    {/each}
  </div>
</div>

<style>
  .year-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 24px 32px;
    background: var(--frame);
  }
  .year-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    max-width: 1280px;
    margin: 0 auto 14px;
    color: var(--ink-3);
    font-size: 0.75rem;
  }
  .year-legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .lg-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ev-exam);
  }
  .lg-pill {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--ev-exam-bg);
    color: var(--ev-exam);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 600;
  }
  .lg-heat {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--accent) 20%, transparent);
  }
  .year-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 18px 20px;
    max-width: 1280px;
    margin: 0 auto;
  }
  @media (max-width: 1240px) {
    .year-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  @media (max-width: 900px) {
    .year-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .month-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 12px 10px;
    border: 1px solid var(--rule-soft);
    border-radius: 10px;
    background: var(--frame);
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  @media (hover: hover) and (pointer: fine) {
    .month-card:hover {
      border-color: var(--rule-strong);
      background: var(--surface-soft);
      transform: translateY(-1px);
    }
  }
  .month-card:active {
    transform: scale(0.97);
  }
  .month-card.current {
    border-color: color-mix(in srgb, var(--accent) 34%, var(--rule));
  }

  .month-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 2px 4px 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: color var(--motion-quick);
  }
  @media (hover: hover) and (pointer: fine) {
    .month-head:hover .month-name {
      color: var(--accent-strong);
    }
  }
  .month-name {
    font-size: 0.875rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .month-card.current .month-name {
    color: var(--accent-strong);
  }
  .month-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .meta-pill.exam {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--ev-exam-bg);
    color: var(--ev-exam);
    font-weight: 600;
  }

  .wd-row {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }
  .wd-row span {
    text-align: center;
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--ink-3);
    padding-bottom: 2px;
  }
  .wd-row span.weekend {
    opacity: 0.72;
  }

  .days-matrix {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }
  .y-day {
    position: relative;
    display: grid;
    place-items: center;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 100ms var(--ease-out);
  }
  .y-day.out {
    pointer-events: none;
    visibility: hidden;
  }
  .y-day.weekend {
    color: var(--ink-2);
  }
  .y-day.heat-1 {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .y-day.heat-2 {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    font-weight: 500;
  }
  .y-day.heat-3 {
    background: color-mix(in srgb, var(--accent) 24%, transparent);
    font-weight: 600;
  }
  @media (hover: hover) and (pointer: fine) {
    .y-day:hover {
      background: var(--surface-2);
    }
  }
  .y-day:active {
    transform: scale(0.97);
  }
  .y-day.selected {
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 600;
  }
  .y-day.today {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }
  .exam-dot {
    position: absolute;
    bottom: 2px;
    left: 50%;
    width: 3px;
    height: 3px;
    margin-left: -1.5px;
    border-radius: 50%;
    background: var(--ev-exam);
  }
  .y-day.today .exam-dot {
    background: var(--accent-ink);
  }

  .month-head:focus-visible,
  .y-day:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  @media (prefers-reduced-motion: reduce) {
    .month-card,
    .y-day {
      transition: none;
    }
  }
</style>
