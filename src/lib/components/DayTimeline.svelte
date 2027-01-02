<script>
  /**
   * Today as one line: lessons, timed exams, planned sessions, busy times from
   * other calendars and the free gaps between them. What is over folds away.
   */
  import { isAppointment, sessionColor, sessionName } from '../data/appointments.js';
  import { openExternalEvent } from '../stores/externalEvent.js';
  import { moduleColors } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayTimeline } from '../data/today.js';
  import { formatMinutes, fromMinutes } from '../data/planning.js';
  import { navigate } from '../router.js';
  import { startFocusOn } from '../services/focusStart.js';
  import Icon from './Icon.svelte';

  /** Open the session dialog: (session | null, startTime). */
  export let onPlan = () => {};
  export let compact = false;
  /** After a session was started; the app opens Focus. */
  export let onStarted = () => navigate('/focus');
  /** Open a lesson, exam or busy block; the app goes to the calendar or the exam. */
  export let onOpenItem = null;

  let showPast = false;

  $: nowDate = new Date($clockNow);
  $: line = todayTimeline($planningState, nowDate);
  // Free gaps that are over say nothing; other past items fold away.
  $: visible = line.items.filter((i) => !(i.kind === 'free' && i.past));
  $: past = visible.filter((i) => i.past);
  $: foldPast = past.length > 2 && !showPast;
  $: shown = foldPast ? visible.filter((i) => !i.past) : visible;
  $: nowIndex = shown.findIndex((i) => !i.past && !i.now && i.start > line.minute);
  $: hasNowItem = shown.some((i) => i.now);

  function accent(item) {
    if (item.kind === 'free') return 'transparent';
    if (item.kind === 'external') return 'var(--ink-3)';
    // Same language as the calendar: exam red, study time accent, lessons in
    // their module colour.
    if (item.kind === 'exam') return 'var(--ev-exam)';
    if (item.kind === 'session') return sessionColor(item.ref);
    return $moduleColors.get(item.moduleId) || 'var(--ink-3)';
  }

  function kindLabel(item) {
    if (item.kind === 'session' && isAppointment(item.ref)) return 'Termin';
    if (item.kind === 'session') return item.done ? 'Lernzeit, erledigt' : 'Lernzeit';
    if (item.kind === 'exam') return 'Prüfung';
    if (item.kind === 'external') return 'Anderer Kalender';
    return '';
  }

  function startSession(item) {
    startFocusOn({ kind: 'session', id: item.id }, { minutes: Math.min(item.end - item.start, 90) });
    onStarted();
  }

  function openItem(item) {
    if (item.kind === 'session') onPlan(item.ref, '');
    else if (item.kind === 'external' && item.ref?.eventId) openExternalEvent(item.ref);
    else if (onOpenItem) onOpenItem(item);
    else if (item.kind === 'exam') navigate(`/exams?id=${item.id}`);
    else navigate(`/calendar?date=${line.key}`);
  }
</script>

<div class="timeline" class:compact>
  {#if line.allDayExams?.length}
    <div class="allday-exams">
      {#each line.allDayExams as ex (ex.id)}
        <button class="allday-exam" type="button" on:click={() => navigate(`/exams?id=${ex.id}`)}>
          <Icon name="exams" size={14} />
          <span class="ae-title">{ex.title}</span>
          <span class="ae-tag">Heute{#if ex.detail} · {ex.detail}{/if}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if foldPast}
    <button class="fold" type="button" on:click={() => (showPast = true)}>
      <Icon name="chevronDown" size={14} /> Früher heute · {past.length}
    </button>
  {/if}
  <ol>
    {#each shown as item, i (item.id)}
      {#if i === nowIndex && !hasNowItem}
        <li class="now-mark" aria-label={`Jetzt, ${fromMinutes(line.minute)}`}><span>{fromMinutes(line.minute)}</span></li>
      {/if}
      <li class="item {item.kind}" class:appointment={isAppointment(item.ref)} class:past={item.past} class:current={item.now} style:--bar={accent(item)}>
        <span class="time">
          <span>{item.from}</span>
          {#if item.kind !== 'free'}<span class="to">{item.to}</span>{/if}
        </span>
        {#if item.kind === 'free'}
          <span class="free-gap">
            <span class="free-rule" aria-hidden="true"></span>
            <span class="free-label">{#if item.now}<span class="live">jetzt</span>{/if}{item.now ? `noch ${item.detail}` : item.detail} frei</span>
            <span class="free-rule" aria-hidden="true"></span>
            {#if !item.past}
              <button class="free-plan" type="button" on:click={() => onPlan(null, fromMinutes(Math.ceil(item.start / 15) * 15))}>
                <Icon name="plus" size={12} stroke={2} /> Lernzeit
              </button>
            {/if}
          </span>
        {:else}
          <div class="block-wrap {item.kind}" class:with-act={item.kind === 'session' && !isAppointment(item.ref) && !item.done && !item.past}>
            <button class="body" type="button" on:click={() => openItem(item)}>
              <span class="title">{item.title}</span>
              <span class="detail">
                {#if item.now}<span class="live">jetzt</span>{/if}
                {[kindLabel(item), item.detail].filter(Boolean).join(' · ')}
              </span>
            </button>
            {#if item.kind === 'session' && !isAppointment(item.ref) && !item.done && !item.past}
              <button class="row-btn start" type="button" on:click={() => startSession(item)} aria-label={`${item.title} starten`}>
                <Icon name="play" size={13} /> Starten
              </button>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
    {#if nowIndex === -1 && !hasNowItem && shown.length}
      <li class="now-mark end" aria-label={`Jetzt, ${fromMinutes(line.minute)}`}><span>{fromMinutes(line.minute)}</span></li>
    {/if}
  </ol>

  {#if line.unplaced.length}
    <p class="unplaced-head">Ohne feste Zeit</p>
    <ul class="unplaced">
      {#each line.unplaced as s (s.id)}
        <li>
          <button class="body" type="button" on:click={() => onPlan(s, '')}>
            <span class="title">{sessionName(s)}</span>
            <span class="detail">{isAppointment(s) ? 'Termin, ganztägig' : formatMinutes(s.minutes)}</span>
          </button>
          {#if !isAppointment(s)}
            <button class="row-btn start" type="button" aria-label={`Fokus starten: ${sessionName(s)}`} on:click={() => startSession({ id: s.id, start: 0, end: Number(s.minutes) || 25 })}>
              <Icon name="play" size={13} /> Starten
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .allday-exams {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }
  .allday-exam {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid color-mix(in srgb, var(--ev-exam) 30%, var(--rule));
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), border-color 140ms var(--ease-out);
  }
  .allday-exam:active {
    transform: scale(0.985);
  }
  .allday-exam :global(svg) {
    color: var(--ev-exam);
    flex: none;
  }
  .ae-title {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ae-tag {
    flex: none;
    font-size: var(--text-xs);
    color: var(--ev-exam);
  }
  .timeline {
    display: flex;
    flex-direction: column;
  }
  ol,
  ul {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .item {
    position: relative;
    display: grid;
    grid-template-columns: 52px minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 4px 0;
  }
  .item.free {
    min-height: 28px;
    padding: 2px 0;
  }
  .block-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    border-radius: var(--radius-medium);
  }
  .block-wrap > .body {
    flex: 1;
    min-width: 0;
  }
  .block-wrap.with-act {
    padding-right: 6px;
  }
  .block-wrap.session {
    background: var(--ev-session-bg);
    box-shadow: var(--glass-highlight);
  }
  .block-wrap.exam {
    background: var(--ev-exam-bg);
    box-shadow: var(--glass-highlight);
  }
  .time {
    display: flex;
    flex-direction: column;
    align-self: center;
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }
  .item.free .time {
    color: var(--ink-3);
  }
  .time .to {
    color: var(--ink-3);
    font-size: 0.6875rem;
  }
  .body {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 8px 12px 8px 16px;
    border: 0;
    border-radius: var(--radius-medium);
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .body:active {
    transform: scale(0.985);
  }
  .body::before {
    content: '';
    position: absolute;
    top: 8px;
    bottom: 8px;
    left: 4px;
    width: 2px;
    border-radius: 2px;
    background: var(--bar);
  }
  .title {
    overflow: hidden;
    font-size: var(--text-base);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detail {
    overflow: hidden;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .live {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-right: 6px;
    color: var(--ok);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .live::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }
  .session .block-wrap .body,
  .exam .block-wrap .body {
    background: transparent;
  }
  .current .block-wrap:not(.session):not(.exam) {
    background: var(--surface-2);
  }
  .past .title,
  .past .time {
    color: var(--ink-3);
  }
  .past .body::before {
    opacity: 0.45;
  }

  /* Free time: quiet 1-line inline gap divider that informs without competing. */
  .free-gap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 0 4px 0 8px;
  }
  .free-rule {
    flex: 1;
    height: 1px;
    background: var(--rule);
  }
  .current .free-rule {
    background: color-mix(in srgb, var(--accent) 35%, var(--rule));
  }
  .free-label {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .current .free-label {
    color: var(--ink-2);
  }
  .free-plan {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 4px;
    min-height: 26px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--radius-small);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out), color 140ms var(--ease-out);
  }
  .free-plan:active {
    transform: scale(0.97);
  }

  .row-btn {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-medium);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 500;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .row-btn:active {
    transform: scale(0.97);
  }
  .now-mark {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 20px;
    color: var(--accent-strong);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .now-mark::before {
    content: '';
    order: 1;
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: 50%;
    background: var(--accent);
  }
  .now-mark::after {
    content: '';
    order: 2;
    flex: 1;
    height: 1px;
    background: color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .now-mark span {
    width: 52px;
  }
  .fold {
    display: inline-flex;
    align-self: flex-start;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    margin-bottom: 2px;
    padding: 0 8px 0 4px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .fold:active {
    transform: scale(0.97);
  }
  .unplaced-head {
    margin: 14px 0 4px 64px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .unplaced li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-left: 64px;
  }
  .unplaced .body {
    flex: 1;
  }
  .unplaced .body::before {
    background: var(--accent);
  }
  .compact .item {
    grid-template-columns: 44px minmax(0, 1fr);
    min-height: 40px;
  }
  .compact .item.free {
    min-height: 24px;
  }
  .compact .title {
    font-size: var(--text-sm);
  }
  .compact .detail {
    font-size: var(--text-xs);
  }
  @media (hover: hover) and (pointer: fine) {
    .allday-exam:hover {
      border-color: var(--ev-exam);
    }
    button.body:hover {
      background: var(--surface-2);
    }
    .session .block-wrap:hover,
    .exam .block-wrap:hover {
      opacity: 0.92;
    }
    .free-plan:hover {
      background: var(--accent-soft);
      color: var(--accent-strong);
    }
    .row-btn:hover {
      border-color: var(--rule-strong);
      background: var(--surface-2);
    }
    .fold:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  :global(:root[data-phone]) .allday-exam {
    min-height: 44px;
    padding: 10px 12px;
    border-radius: var(--radius-control);
  }
  :global(:root[data-phone]) .item {
    grid-template-columns: 44px minmax(0, 1fr);
    gap: 10px;
    min-height: 48px;
    padding: 4px 0;
  }
  :global(:root[data-phone]) .item.free {
    min-height: 30px;
    padding: 2px 0;
  }
  :global(:root[data-phone]) .now-mark {
    gap: 10px;
  }
  :global(:root[data-phone]) .now-mark span {
    width: 44px;
  }
  :global(:root[data-phone]) .body {
    padding: 9px 10px 9px 14px;
    border-radius: var(--radius-control);
  }
  :global(:root[data-phone]) .free-plan {
    min-height: 44px;
    padding: 0 8px;
    color: var(--accent-strong);
  }
  :global(:root[data-phone]) .row-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-chip);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  :global(:root[data-phone]) .fold {
    min-height: 44px;
  }
  :global(:root[data-phone]) .unplaced-head {
    margin-left: 54px;
  }
  :global(:root[data-phone]) .unplaced li {
    padding-left: 54px;
  }
  @media (prefers-reduced-motion: reduce) {
    .allday-exam,
    .body,
    .free-plan,
    .row-btn,
    .fold {
      transition: none;
    }
    .allday-exam:active,
    .body:active,
    .free-plan:active,
    .row-btn:active,
    .fold:active {
      transform: none;
    }
  }
</style>
