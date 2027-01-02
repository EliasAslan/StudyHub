<script>
  /**
   * The whole week on a phone: one narrow column per day, blocks in subject
   * colours. Tap an entry for its details, a day for the day view, an empty
   * hour for a new entry. Two fingers change the height of the hours.
   */
  import { createEventDispatcher, onMount } from 'svelte';
  import { appState, moduleColors } from '../../stores/app.js';
  import { planningState } from '../../stores/planning.js';
  import { calendarPrefs } from '../../stores/viewPrefs.js';
  import { now as clockNow } from '../../stores/clock.js';
  import { openExternalEvent } from '../../stores/externalEvent.js';
  import { formatDate, parseDateKey, todayKey, weekdayShort } from '../../data/dates.js';
  import { fromMinutes } from '../../data/planning.js';
  import { dayBlocks, dayModel } from '../../data/dayBlocks.js';
  import { sessionColor } from '../../data/appointments.js';
  import { scrollParent, touchDraw } from '../../actions/touchDraw.js';
  import TouchSlot from './TouchSlot.svelte';

  /** Date keys of the columns. */
  export let days = [];
  /** An entry being written (from the quick add), shown in its place. */
  export let draft = null;

  const dispatch = createEventDispatcher();
  const MIN = 34;
  const MAX = 110;
  const DEFAULT = 50;

  let bodyEl;
  let slot = null; // {key, start, end}: the time marked for a new entry

  $: today = todayKey(new Date($clockNow));
  $: nowMin = new Date($clockNow).getHours() * 60 + new Date($clockNow).getMinutes();
  $: codes = new Map(($appState.modules || []).map((m) => [m.id, m.code || '']));
  $: columns = days.map((key) => {
    const day = dayModel(key, $planningState);
    return { ...day, blocks: dayBlocks(day, $planningState) };
  });
  $: range = hourRange(columns, days, today, nowMin);
  $: hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);

  let live = 0; // while two fingers move
  $: hourPx = live || Math.max(MIN, Math.min(MAX, Number($calendarPrefs.phoneHour) || DEFAULT));
  $: px = hourPx / 60;
  $: height = (range.end - range.start) * px;
  $: ghost = draft && days.includes(draft.date) && draft.start ? { key: draft.date, start: toMin(draft.start), end: Math.min(24 * 60, toMin(draft.start) + (draft.minutes || 60)) } : slot;
  $: firstDay = days[0];
  $: if (firstDay) slot = null;

  function toMin(text) {
    const [h, m] = String(text).split(':').map(Number);
    return h * 60 + (m || 0);
  }

  /** Whole hours around everything in the week, at least 8 to 17. */
  function hourRange(cols, keys, todayStr, minute) {
    let from = 8 * 60;
    let to = 17 * 60;
    for (const c of cols) {
      for (const b of c.blocks) {
        from = Math.min(from, b.start);
        to = Math.max(to, b.end);
      }
    }
    if (keys.includes(todayStr) && minute > 6 * 60) {
      from = Math.min(from, minute);
      to = Math.max(to, minute);
    }
    return { start: Math.max(0, Math.floor(from / 60) * 60), end: Math.min(24 * 60, Math.ceil(to / 60 + 0.01) * 60) };
  }

  function colorFor(b) {
    if (b.kind === 'external') return b.item.color || 'var(--ink-3)';
    if (b.kind === 'exam') return 'var(--ev-exam)';
    if (b.kind === 'session') return sessionColor(b.item);
    return $moduleColors.get(b.item.moduleId) || 'var(--ink-3)';
  }
  function styleFor(b) {
    const w = 100 / b.lanes;
    return `top:${(b.start - range.start) * px}px;height:${Math.max(18, (b.end - b.start) * px - 2)}px;left:${b.lane * w}%;width:calc(${w}% - 1px);--c:${colorFor(b)}`;
  }
  /** Columns are narrow: lessons show the short code of the subject. */
  function textFor(b) {
    return (b.kind === 'lesson' && codes.get(b.item.moduleId)) || b.title;
  }
  const KIND = { lesson: 'Lektion', exam: 'Prüfung', external: 'Termin', session: '' };
  function labelFor(b) {
    return [KIND[b.kind], b.title, `${fromMinutes(b.start)} bis ${fromMinutes(Math.min(b.end, 1439))}`, b.kind === 'lesson' ? b.sub : ''].filter(Boolean).join(', ');
  }
  function dayLabel(c) {
    const extra = [];
    if (c.exams.length) extra.push(c.exams.length === 1 ? '1 Prüfung' : `${c.exams.length} Prüfungen`);
    if (c.due.length) extra.push(c.due.length === 1 ? '1 Hausaufgabe fällig' : `${c.due.length} Hausaufgaben fällig`);
    return [formatDate(c.key, 'long'), c.key === today ? 'heute' : '', ...extra].filter(Boolean).join(', ');
  }

  function openBlock(event, b, key) {
    slot = null;
    const at = { x: event.clientX, y: event.clientY };
    if (b.kind === 'lesson') dispatch('lesson', { lesson: b.item, date: key, ...at });
    else if (b.kind === 'session') dispatch('session', { session: b.item, ...at });
    else if (b.kind === 'exam') dispatch('peek', { kind: 'exam', id: b.rawId, ...at });
    else openExternalEvent(b.item);
  }

  // A tap marks an hour, dragging it sets the length; a tap on it opens the
  // form. Holding an empty place draws at once (actions/touchDraw.js). A stray
  // touch while scrolling never opens a form.
  function minuteAt(el, y) {
    return range.start + (y - el.getBoundingClientRect().top) / px;
  }
  function placeAt(target) {
    const el = target.closest('.col');
    // Lessons are the background; on an own entry holding does nothing.
    if (!el || target.closest('.block:not(.lesson)')) return null;
    return { key: el.dataset.key, el };
  }
  function tapColumn(event, key) {
    const start = Math.max(range.start, Math.min(range.end - 30, Math.floor(minuteAt(event.currentTarget, event.clientY) / 30) * 30));
    slot = { key, start, end: Math.min(range.end, start + 60) };
  }
  function openForm(s, at) {
    dispatch('new', { date: s.key, start: fromMinutes(s.start), minutes: s.end - s.start, ...at });
    slot = null;
  }
  function create(event) {
    if (slot) openForm(slot, { x: event.clientX, y: event.clientY });
  }

  // Two fingers: the time between them stays where it is.
  onMount(() => {
    let pinch = null;
    const distance = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const middle = (t) => (t[0].clientY + t[1].clientY) / 2;
    const start = (e) => {
      if (e.touches.length !== 2) return;
      const box = bodyEl.getBoundingClientRect();
      pinch = { from: Math.max(20, distance(e.touches)), px: hourPx, hour: (middle(e.touches) - box.top) / hourPx, scroller: scrollParent(bodyEl) };
      slot = null;
    };
    const move = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      live = Math.max(MIN, Math.min(MAX, (pinch.px * distance(e.touches)) / pinch.from));
      const { hour, scroller: el } = pinch;
      const want = middle(e.touches);
      requestAnimationFrame(() => {
        if (bodyEl) el.scrollTop += bodyEl.getBoundingClientRect().top + hour * hourPx - want;
      });
    };
    const end = () => {
      if (!pinch) return;
      pinch = null;
      if (live) calendarPrefs.update((prefs) => ({ ...prefs, phoneHour: Math.round(live) }));
      live = 0;
    };
    bodyEl.addEventListener('touchstart', start, { passive: true });
    bodyEl.addEventListener('touchmove', move, { passive: false });
    bodyEl.addEventListener('touchend', end);
    bodyEl.addEventListener('touchcancel', end);
    return () => {
      bodyEl?.removeEventListener('touchstart', start);
      bodyEl?.removeEventListener('touchmove', move);
      bodyEl?.removeEventListener('touchend', end);
      bodyEl?.removeEventListener('touchcancel', end);
    };
  });
</script>

<div class="week" style:--cols={days.length}>
  <div class="heads">
    <span></span>
    {#each columns as c (c.key)}
      <button class="head" class:today={c.key === today} class:past={c.key < today} type="button" aria-label={dayLabel(c)} on:click={() => dispatch('day', c.key)}>
        <span class="wd">{weekdayShort(parseDateKey(c.key))}</span>
        <span class="num">{Number(c.key.slice(8))}</span>
        <span class="marks">
          {#if c.exams.length}<b class="exam">{c.exams.length}</b>{/if}
          {#if c.due.length}<b class="due">{c.due.length}</b>{/if}
        </span>
      </button>
    {/each}
  </div>

  <div class="body" bind:this={bodyEl} use:touchDraw={{ place: placeAt, minuteAt, range, slot, change: (next) => (slot = next), done: openForm }} style:height={`${height}px`}>
    <div class="gutter" aria-hidden="true">
      {#each hours as h (h)}<span style:top={`${(h - range.start) * px}px`}>{h === range.start ? '' : h / 60}</span>{/each}
    </div>
    {#each columns as c (c.key)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="col" data-key={c.key} class:today={c.key === today} class:free={c.freeDay} style:--hour={`${hourPx}px`} on:click|self={(e) => tapColumn(e, c.key)}>
        {#each c.blocks as b (b.id)}
          <button class="block {b.kind}" class:done={b.item.status === 'done'} class:past={c.key < today || (c.key === today && b.end <= nowMin)} type="button" style={styleFor(b)} aria-label={labelFor(b)} on:click={(e) => openBlock(e, b, c.key)}>
            <span class:wrap={(b.end - b.start) * px > 44}>{textFor(b)}</span>
            {#if b.kind === 'lesson' && b.item.room && (b.end - b.start) * px > 40}<small>{b.item.room}</small>{/if}
          </button>
        {/each}
        {#if c.key === today && nowMin >= range.start && nowMin <= range.end}
          <i class="now" style:top={`${(nowMin - range.start) * px}px`} aria-hidden="true"></i>
        {/if}
        {#if ghost && ghost.key === c.key}
          <TouchSlot day={c.key} start={ghost.start} end={ghost.end} top={(ghost.start - range.start) * px} height={Math.max(30, (ghost.end - ghost.start) * px - 2)} on:click={create} />
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .heads,
  .body {
    display: grid;
    grid-template-columns: 26px repeat(var(--cols), minmax(0, 1fr));
  }
  .heads {
    padding: 4px 4px 0 0;
    border-bottom: 1px solid var(--rule);
  }
  .head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    min-width: 0;
    min-height: 54px;
    padding: 3px 0;
    border: 0;
    border-radius: var(--radius-chip);
    background: none;
    color: var(--ink);
    font: inherit;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .head:active {
    background: var(--surface-2);
    transform: scale(0.97);
  }
  .wd {
    color: var(--ink-2);
    font-size: 0.7rem;
  }
  .num {
    display: grid;
    place-items: center;
    min-width: 28px;
    height: 28px;
    border-radius: 14px;
    font-size: 0.95rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .head.past .num {
    color: var(--ink-2);
  }
  .head.today .num {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .marks {
    display: flex;
    gap: 2px;
    min-height: 15px;
  }
  .marks b {
    min-width: 16px;
    padding: 0 3px;
    border-radius: 5px;
    font-size: 0.6875rem;
    line-height: 16px;
    text-align: center;
  }
  .marks .exam {
    background: var(--danger-soft);
    color: var(--danger);
  }
  .marks .due {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .body {
    position: relative;
    margin-bottom: 12px;
    padding-right: 4px;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .gutter {
    position: relative;
  }
  .gutter span {
    position: absolute;
    right: 5px;
    color: var(--ink-3);
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
    transform: translateY(-50%);
  }
  .col {
    position: relative;
    height: 100%;
    border-left: 1px solid var(--rule-soft);
    background-image: linear-gradient(to bottom, var(--rule-soft) 1px, transparent 1px);
    background-size: 100% var(--hour);
    -webkit-tap-highlight-color: transparent;
  }
  .col.today {
    background-color: color-mix(in srgb, var(--accent) 5%, transparent);
  }
  .col.free {
    background-color: var(--surface-2);
  }
  .block {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin: 1px 0 0 1px;
    padding: 3px 3px 2px;
    border: 0;
    border-radius: var(--radius-inner);
    background: color-mix(in srgb, var(--c) 20%, var(--surface));
    color: var(--ink);
    font: inherit;
    text-align: left;
    overflow: hidden;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out);
  }
  /* Lessons are the quiet base of the week, own entries stand out with an edge. */
  .block:not(.lesson) {
    z-index: 2;
    border: 1px solid var(--c);
    background: color-mix(in srgb, var(--c) 14%, var(--surface));
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--surface);
  }
  .block span {
    max-width: 100%;
    overflow: hidden;
    font-size: 0.6875rem;
    font-weight: 600;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .block span.wrap {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow-wrap: anywhere;
    hyphens: auto;
    white-space: normal;
  }
  .block small {
    max-width: 100%;
    overflow: hidden;
    color: var(--ink-2);
    font-size: 0.6875rem;
    white-space: nowrap;
  }
  .block.past {
    background: color-mix(in srgb, var(--c) 9%, var(--surface));
    color: var(--ink-2);
  }
  .block.done span {
    text-decoration: line-through;
  }
  .now {
    position: absolute;
    right: 0;
    left: 0;
    z-index: 3;
    height: 2px;
    background: var(--accent);
    pointer-events: none;
  }
  .now::before {
    content: '';
    position: absolute;
    top: -3px;
    left: -3px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }
  .block:active {
    transform: scale(0.97);
  }
  .head:focus-visible,
  .block:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  @media (prefers-reduced-motion: reduce) {
    .head,
    .block {
      transition: none;
    }
    .head:active,
    .block:active {
      transform: none;
    }
  }
</style>
