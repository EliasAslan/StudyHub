<script>
  /**
   * The next seven days for planning: per day what is due and how much time is
   * free, then only what needs a decision — exams without study time, larger
   * homework without a session, sessions that clash, days that are too full.
   */
  import { appState, moduleColors } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { now as clockNow } from '../stores/clock.js';
  import { lookAhead } from '../data/today.js';
  import { formatMinutes } from '../data/planning.js';
  import { parseDateKey } from '../data/dates.js';
  import { navigate } from '../router.js';

  /** Plan a session: ({ homeworkId, examId, date }). */
  export let onPlan = () => {};
  export let limit = 5;
  /** Off where a homework list stands next to it: nothing is listed twice. */
  export let homework = true;
  /** Open a date or a session; the app goes to the calendar. */
  export let onOpen = (path) => navigate(path);

  let showAll = false;
  const dayFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'short', day: 'numeric' });
  const longFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  $: nowDate = new Date($clockNow);
  $: ahead = lookAhead($planningState, nowDate);
  $: attention = homework ? ahead.attention : ahead.attention.filter((row) => row.kind !== 'unplanned');
  $: rows = showAll ? attention : attention.slice(0, limit);

  function shortDay(key) {
    const d = parseDateKey(key);
    return d ? dayFmt.format(d).replace(',', '') : '';
  }

  function moduleOf(id) {
    return id ? ($appState.modules || []).find((m) => m.id === id) : null;
  }

  function dayLabel(day) {
    const parts = [];
    if (day.freeDay) parts.push(day.freeDay.label || 'frei');
    if (day.exams) parts.push(day.exams === 1 ? '1 Prüfung' : `${day.exams} Prüfungen`);
    if (day.due) parts.push(day.due === 1 ? '1 Hausaufgabe fällig' : `${day.due} Hausaufgaben fällig`);
    if (day.plannedMinutes) parts.push(`${formatMinutes(day.plannedMinutes)} geplant`);
    parts.push(`${formatMinutes(day.freeMinutes)} frei`);
    return `${longFmt.format(parseDateKey(day.key))}: ${parts.join(', ')}`;
  }

  function freeText(day) {
    if (day.freeDay && !day.plannedMinutes) return 'frei';
    const h = day.freeMinutes / 60;
    if (h >= 1) return `${Math.round(h * 2) / 2} h`.replace('.', ',');
    return `${day.freeMinutes}′`;
  }

  function act(row) {
    if (row.kind === 'exam') onPlan({ examId: row.id, date: null });
    else if (row.kind === 'unplanned') onPlan({ homeworkId: row.id, date: null });
    else if (row.kind === 'conflict') onOpen(`/calendar?session=${encodeURIComponent(row.id)}`);
    else onOpen(`/calendar?date=${row.date}`);
  }

  function openRow(row) {
    if (row.kind === 'exam') onOpen(`/exams?id=${encodeURIComponent(row.id)}`);
    else if (row.kind === 'unplanned') onOpen(`/homework?id=${encodeURIComponent(row.id)}`);
    else if (row.kind === 'conflict') onOpen(`/calendar?session=${encodeURIComponent(row.id)}`);
    else onOpen(`/calendar?date=${row.date}`);
  }

  function actionLabel(row) {
    if (row.kind === 'conflict') return 'Ansehen';
    if (row.kind === 'tight') return 'Woche';
    return row.needsAction ? 'Planen' : '';
  }
</script>

<div class="ahead">
  <nav class="days" aria-label="Die nächsten sieben Tage">
    {#each ahead.week as day (day.key)}
      {@const tight = day.neededMinutes > day.freeMinutes + day.plannedMinutes && !day.freeDay}
      <a class="day" class:tight class:off={!!day.freeDay} href={'#/calendar?date=' + day.key} title={dayLabel(day)}>
        <span class="wd">{day.weekday}</span>
        <span class="dn">{day.day}</span>
        <span class="sr-only">, {dayLabel(day).split(': ')[1]}</span>
        <span class="marks" aria-hidden="true">
          {#if day.exams}<i class="exam"></i>{/if}
          {#each Array(Math.min(day.due, 3)) as _}<i class="hw"></i>{/each}
        </span>
        <span class="free" aria-hidden="true">{freeText(day)}</span>
      </a>
    {/each}
  </nav>

  {#if rows.length}
    <ul class="attention">
      {#each rows as row (row.key + row.kind)}
        {@const mod = moduleOf(row.moduleId)}
        <li class="row {row.kind}">
          <span class="when">{row.kind === 'tight' ? '' : shortDay(row.date)}</span>
          <button class="main row-open" type="button" on:click={() => openRow(row)}>
            <span class="title">
              {#if mod}
                <i class="dot" style:background={$moduleColors.get(mod.id)} aria-hidden="true"></i>
              {:else if row.kind === 'exam'}
                <i class="dot exam-dot" aria-hidden="true"></i>
              {/if}
              <span class="title-text">{row.kind === 'tight' ? `${row.title} wird knapp` : row.title}</span>
            </span>
            <span class="text" class:warn={row.needsAction}>{row.text}</span>
          </button>
          {#if actionLabel(row)}
            <button class="row-btn" type="button" aria-label={`${actionLabel(row)}: ${row.title}`} on:click={() => act(row)}>{actionLabel(row)}</button>
          {/if}
        </li>
      {/each}
    </ul>
    {#if attention.length > limit}
      <button class="more" type="button" on:click={() => (showAll = !showAll)}>
        {showAll ? 'Weniger zeigen' : `${attention.length - limit} weitere`}
      </button>
    {/if}
  {:else}
    <p class="calm">{homework ? 'Nichts zu entscheiden: Prüfungen haben Lernzeit, grössere Aufgaben sind eingeplant.' : 'Keine Prüfung in den nächsten zwei Wochen und nichts überschneidet sich.'}</p>
  {/if}
</div>

<style>
  .row-open {
    border: 0;
    background: none;
    padding: 0;
    text-align: left;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .ahead {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 4px;
  }
  .day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding: 8px 0;
    border-radius: var(--radius-control);
    color: var(--ink);
    text-decoration: none;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .day:active {
    transform: scale(0.97);
  }
  .wd {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .dn {
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }
  .marks {
    display: flex;
    gap: 3px;
    height: 5px;
  }
  .marks i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }
  .marks .hw {
    background: var(--ev-homework);
  }
  .marks .exam {
    background: var(--ev-exam);
  }
  .free {
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
  }
  .day.tight .free {
    color: var(--warn);
    font-weight: 500;
  }
  .day.off .dn {
    color: var(--ink-3);
  }
  .attention {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: grid;
    grid-template-columns: 52px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    padding: 8px 0;
  }
  .row + .row {
    border-top: 1px solid var(--rule-soft);
  }
  .when {
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: var(--text-sm);
    font-weight: 550;
  }
  .title-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .exam-dot {
    background: var(--ev-exam);
  }
  .text {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .text.warn {
    color: var(--warn);
  }
  .row-btn {
    min-height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-small);
    background: transparent;
    color: var(--accent-strong);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .row-btn:active {
    transform: scale(0.97);
  }
  .more {
    align-self: flex-start;
    min-height: 32px;
    padding: 0 8px;
    margin-left: 56px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .more:active {
    transform: scale(0.97);
  }
  .calm {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  :global(:root[data-phone]) .row-open {
    min-height: 44px;
    justify-content: center;
  }
  :global(:root[data-phone]) .row-btn,
  :global(:root[data-phone]) .more {
    min-height: 44px;
    padding: 0 12px;
  }
  @media (hover: hover) and (pointer: fine) {
    .row-open:hover .title-text {
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .day:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
    .row-btn:hover {
      background: var(--accent-soft);
    }
    .more:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .day,
    .row-btn,
    .more {
      transition: none;
    }
    .day:active,
    .row-btn:active,
    .more:active {
      transform: none;
    }
  }
</style>
