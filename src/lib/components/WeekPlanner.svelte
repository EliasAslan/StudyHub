<script>
  /**
   * Week or day planner: the timetable as background, exams and sessions as
   * blocks, due homework on top of each day. Sessions move by drag (15-minute
   * snap) or with Alt+arrow keys; a click opens them. Narrow screens get the
   * week as a list; the day view works at every width.
   *
   * Every kind has one look (tokens --ev-* in app.css): lessons flat with
   * their module colour, exams red, homework amber, study time raised in
   * the accent colour.
   */
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { appState, updateSession, deleteSession, restoreEntity } from '../stores/app.js';
  import { lessonLabel as lessonLabelFor } from '../data/schedule.js';
  import { weekModel, toMinutes, fromMinutes, formatMinutes, sessionConflicts, conflictText, busyBlocks } from '../data/planning.js';
  import { formatDate, weekdayShort, parseDateKey, addDays } from '../data/dates.js';
  import { now as clockNow } from '../stores/clock.js';
  import { calendarPrefs } from '../stores/viewPrefs.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { moduleColorMap, moduleColor as colorOf } from '../data/moduleColors.js';
  import { planningState } from '../stores/planning.js';
  import { openExternalEvent } from '../stores/externalEvent.js';
  import { moveToDate } from '../services/calendarMoves.js';

  export let anchor;
  /** 'week' or 'day' (only the anchor day, full width). */
  export let mode = 'week';
  /** Fill the parent's height: the grid scales to fit and scrolls inside. */
  export let fill = false;
  /** A placeholder block while the quick add is open: {date, start, minutes}. */
  export let ghost = null;
  /**
   * In the calendar: homework and tests open a quick view ("peek" event)
   * instead of their page, and can be dragged onto another day.
   */
  export let peekable = false;

  const dispatch = createEventDispatcher();
  /*
   * Pixels per minute. The week fits the window: on a 768 px laptop the whole
   * school day shows without scrolling (down to 0.62), on tall screens it
   * gets more room (up to 1). The day view keeps its roomy 0.9.
   */
  let viewportHeight = typeof window === 'undefined' ? 900 : window.innerHeight;
  let bodyHeight = 0;
  $: zoom = fill && [1, 1.25, 1.5, 2, 3].includes(Number($calendarPrefs.zoom)) ? Number($calendarPrefs.zoom) : 1;
  $: PX =
    fill && bodyHeight > 0
      ? Math.min(1.6, Math.max(0.55, (bodyHeight - PAD * 2) / Math.max(240, baseRange.end - baseRange.start))) * zoom
      : mode === 'day'
        ? 0.9
        : Math.min(1, Math.max(0.62, (viewportHeight - 330) / Math.max(240, baseRange.end - baseRange.start)));
  const SNAP = 15;
  const PAD = 10; // room above the first hour label

  let bodyEl;
  let drag = null; // {id, pointerId, x0, y0, moved, grab, from:{date,start}, preview:{date,start}}

  $: nowDate = new Date($clockNow);
  $: week = weekModel($planningState, anchor, nowDate);
  // Busy times read from Google / Outlook, for the legend.
  $: hasExternal =
    Object.values($planningState.externalBusy || {}).some((list) => list?.length) || Object.values($planningState.externalAllDay || {}).some((list) => list?.length);
  $: weekendHasContent = week.slice(5).some((d) => d.sessions.length || d.exams.length || d.due.length);
  $: showWeekend = $calendarPrefs.weekend === true || weekendHasContent;
  $: single = mode === 'day';
  $: days = single ? week.filter((d) => d.key === anchor) : showWeekend ? week : week.slice(0, 5);
  // «Ganzen Tag zeigen» opens 00:00–24:00 at the usual scale; the grid scrolls.
  $: fullDay = $calendarPrefs.fullDay === true;
  $: baseRange = hourRange($planningState, week);
  $: range = fullDay ? { start: 0, end: 24 * 60 } : baseRange;
  $: height = (range.end - range.start) * PX + PAD * 2;
  $: hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);
  $: nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  $: modules = new Map(($appState.modules || []).map((m) => [m.id, m]));
  $: colors = moduleColorMap($appState.modules || []);

  // Opened with the whole day on: start at the usual first hour, not at midnight.
  let fullDayScrolled = false;
  $: if (bodyEl && fullDay && !fullDayScrolled && PX > 0) {
    fullDayScrolled = true;
    tick().then(() => bodyEl && (bodyEl.scrollTop = baseRange.start * PX));
  }
  async function toggleFullDay() {
    fullDayScrolled = true;
    const on = !fullDay;
    calendarPrefs.update((p) => ({ ...p, fullDay: on }));
    await tick();
    // Keep the usual day in view: scroll to its start, or back to the top.
    if (bodyEl) bodyEl.scrollTop = on ? Math.max(0, baseRange.start * PX) : 0;
  }

  function hourRange(state, wk) {
    let start = toMinutes(state.settings?.dayStartsAt) ?? 480;
    let end = toMinutes(state.settings?.dayEndsAt) ?? 1200;
    for (const d of wk) {
      for (const b of busyBlocks(state, d.key)) {
        start = Math.min(start, b.start);
        end = Math.max(end, b.end);
      }
    }
    start = Math.max(0, Math.floor(start / 60) * 60);
    end = Math.min(24 * 60, Math.ceil(end / 60) * 60);
    return { start, end: Math.max(end, start + 240) };
  }

  /** Timed blocks of one day with lanes so overlapping blocks sit side by side. */
  function blocksFor(day, state, dragState) {
    const out = [];
    for (const l of day.lessons) {
      const s = toMinutes(l.start);
      const e = toMinutes(l.end);
      if (s == null || e == null || e <= s) continue;
      out.push({ kind: 'lesson', id: l.id, start: s, end: e, title: lessonLabelFor(state, l), sub: l.room || '', item: l });
    }
    for (const ex of day.exams) {
      const s = toMinutes(ex.time);
      if (s == null) continue;
      out.push({ kind: 'exam', id: ex.id, start: s, end: s + (Number(ex.durationMinutes) || 60), title: ex.title, item: ex });
    }
    for (const [i, ext] of (state.externalBusy?.[day.key] || []).entries()) {
      out.push({ kind: 'external', id: `ext-${i}`, start: ext.start, end: ext.end, title: ext.title || `Belegt${ext.source ? ` (${ext.source})` : ''}`, sub: ext.source || '', item: ext });
    }
    const sessions = [];
    for (const se of state.sessions || []) {
      const mine = dragState?.id === se.id && dragState.moved;
      const at = mine && !dragState.resize ? dragState.preview : se;
      if (at.date !== day.key || !at.start) continue;
      const s = toMinutes(at.start);
      const len = mine && dragState.resize ? dragState.minutes : Number(se.minutes) || 30;
      sessions.push({ kind: 'session', id: se.id, start: s, end: s + len, title: se.title || 'Lernzeit', item: se, dragging: mine });
    }
    sessions.sort((a, b) => a.start - b.start);
    // Lanes for exams, sessions and calendar events; lessons stay full width underneath.
    const lanes = [];
    for (const b of [...out.filter((x) => x.kind === 'exam' || x.kind === 'external'), ...sessions].sort((a, b2) => a.start - b2.start)) {
      let lane = lanes.findIndex((end) => end <= b.start);
      if (lane < 0) {
        lane = lanes.length;
        lanes.push(b.end);
      } else lanes[lane] = b.end;
      b.lane = lane;
    }
    const laneCount = Math.max(1, lanes.length);
    return [...out.filter((x) => x.kind === 'lesson'), ...out.filter((x) => x.kind === 'external' || x.kind === 'exam'), ...sessions].map((b) => ({ ...b, lanes: laneCount }));
  }

  /** One day as a list: due homework first, then everything with a time in order. */
  function listItems(day) {
    const timed = [
      ...day.lessons.map((l) => ({ kind: 'lesson', key: `l-${l.id}`, at: toMinutes(l.start) ?? 0, item: l })),
      ...day.exams.map((e) => ({ kind: 'exam', key: `e-${e.id}`, at: toMinutes(e.time) ?? -1, item: e })),
      ...day.sessions.map((s) => ({ kind: 'session', key: `s-${s.id}`, at: toMinutes(s.start) ?? 24 * 60, item: s })),
    ].sort((a, b) => a.at - b.at);
    return [...day.due.map((h) => ({ kind: 'due', key: `h-${h.id}`, item: h })), ...timed];
  }

  function moduleColor(id, fallback = 'var(--accent)') {
    return colorOf(colors, id, fallback);
  }

  // `px` is passed so the blocks redraw when the scale changes.
  function blockStyle(b, px = PX) {
    const top = (Math.max(b.start, range.start) - range.start) * px + PAD;
    const h = Math.max(20, (Math.min(b.end, range.end) - Math.max(b.start, range.start)) * px - 2);
    if (b.kind === 'lesson') return `top:${top}px;height:${h}px;--c:${moduleColor(b.item.moduleId, 'var(--ink-3)')};`;
    const w = 100 / b.lanes;
    const fallback = b.kind === 'exam' ? 'var(--ev-exam)' : b.kind === 'external' ? b.item.color || 'var(--ink-3)' : 'var(--ev-session)';
    return `top:${top}px;height:${h}px;left:calc(${b.lane * w}% + 2px);width:calc(${w}% - 4px);--c:${moduleColor(b.item.moduleId, fallback)};`;
  }

  function timeRange(b) {
    return `${fromMinutes(b.start)}–${fromMinutes(b.end)}`;
  }

  function sessionMetaText(se) {
    const problems = conflictText(sessionConflicts($planningState, se));
    const status = se.status === 'done' ? 'erledigt' : se.status === 'skipped' ? 'ausgelassen' : '';
    return [formatMinutes(se.minutes), status, problems].filter(Boolean).join(', ');
  }

  function sessionTitle(se) {
    const extra = sessionMetaText(se);
    return `${se.title || 'Lernzeit'}${se.start ? `, ${se.start}` : ''}${extra ? ` · ${extra}` : ''}`;
  }

  /* ---------- drag ---------- */

  function columnAt(x) {
    const cols = bodyEl?.querySelectorAll('[data-day]');
    if (!cols) return null;
    for (const col of cols) {
      const r = col.getBoundingClientRect();
      if (x >= r.left && x <= r.right) return { key: col.dataset.day, rect: r };
    }
    return null;
  }

  function startDrag(event, se) {
    if (event.button !== 0 || se.status !== 'planned') return;
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const resize = !!event.target.closest?.('.resize') && !!se.start;
    drag = {
      resize,
      top: rect.top,
      id: se.id,
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      moved: false,
      grab: se.start ? event.clientY - rect.top : 10,
      from: { date: se.date, start: se.start },
      preview: { date: se.date, start: se.start },
      minutes: Number(se.minutes) || 30,
      session: se,
    };
    target.setPointerCapture?.(event.pointerId);
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 5) return;
    drag.moved = true;
    if (drag.resize) {
      // Bottom edge: the length in 15-minute steps, at least 15 minutes.
      const startMin = toMinutes(drag.from.start);
      let len = Math.round((event.clientY - drag.top) / PX / SNAP) * SNAP;
      len = Math.max(SNAP, Math.min(range.end - startMin, len));
      drag.minutes = len;
      drag = drag;
      return;
    }
    const col = columnAt(event.clientX);
    if (!col) return;
    const top = col.rect.top;
    let minute = range.start + (event.clientY - drag.grab - top - PAD) / PX;
    minute = Math.round(minute / SNAP) * SNAP;
    minute = Math.max(range.start, Math.min(range.end - drag.minutes, minute));
    const inside = event.clientY >= top - 8;
    drag.preview = { date: col.key, start: inside ? fromMinutes(minute) : '' };
    drag = drag;
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.moved) {
      dispatch('open', d.session);
      return;
    }
    if (d.resize) {
      const before = Number(d.session.minutes) || 30;
      if (d.minutes === before) return;
      updateSession(d.id, { minutes: d.minutes });
      toast(`Dauer ${formatMinutes(d.minutes)}`, { action: { label: 'Rückgängig', fn: () => updateSession(d.id, { minutes: before }) } });
      return;
    }
    const { date, start } = d.preview;
    if (date === d.from.date && start === d.from.start) return;
    updateSession(d.id, { date, start });
    const problems = conflictText(sessionConflicts($planningState, { ...d.session, date, start }));
    toast(problems ? `Verschoben · ${problems}` : `Verschoben auf ${formatDate(date, 'short')}${start ? ` ${start}` : ''}`, {
      action: { label: 'Rückgängig', fn: () => updateSession(d.id, { date: d.from.date, start: d.from.start }) },
    });
  }

  function cancelDrag() {
    drag = null;
  }

  function keyMove(event, se) {
    if (isDeleteKey(event)) {
      event.preventDefault();
      const snapshot = { ...se };
      deleteSession(se.id);
      toast('Lernzeit gelöscht', { action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snapshot) } });
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dispatch('open', se);
      return;
    }
    if (!event.altKey || se.status !== 'planned') return;
    if (event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const len = Number(se.minutes) || 30;
      updateSession(se.id, { minutes: Math.max(SNAP, len + (event.key === 'ArrowDown' ? SNAP : -SNAP)) });
      return;
    }
    let { date, start } = se;
    const m = toMinutes(start);
    if (event.key === 'ArrowUp' && m != null) start = fromMinutes(Math.max(0, m - SNAP));
    else if (event.key === 'ArrowDown') start = fromMinutes(m == null ? range.start : Math.min(24 * 60 - SNAP, m + SNAP));
    else if (event.key === 'ArrowLeft') date = addDays(date, -1);
    else if (event.key === 'ArrowRight') date = addDays(date, 1);
    else return;
    event.preventDefault();
    updateSession(se.id, { date, start });
  }

  /*
   * Empty grid: press and drag (mouse) up or down sizes a new block in 15-minute steps; a
   * plain click or tap takes one hour. Either way the calendar opens its quick
   * add beside the pointer.
   */
  let create = null; // {date, pointerId, y0, anchor, start, end, moved, touch}
  function minuteAt(colEl, clientY) {
    const r = colEl.getBoundingClientRect();
    return range.start + (clientY - r.top - PAD) / PX;
  }
  function createDown(event, day) {
    if (drag || event.target !== event.currentTarget || event.button > 0) return;
    const m = Math.max(range.start, Math.min(range.end - SNAP, Math.floor(minuteAt(event.currentTarget, event.clientY) / SNAP) * SNAP));
    const touch = event.pointerType !== 'mouse';
    create = { date: day.key, pointerId: event.pointerId, y0: event.clientY, anchor: m, start: m, end: m + 60, moved: false, touch };
    if (!touch) {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  }
  function createMove(event) {
    if (!create || create.touch || event.pointerId !== create.pointerId) return;
    if (!create.moved && Math.abs(event.clientY - create.y0) < 6) return;
    // The pressed slot stays fixed: drag down to pull the end, drag up to pull the start.
    const raw = minuteAt(event.currentTarget, event.clientY);
    const a = create.anchor;
    if (raw < a) {
      const start = Math.max(range.start, Math.min(a, Math.floor(raw / SNAP) * SNAP));
      create = { ...create, moved: true, start, end: a + SNAP };
    } else {
      const end = Math.min(range.end, Math.max(a + SNAP, Math.ceil(raw / SNAP) * SNAP));
      create = { ...create, moved: true, start: a, end };
    }
  }
  function createUp(event) {
    if (!create || event.pointerId !== create.pointerId) return;
    const c = create;
    create = null;
    if (c.touch && Math.abs(event.clientY - c.y0) > 10) return; // that was a scroll
    const minutes = c.moved ? c.end - c.start : 60;
    dispatch('new', { date: c.date, start: fromMinutes(c.start), minutes, x: event.clientX, y: event.clientY });
  }
  function createKey(event, day) {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    const r = event.currentTarget.getBoundingClientRect();
    dispatch('new', { date: day.key, start: '', x: r.left + r.width / 2, y: r.top + 40 });
  }
  function ghostStyle(start, minutes, px = PX) {
    const top = (Math.max(start, range.start) - range.start) * px + PAD;
    const h = Math.max(18, minutes * px - 2);
    return `top:${top}px;height:${h}px;`;
  }
  $: ghostStart = ghost?.start ? toMinutes(ghost.start) : null;

  // Homework and tests: drag onto another day (mouse or pen); a plain click opens the quick view.
  let tagDrag = null;
  let tagDropKey = '';
  let lastPeekAt = 0;
  function tagDown(event, kind, item, fromKey) {
    if (!peekable || event.button !== 0) return;
    if (event.pointerType === 'touch') return;
    event.stopPropagation();
    tagDrag = { kind, item, fromKey, x: event.clientX, y: event.clientY, moving: false };
  }
  function dayKeyAt(x, y) {
    const el = typeof document !== 'undefined' ? document.elementFromPoint(x, y)?.closest?.('.planner [data-day]') : null;
    return el?.getAttribute('data-day') || '';
  }
  function tagMove(event) {
    if (!tagDrag) return;
    if (!tagDrag.moving && Math.hypot(event.clientX - tagDrag.x, event.clientY - tagDrag.y) < 6) return;
    tagDrag.moving = true;
    tagDrag = tagDrag;
    tagDropKey = dayKeyAt(event.clientX, event.clientY);
  }
  function tagUp(event) {
    if (!tagDrag) return;
    const { kind, item, fromKey, moving } = tagDrag;
    const to = tagDropKey;
    tagDrag = null;
    tagDropKey = '';
    if (!moving) {
      lastPeekAt = Date.now();
      dispatch('peek', { kind, id: item.id, x: event.clientX, y: event.clientY });
      return;
    }
    if (to && to !== fromKey) moveToDate(kind, item.id, to);
  }
  function tagClick(event, kind, item) {
    if (!peekable) return;
    event.preventDefault();
    // The mouse already opened it on pointerup; touch and keyboard open it here.
    if (Date.now() - lastPeekAt < 500) return;
    const r = event.currentTarget.getBoundingClientRect();
    const keyboard = event.detail === 0;
    dispatch('peek', { kind, id: item.id, x: keyboard ? r.right : event.clientX, y: keyboard ? r.top + 20 : event.clientY });
  }
  function tagKey(event, kind, item, fromKey) {
    if (!peekable || !event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    event.stopPropagation();
    moveToDate(kind, item.id, addDays(fromKey, event.key === 'ArrowLeft' ? -1 : 1));
  }

  onDestroy(() => (drag = null));
</script>

<svelte:window
  bind:innerHeight={viewportHeight}
  on:keydown={(e) => e.key === 'Escape' && (drag ? cancelDrag() : tagDrag && ((tagDrag = null), (tagDropKey = '')))}
  on:pointermove={tagMove}
  on:pointerup={tagUp}
  on:pointercancel={() => ((tagDrag = null), (tagDropKey = ''))}
/>

<div class="planner" class:weekend={showWeekend} class:single class:fill style={`--cols:${days.length};`}>
  <!-- Day heads + all-day strip -->
  <div class="heads">
    <div class="gutter" aria-hidden="true"></div>
    {#each days as day (day.key)}
      <div class="head" class:today={day.isToday} class:past={day.isPast} class:drop={tagDrag?.moving && tagDropKey === day.key} data-day={day.key}>
        {#if !single}
          <div class="date">
            <span class="wd">{weekdayShort(parseDateKey(day.key))}</span>
            <span class="num mono">{Number(day.key.slice(8))}</span>
          </div>
        {/if}
        {#if day.freeDay}
          <span class="free-label">{day.freeDay.label || 'Frei'}</span>
        {:else if !day.isPast}
          <span
            class="load"
            title={`${day.load.plannedMinutes ? `${formatMinutes(day.load.plannedMinutes)} Lernzeit geplant · ` : ''}${formatMinutes(day.load.freeMinutes)} frei`}
          >
            <span class="load-bar" aria-hidden="true"><i style={`width:${Math.min(100, Math.round((100 * day.load.plannedMinutes) / Math.max(1, day.load.plannedMinutes + day.load.freeMinutes)))}%`}></i></span>
            <span class="load-text">{formatMinutes(day.load.freeMinutes)} frei</span>
          </span>
        {/if}
        <div class="allday">
          {#each $planningState.externalAllDay?.[day.key] || [] as ext (ext.provider + ext.eventId)}
            <button class="tag external" type="button" style:--c={ext.color || 'var(--ink-3)'} title={`${ext.title} · ${ext.calendarName || ext.source}`} on:click={() => openExternalEvent(ext)}><Icon name="calendar" size={12} /><span class="t">{ext.title}</span></button>
          {/each}
          {#each day.exams.filter((e) => !e.time) as ex (ex.id)}
            <a
              class="tag exam"
              class:lifted={tagDrag?.moving && tagDrag.item.id === ex.id}
              href={`#/exams?id=${ex.id}`}
              title={peekable ? `Prüfung: ${ex.title} · ziehen, um den Tag zu ändern` : `Prüfung: ${ex.title}`}
              on:pointerdown={(e) => tagDown(e, 'exam', ex, day.key)}
              on:click={(e) => tagClick(e, 'exam', ex)}
              on:keydown={(e) => tagKey(e, 'exam', ex, day.key)}
              draggable="false"
            ><Icon name="exams" size={12} /><span class="t">{ex.title}</span></a>
          {/each}
          {#each day.due as hw (hw.id)}
            <a
              class="tag due"
              class:imp={hw.important}
              class:lifted={tagDrag?.moving && tagDrag.item.id === hw.id}
              href={`#/homework?id=${hw.id}`}
              title={peekable ? `Fällig: ${hw.title} · ziehen, um das Datum zu ändern` : `Fällig: ${hw.title}`}
              on:pointerdown={(e) => tagDown(e, 'homework', hw, day.key)}
              on:click={(e) => tagClick(e, 'homework', hw)}
              on:keydown={(e) => tagKey(e, 'homework', hw, day.key)}
              draggable="false"
            ><Icon name="check" size={12} /><span class="t">{hw.title}</span>{#if single}<span class="tag-note">fällig</span>{/if}</a>
          {/each}
          {#each day.sessions.filter((s) => !s.start) as se (se.id)}
            <button
              class="tag session"
              class:done={se.status !== 'planned'}
              type="button"
              title={se.status === 'planned' ? `${sessionTitle(se)} · ziehen, um eine Uhrzeit zu wählen` : sessionTitle(se)}
              on:click={() => se.status !== 'planned' && dispatch('open', se)}
              on:pointerdown={(e) => startDrag(e, se)}
              on:pointermove={moveDrag}
              on:pointerup={endDrag}
              on:pointercancel={cancelDrag}
              on:keydown={(e) => keyMove(e, se)}
            >
              <Icon name="plan" size={12} /><span class="t">{se.title || 'Lernzeit'}</span>
              <span class="sr-only">, {sessionMetaText(se)}</span>
            </button>
          {/each}
        </div>
      </div>
    {/each}
  </div>

  <!-- Time grid -->
  <!-- Scrolls on its own; focusable so the keyboard can scroll it too. -->
  <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
  <div class="body" bind:this={bodyEl} bind:clientHeight={bodyHeight} tabindex="0" role="region" aria-label="Wochenraster">
    <div class="gutter hours" style={`height:${height}px`} aria-hidden="true">
      {#each hours as h}
        <span class="hour mono" style={`top:${(h - range.start) * PX + PAD}px`}>{h >= 24 * 60 ? '24:00' : fromMinutes(h)}</span>
      {/each}
    </div>
    {#each days as day (day.key)}
      <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
      <div
        class="col"
        class:drop={tagDrag?.moving && tagDropKey === day.key}
        class:today={day.isToday}
        class:free={!!day.freeDay}
        data-day={day.key}
        style={`height:${height}px`}
        on:pointerdown={(e) => createDown(e, day)}
        on:pointermove={createMove}
        on:pointerup={createUp}
        on:pointercancel={() => (create = null)}
        on:keydown={(e) => createKey(e, day)}
      >
        {#if create && create.date === day.key && create.moved}
          <div class="block ghost" style={ghostStyle(create.start, create.end - create.start, PX)} aria-hidden="true">
            <span class="b-time mono">{fromMinutes(create.start)}–{fromMinutes(create.end)}</span>
          </div>
        {:else if ghost && ghost.date === day.key && ghostStart != null}
          <div class="block ghost" style={ghostStyle(ghostStart, Number(ghost.minutes) || 60, PX)} aria-hidden="true">
            <span class="b-title"><span class="bt">{ghost.title || '(Ohne Titel)'}</span></span>
            <span class="b-time mono">{fromMinutes(ghostStart)}–{fromMinutes(ghostStart + (Number(ghost.minutes) || 60))}</span>
          </div>
        {/if}
        {#each hours as h, hi}
          <span class="line" style={`top:${(h - range.start) * PX + PAD}px`} aria-hidden="true"></span>
          {#if hi < hours.length - 1}<span class="line half" style={`top:${(h + 30 - range.start) * PX + PAD}px`} aria-hidden="true"></span>{/if}
        {/each}
        {#each blocksFor(day, $planningState, drag) as b (b.kind + b.id)}
          {#if b.kind === 'lesson'}
            <div class="block lesson" style={blockStyle(b, PX)} title={`Lektion: ${b.title} ${timeRange(b)}${b.sub ? ` · ${b.sub}` : ''}`}>
              <span class="b-title">{b.title}</span>
              <span class="b-time mono">{timeRange(b)}{#if single && b.sub}{` · ${b.sub}`}{/if}</span>
              {#if !single && b.sub && (b.end - b.start) * PX >= 50}<span class="b-time b-room">{b.sub}</span>{/if}
            </div>
          {:else if b.kind === 'external'}
            <button
              class="block external"
              class:short={(b.end - b.start) * PX < 36}
              class:readonly={!b.item.eventId}
              type="button"
              style={blockStyle(b, PX)}
              title={`${b.title} ${timeRange(b)}${b.item.calendarName ? ` · ${b.item.calendarName}` : b.sub ? ` · ${b.sub}` : ''}`}
              on:click={() => openExternalEvent(b.item)}
            >
              <span class="b-title"><span class="bt">{b.title}</span></span>
              <span class="b-time mono">{timeRange(b)}</span>
              <!-- Where it comes from only when there is room; the title comes first. -->
              {#if (b.end - b.start) * PX >= 58 && (b.item.calendarName || b.sub)}<span class="b-time b-src">{b.item.calendarName || b.sub}</span>{/if}
            </button>
          {:else if b.kind === 'exam'}
            <a
              class="block exam"
              class:lifted={tagDrag?.moving && tagDrag.item.id === b.id}
              href={`#/exams?id=${b.id}`}
              style={blockStyle(b, PX)}
              title={peekable ? `Prüfung: ${b.title} ${timeRange(b)} · ziehen, um den Tag zu ändern` : `Prüfung: ${b.title} ${timeRange(b)}`}
              on:pointerdown={(e) => tagDown(e, 'exam', b.item, day.key)}
              on:click={(e) => tagClick(e, 'exam', b.item)}
              on:keydown={(e) => tagKey(e, 'exam', b.item, day.key)}
              draggable="false"
            >
              <span class="b-title"><Icon name="exams" size={12} /><span class="bt">{b.title}</span></span>
              <span class="b-time mono">Prüfung · {timeRange(b)}</span>
            </a>
          {:else}
            <button
              class="block session"
              class:short={(b.end - b.start) * PX < 36}
              class:done={b.item.status !== 'planned'}
              class:dragging={b.dragging}
              class:conflict={sessionConflicts($planningState, b.item).length > 0}
              type="button"
              style={blockStyle(b, PX)}
              title={sessionTitle(b.item)}
              aria-describedby="planner-keys"
              on:click={() => b.item.status !== 'planned' && dispatch('open', b.item)}
              on:pointerdown={(e) => startDrag(e, b.item)}
              on:pointermove={moveDrag}
              on:pointerup={endDrag}
              on:pointercancel={cancelDrag}
              on:keydown={(e) => keyMove(e, b.item)}
            >
              <span class="b-title"><Icon name="plan" size={12} /><span class="bt">{b.title}</span></span>
              <span class="b-time mono">{timeRange(b)}</span>
              <span class="sr-only">, {sessionMetaText(b.item)}</span>
              {#if b.item.status === 'planned'}<span class="resize" aria-hidden="true" title="Ziehen ändert die Dauer"></span>{/if}
            </button>
          {/if}
        {/each}
        {#if day.isToday && nowMinutes >= range.start && nowMinutes <= range.end}
          <span class="now" style={`top:${(nowMinutes - range.start) * PX + PAD}px`} aria-hidden="true"></span>
        {/if}
      </div>
    {/each}
  </div>
  <div class="foot">
  <p class="keys muted small" id="planner-keys">
    <span class="hint-text">Ziehen verschiebt eine Lernzeit · unteren Rand ziehen ändert die Länge · Alt + Pfeile verschiebt, Alt + Umschalt + Pfeile ändert die Länge · Ziehen auf einer freien Stelle plant neu.</span>
    <button class="link-btn" type="button" aria-pressed={fullDay} on:click={toggleFullDay}>
      {fullDay ? 'Nur meine Zeiten zeigen' : 'Ganzen Tag zeigen'}
    </button>
    {#if !weekendHasContent && !single}
      <button class="link-btn" type="button" on:click={() => calendarPrefs.update((p) => ({ ...p, weekend: !p.weekend }))}>
        {$calendarPrefs.weekend ? 'Wochenende ausblenden' : 'Wochenende zeigen'}
      </button>
    {/if}
  </p>
  </div>
</div>

<!-- Narrow screens: the same week as a list -->
{#if !single}
<ol class="week-list">
  {#each week as day (day.key)}
    <li class="wl-day" class:today={day.isToday}>
      <div class="wl-head">
        <button class="wl-date" type="button" on:click={() => dispatch('day', day.key)} title="Tag öffnen">
          <span class="wl-wd">{weekdayShort(parseDateKey(day.key))}</span>
          <span class="wl-num mono">{Number(day.key.slice(8))}</span>
        </button>
        {#if day.freeDay}<span class="free-label">{day.freeDay.label || 'Frei'}</span>
        {:else if !day.isPast}<span class="muted small">{formatMinutes(day.load.freeMinutes)} frei</span>{/if}
        {#if !day.isPast && !day.freeDay}
          <button class="wl-add" type="button" on:click={() => dispatch('new', { date: day.key, start: '' })} aria-label={`Lernzeit am ${formatDate(day.key, 'short')} planen`}><Icon name="plus" size={15} /></button>
        {/if}
      </div>
      {#if day.lessons.length || day.exams.length || day.due.length || day.sessions.length}
        <ul>
          {#each listItems(day) as it (it.key)}
            <li>
              {#if it.kind === 'exam'}
                <a class="wl-item exam" href={`#/exams?id=${it.item.id}`} on:click={(e) => peekable && (e.preventDefault(), dispatch('peek', { kind: 'exam', id: it.item.id, x: e.clientX, y: e.clientY }))}><span class="mono">{it.item.time || 'ganztags'}</span><span class="wl-t">{it.item.title}</span><span class="wl-k">Prüfung</span></a>
              {:else if it.kind === 'due'}
                <a class="wl-item due" href={`#/homework?id=${it.item.id}`} on:click={(e) => peekable && (e.preventDefault(), dispatch('peek', { kind: 'homework', id: it.item.id, x: e.clientX, y: e.clientY }))}><span class="mono">fällig</span><span class="wl-t">{it.item.title}</span><span class="wl-k">Hausaufgabe</span></a>
              {:else if it.kind === 'session'}
                <button class="wl-item session" class:done={it.item.status !== 'planned'} type="button" on:click={() => dispatch('open', it.item)}>
                  <span class="mono">{it.item.start || 'offen'}</span><span class="wl-t">{it.item.title || 'Lernzeit'}</span><span class="wl-k">{formatMinutes(it.item.minutes)}</span>
                </button>
              {:else}
                <span class="wl-item lesson" style={`--c:${modules.get(it.item.moduleId)?.accent || 'var(--rule-strong)'}`}><span class="mono">{it.item.start}</span><span class="wl-t">{lessonLabelFor($appState, it.item)}</span></span>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="wl-empty muted small">Nichts geplant</p>
      {/if}
    </li>
  {/each}
</ol>
{/if}

<style>
  .planner {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .heads,
  .body {
    display: grid;
    grid-template-columns: 48px repeat(var(--cols), minmax(0, 1fr));
  }
  .heads {
    position: sticky;
    top: 0;
    z-index: 3;
    background: var(--surface);
    border-bottom: 1px solid var(--rule);
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 6px;
    min-width: 0;
    border-left: 1px solid var(--rule);
  }
  .head.past .wd,
  .head.past .num {
    color: var(--ink-2);
  }
  .date {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }
  .wd {
    font-size: var(--text-xs);
    font-weight: 500;
    color: var(--ink-3);
  }
  .num {
    font-size: var(--text-lg);
    font-weight: 650;
  }
  .head.today .num {
    display: inline-grid;
    place-items: center;
    min-width: 30px;
    height: 30px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .load {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .load-bar {
    flex: 0 0 36px;
    height: 4px;
    border-radius: 2px;
    background: var(--surface-3, color-mix(in srgb, var(--ink-3) 18%, transparent));
    overflow: hidden;
  }
  .load-bar i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--ev-session);
  }
  .load-text {
    white-space: nowrap;
  }
  .load,
  .free-label {
    font-size: 0.7rem;
    color: var(--ink-3);
    line-height: 1.25;
  }
  .free-label {
    color: var(--ok);
    font-weight: 600;
  }
  .allday {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-height: 4px;
  }
  .tag {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding: 2px 6px;
    border-radius: 6px;
    border: 0;
    font: inherit;
    font-size: 0.72rem;
    line-height: 1.35;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--ink);
    text-decoration: none;
    cursor: pointer;
  }
  .tag :global(svg) {
    flex: none;
  }
  .tag .t {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tag-note {
    margin-left: auto;
    padding-left: 6px;
    color: var(--ev-homework);
    font-size: 0.68rem;
    font-weight: 600;
  }
  .tag.exam {
    background: var(--ev-exam-bg);
    font-weight: 600;
  }
  .tag.exam :global(svg) {
    color: var(--ev-exam);
  }
  .tag.due {
    background: var(--ev-homework-bg);
  }
  .tag.due :global(svg) {
    color: var(--ev-homework);
  }
  .tag.due.imp {
    font-weight: 600;
    box-shadow: inset 2px 0 0 var(--ev-homework);
  }
  .tag.session {
    background: var(--ev-session-bg);
    touch-action: none;
  }
  .tag.external {
    background: color-mix(in srgb, var(--c, var(--ink-3)) 18%, var(--surface, #fff));
    color: var(--ink-2);
    box-shadow: inset 3px 0 0 var(--c, var(--ink-3));
  }
  .tag:hover {
    filter: brightness(0.97);
  }
  .tag.done,
  .block.done {
    background: var(--surface-2);
    border-color: var(--rule);
    box-shadow: inset 3px 0 0 var(--rule-strong);
    color: var(--ink-2);
    cursor: pointer;
  }
  .tag.done .t,
  .block.done .bt {
    text-decoration: line-through;
  }
  .block.done .b-time {
    color: var(--ink-2);
  }
  .body {
    position: relative;
    max-height: min(68vh, 720px);
    overflow-y: auto;
  }
  .hours {
    position: relative;
  }
  .hour {
    position: absolute;
    right: 6px;
    transform: translateY(-50%);
    font-size: 0.68rem;
    color: var(--ink-3);
  }
  .col {
    position: relative;
    border-left: 1px solid var(--rule);
    cursor: copy;
  }
  .col.today {
    background: color-mix(in srgb, var(--accent) 4%, transparent);
  }
  .col.free {
    background: repeating-linear-gradient(135deg, transparent 0 8px, var(--surface-2) 8px 9px);
  }
  .line {
    position: absolute;
    left: 0;
    right: 0;
    border-top: 1px solid var(--rule);
    opacity: 0.55;
    pointer-events: none;
  }
  .line.half {
    border-top-style: dashed;
    opacity: 0.25;
  }
  .block {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 3px 6px;
    border-radius: 7px;
    overflow: hidden;
    font: inherit;
    font-size: 0.72rem;
    line-height: 1.25;
    text-align: left;
    color: var(--ink);
    text-decoration: none;
  }
  .block.lesson {
    left: 0;
    right: 0;
    background: color-mix(in srgb, var(--c) 10%, var(--surface));
    box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c) 70%, transparent);
    color: var(--ink-2);
    border-radius: 0;
    pointer-events: none;
  }
  .block.lesson .b-title {
    font-weight: 500;
  }
  .block.external {
    z-index: 1;
    border: 0;
    cursor: pointer;
    color: var(--ink-2);
    background: color-mix(in srgb, var(--c, var(--ink-3)) 18%, var(--surface, #fff));
    box-shadow: inset 3px 0 0 var(--c, var(--ink-3));
  }
  .block.external.readonly {
    cursor: default;
    background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--ink-3) 14%, transparent) 0 6px, transparent 6px 12px);
  }
  .block.external .b-title {
    font-weight: 600;
    color: var(--ink);
  }
  /* Exams stand out: stronger tint and a full outline in the subject colour. */
  .block.exam {
    z-index: 1;
    border: 1.5px solid var(--c);
    background: color-mix(in srgb, var(--c) 26%, var(--surface));
    box-shadow: var(--shadow-1);
  }
  .block.exam .b-title :global(svg) {
    color: var(--c);
  }
  .block.ghost {
    left: 2px;
    right: 2px;
    z-index: 4;
    border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--accent) 16%, var(--surface));
    box-shadow: var(--shadow-2, var(--shadow-1));
    color: var(--accent-strong);
    pointer-events: none;
  }
  .col {
    cursor: cell;
  }
  .block.session {
    z-index: 2;
    border: 1px solid color-mix(in srgb, var(--c) 32%, transparent);
    background: color-mix(in srgb, var(--c) 17%, var(--surface));
    box-shadow: inset 3px 0 0 var(--c), var(--shadow-1);
    cursor: grab;
    touch-action: none;
  }
  .b-title :global(svg) {
    flex: none;
  }
  /* Short blocks: title and time on one line, so the title never disappears. */
  .block.short {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    padding-top: 0;
    padding-bottom: 0;
  }
  .block.short .b-time {
    flex: none;
  }
  .b-title:has(.bt) {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }
  /* The title never shrinks away in a low block; the lines below it give way. */
  .block .b-title {
    flex: none;
  }
  /* Calendar events: the title may take two lines in a narrow column. */
  .block.external:not(.short) .bt {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .b-src {
    opacity: 0.8;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bt {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .resize {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 7px;
    cursor: ns-resize;
  }
  .resize::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 2px;
    width: 18px;
    height: 3px;
    margin-left: -9px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--c) 60%, transparent);
    opacity: 0;
    transition: opacity 120ms;
  }
  .block.session:hover .resize::after,
  .block.session.dragging .resize::after {
    opacity: 1;
  }
  .block.session:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .block.session.dragging {
    cursor: grabbing;
    opacity: 0.9;
    box-shadow: inset 3px 0 0 var(--c), var(--shadow-3);
  }
  .block.session.conflict {
    box-shadow: inset 3px 0 0 var(--warn), 0 0 0 1px var(--warn);
  }
  .b-title {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .b-time {
    font-size: 0.66rem;
    color: var(--ink-2);
  }
  .now {
    position: absolute;
    left: -1px;
    right: 0;
    z-index: 2;
    height: 0;
    border-top: 2px solid var(--danger);
    pointer-events: none;
  }
  .now::before {
    content: '';
    position: absolute;
    left: -4px;
    top: -5px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--danger);
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
    padding: 8px 12px;
    border-top: 1px solid var(--rule);
  }
  .keys {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
  }
  /* Day view: one wide column, more room for each entry. */
  .single .head {
    padding: 8px 10px;
  }
  .single .block {
    padding: 5px 10px;
    font-size: var(--text-sm);
  }
  .single .b-time {
    font-size: 0.72rem;
  }
  .single .tag {
    padding: 5px 8px;
    font-size: var(--text-sm);
  }
  .single .body {
    max-height: none;
  }
  .planner.fill {
    flex: 1;
    min-height: 0;
  }
  .planner.fill .body {
    flex: 1;
    min-height: 0;
    max-height: none;
  }
  /* Filling the page: legend and weekend switch share one quiet line. */
  .planner.fill .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 16px;
  }
  .planner.fill .keys {
    margin: 0;
    font-size: var(--text-xs);
  }
  .planner.fill .hint-text {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  @media (max-width: 760px) {
    .hint-text {
      display: none;
    }
  }
  .link-btn {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
    text-align: left;
  }
  .week-list {
    display: none;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .wl-day {
    padding: 10px 12px 12px;
    border-bottom: 1px solid var(--rule);
  }
  .wl-day:last-child {
    border-bottom: 0;
  }
  .wl-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
  }
  .wl-date {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: 2px 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
  }
  .wl-wd {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .wl-num {
    font-size: var(--text-lg);
    font-weight: 650;
  }
  .wl-day.today .wl-num {
    display: inline-grid;
    place-items: center;
    min-width: 28px;
    height: 28px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: var(--text-base);
  }
  .wl-add {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    margin-left: auto;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink-2);
  }
  .wl-day ul {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .wl-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 8px 12px 8px 14px;
    border: 0;
    border-radius: 10px;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    text-decoration: none;
  }
  .wl-item::before {
    content: '';
    position: absolute;
    top: 7px;
    bottom: 7px;
    left: 5px;
    width: 3px;
    border-radius: 2px;
    background: var(--wl-bar, transparent);
  }
  .wl-item .mono {
    width: 50px;
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .wl-t {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wl-k {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .wl-item.lesson {
    min-height: 36px;
    padding: 5px 12px 5px 14px;
    background: var(--ev-lesson-bg);
    --wl-bar: var(--c);
    color: var(--ink-2);
  }
  .wl-item.exam {
    background: var(--ev-exam-bg);
    --wl-bar: var(--ev-exam);
    font-weight: 600;
  }
  .wl-item.exam .wl-k {
    color: var(--ev-exam);
  }
  .wl-item.due {
    background: var(--ev-homework-bg);
    --wl-bar: var(--ev-homework);
  }
  .wl-item.due .mono,
  .wl-item.due .wl-k {
    color: var(--ev-homework);
  }
  .wl-item.session {
    background: var(--ev-session-bg);
    --wl-bar: var(--ev-session);
    font-weight: 600;
    cursor: pointer;
  }
  .wl-item.done {
    background: var(--surface-2);
    --wl-bar: var(--rule-strong);
    color: var(--ink-2);
  }
  .wl-item.done .wl-t {
    text-decoration: line-through;
  }
  .wl-empty {
    margin: 0;
    padding: 2px 0 0;
  }
  @media (max-width: 760px) {
    .planner:not(.single) {
      display: none;
    }
    .week-list {
      display: block;
    }
  }
  .head.drop,
  .col.drop {
    background: var(--accent-soft);
  }
  .lifted {
    opacity: 0.45;
  }
</style>
