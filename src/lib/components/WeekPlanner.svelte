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
  import { isAppointment, sessionColor, sessionIcon, sessionKind, sessionName } from '../data/appointments.js';
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { appState, updateSession, deleteSession, restoreEntity } from '../stores/app.js';
  import { startFocusOn } from '../services/focusStart.js';
  import { navigate } from '../router.js';
  import { lessonLabel as lessonLabelFor } from '../data/schedule.js';
  import { weekModel, toMinutes, fromMinutes, formatMinutes, sessionConflicts, conflictText, busyBlocks, hourRange, shouldShowWeekend, sessionConflictMap } from '../data/planning.js';
  import { formatDate, weekdayShort, parseDateKey, addDays } from '../data/dates.js';
  import { now as clockNow } from '../stores/clock.js';
  import { calendarPrefs } from '../stores/viewPrefs.js';
  import { toast } from '../stores/toast.js';
  import { mobileMode } from '../stores/mobile.js';
  import { touchDraw } from '../actions/touchDraw.js';
  import TouchSlot from './calendar/TouchSlot.svelte';
  import Icon from './Icon.svelte';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { moduleColorMap, moduleColor as colorOf } from '../data/moduleColors.js';
  import { planningState } from '../stores/planning.js';
  import { openExternalEvent } from '../stores/externalEvent.js';
  import { moveToDate, moveToSlot } from '../services/calendarMoves.js';
  import {
    computeResizeSlot,
    computeCreateSlot,
    computeMoveSlot,
    autoScrollDelta,
    snapshotColumns,
    findColumnInSnapshot,
  } from './calendar/calendarDrag.js';
  import {
    ZOOM_MIN,
    ZOOM_MAX,
    clampZoom,
    computeZoomAnchor,
    computeNextZoom,
    computeAnchoredScrollTop,
    wheelPixels,
  } from './calendar/calendarZoom.js';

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
  let liveZoom = null; // Ephemeral float during Ctrl+Wheel/pinch; persisted on settle.
  let zoomCommitTimer = 0;
  let wheelBoundEl = null;

  $: storedZoom = fill && Number.isFinite(Number($calendarPrefs.zoom)) ? clampZoom($calendarPrefs.zoom) : 1;
  $: zoom = fill ? (liveZoom ?? storedZoom) : 1;
  $: basePX =
    fill && bodyHeight > 0
      ? Math.min(1.6, Math.max(0.55, (bodyHeight - PAD * 2) / Math.max(240, baseRange.end - baseRange.start)))
      : mode === 'day'
        ? 0.9
        : Math.min(1, Math.max(0.62, (viewportHeight - 330) / Math.max(240, baseRange.end - baseRange.start)));
  $: PX = fill ? basePX * zoom : basePX;

  // Ctrl + wheel or pinch: the time axis glides to its new scale while the
  // minute under the pointer stays put. Swipes are handled by the calendar.
  let zoomTarget = null;
  let zoomRaf = 0;
  let zoomPin = null; // {minute, cursorY}

  function applyZoom(next) {
    liveZoom = next;
    dispatch('zoomLive', next);
    const pin = zoomPin;
    const targetScroll = computeAnchoredScrollTop({
      anchorMin: pin.minute,
      rangeStart: range.start,
      newPxPerMin: basePX * next,
      pad: PAD,
      cursorY: pin.cursorY,
    });
    // Same frame as the new height, so nothing jumps in between.
    tick().then(() => bodyEl && (bodyEl.scrollTop = targetScroll));
  }

  function stepZoom() {
    zoomRaf = 0;
    if (zoomTarget == null || !zoomPin || !bodyEl) return;
    const from = liveZoom ?? storedZoom;
    const rest = zoomTarget - from;
    const done = Math.abs(rest) < 0.004;
    applyZoom(done ? zoomTarget : from + rest * 0.28);
    if (!done) {
      zoomRaf = requestAnimationFrame(stepZoom);
      return;
    }
    clearTimeout(zoomCommitTimer);
    zoomCommitTimer = setTimeout(commitZoom, 160);
  }

  function commitZoom() {
    const committed = zoomTarget;
    zoomTarget = null;
    zoomPin = null;
    if (committed != null) calendarPrefs.update((prefs) => ({ ...prefs, zoom: committed }));
    liveZoom = null;
    dispatch('zoomLive', null);
  }

  function onGridWheel(event) {
    if (!fill || !bodyEl || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const rect = bodyEl.getBoundingClientRect();
    const cursorY = event.clientY - rect.top;
    // One mouse notch is a small step; a pinch sends many tiny deltas.
    const delta = Math.max(-60, Math.min(60, wheelPixels(event.deltaY, event.deltaMode)));
    const next = computeNextZoom(zoomTarget ?? storedZoom, delta, { min: ZOOM_MIN, max: ZOOM_MAX });
    if (!zoomPin || Math.abs(zoomPin.cursorY - cursorY) > 4) {
      zoomPin = {
        cursorY,
        minute: computeZoomAnchor({ scrollTop: bodyEl.scrollTop, cursorY, pad: PAD, oldPxPerMin: PX, rangeStart: range.start }),
      };
    }
    zoomTarget = next;
    clearTimeout(zoomCommitTimer);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      applyZoom(next);
      zoomCommitTimer = setTimeout(commitZoom, 160);
    } else if (!zoomRaf) zoomRaf = requestAnimationFrame(stepZoom);
  }

  $: if (bodyEl !== wheelBoundEl) {
    if (wheelBoundEl) wheelBoundEl.removeEventListener('wheel', onGridWheel);
    wheelBoundEl = bodyEl;
    if (wheelBoundEl) wheelBoundEl.addEventListener('wheel', onGridWheel, { passive: false });
  }
  const SNAP = 15;
  const PAD = 10; // room above the first hour label

  let bodyEl;
  let drag = null; // {id, pointerId, x0, y0, moved, grab, from:{date,start}, preview:{date,start}}

  $: nowDate = new Date($clockNow);
  $: week = weekModel($planningState, anchor, nowDate);
  // Busy times read from Google / Outlook, for the legend.
  $: hasExternal =
    Object.values($planningState.externalBusy || {}).some((list) => list?.length) || Object.values($planningState.externalAllDay || {}).some((list) => list?.length);
  $: weekDayKeys = week.map((d) => d.key);
  $: showWeekend = shouldShowWeekend(weekDayKeys, $appState, $calendarPrefs.weekend, anchor);
  $: weekendHasContent = shouldShowWeekend(weekDayKeys, $appState, false, '');
  $: conflictsBySession = sessionConflictMap($planningState, $planningState.sessions || []);
  $: single = mode === 'day';
  $: days = single ? week.filter((d) => d.key === anchor) : showWeekend ? week : week.slice(0, 5);
  // «Ganzen Tag zeigen» opens 00:00–24:00 at the usual scale; the grid scrolls.
  $: fullDay = $calendarPrefs.fullDay === true;
  $: baseRange = hourRange($planningState.settings, week.flatMap((d) => busyBlocks($planningState, d.key)));
  $: range = fullDay ? { start: 0, end: 24 * 60 } : baseRange;
  $: height = (range.end - range.start) * PX + PAD * 2;
  $: hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);
  $: nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  $: showsNow = days.some((d) => d.isToday) && nowMinutes >= range.start && nowMinutes <= range.end;
  $: modules = new Map(($appState.modules || []).map((m) => [m.id, m]));
  $: colors = moduleColorMap($appState.modules || []);

  // Preserve the currently viewed hour when switching between "my hours" and 24 h.
  let scrolledFullDay = false;
  $: if (bodyEl && PX > 0 && fullDay !== scrolledFullDay) {
    const prevStart = scrolledFullDay ? 0 : baseRange.start;
    const viewedMin = prevStart + Math.max(0, bodyEl.scrollTop - PAD) / PX;
    const nextStart = fullDay ? 0 : baseRange.start;
    scrolledFullDay = fullDay;
    tick().then(() => {
      if (!bodyEl) return;
      const target = Math.max(0, (viewedMin - nextStart) * PX);
      bodyEl.scrollTop = fullDay && bodyEl.scrollTop === 0 ? Math.max(0, baseRange.start * PX) : target;
    });
  }

  $: blocksByDay = new Map(days.map((d) => [d.key, blocksFor(d, $planningState)]));

  /** Timed blocks of one day with lanes so overlapping blocks sit side by side. */
  function blocksFor(day, state) {
    const out = [];
    for (const l of day.lessons) {
      const s = toMinutes(l.start);
      const e = toMinutes(l.end);
      if (s == null || e == null || e <= s) continue;
      out.push({ kind: 'lesson', id: l.id, start: s, end: e, title: lessonLabelFor(state, l), sub: [l.room, l.teacher].filter(Boolean).join(' · '), item: l });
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
      if (se.date !== day.key || !se.start) continue;
      const s = toMinutes(se.start);
      const len = Number(se.minutes) || 30;
      sessions.push({ kind: 'session', id: se.id, start: s, end: s + len, title: sessionName(se), item: se });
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
    const c = b.kind === 'exam' ? 'var(--ev-exam)' : b.kind === 'external' ? b.item.color || 'var(--ink-3)' : sessionColor(b.item);
    return `top:${top}px;height:${h}px;left:calc(${b.lane * w}% + 2px);width:calc(${w}% - 4px);--c:${c};`;
  }

  function timeRange(b) {
    return `${fromMinutes(b.start)}–${fromMinutes(b.end)}`;
  }

  function sessionMetaText(se) {
    const problems = conflictText(sessionConflicts($planningState, se));
    const status = se.status === 'done' ? 'erledigt' : se.status === 'skipped' ? 'ausgelassen' : '';
    return [isAppointment(se) && !se.start ? 'ganztägig' : formatMinutes(se.minutes), isAppointment(se) ? se.external.location : '', status, problems].filter(Boolean).join(', ');
  }

  function sessionTitle(se) {
    const extra = sessionMetaText(se);
    return `${sessionName(se)}${se.start ? `, ${se.start}` : ''}${extra ? ` · ${extra}` : ''}`;
  }

  /* ---------- GPU-composited direct manipulation (zero per-frame re-renders) ---------- */

  let scrollRaf = 0;
  let dragRaf = 0;
  let lastPointerY = 0;
  let lastPointerX = 0;
  let draggingId = null; // Toggled ONCE on drag start & ONCE on drag end to dim origin block.
  let dragOverlayEl;
  let dragTitleEl;
  let dragTimeEl;
  let dragOverlayActive = false;

  // Hover time-snap guide (pure DOM ref transforms, zero Svelte re-renders).
  let hoverGuideEl;
  let hoverTimeEl;
  let hoverColEl = null;
  let hoverColTop = 0;

  function onColHoverMove(event) {
    if (drag || create || tagDrag || event.pointerType !== 'mouse' || event.target !== event.currentTarget) {
      hideHoverGuide();
      return;
    }
    if (!bodyEl || !hoverGuideEl || !hoverTimeEl) return;
    if (hoverColEl !== event.currentTarget) {
      hoverColEl = event.currentTarget;
      hoverColTop = event.currentTarget.getBoundingClientRect().top + bodyEl.scrollTop;
    }
    const rawMin = range.start + (event.clientY + bodyEl.scrollTop - hoverColTop - PAD) / PX;
    const snapped = Math.max(range.start, Math.min(range.end - SNAP, Math.floor(rawMin / SNAP) * SNAP));
    const y = (snapped - range.start) * PX + PAD;
    hoverGuideEl.style.opacity = '1';
    hoverGuideEl.style.transform = `translate3d(0, ${y}px, 0)`;
    hoverTimeEl.textContent = fromMinutes(snapped);
    hoverTimeEl.style.opacity = '1';
    hoverTimeEl.style.transform = `translate3d(0, ${y}px, 0)`;
  }

  function hideHoverGuide() {
    hoverColEl = null;
    hoverColTop = 0;
    if (hoverGuideEl) hoverGuideEl.style.opacity = '0';
    if (hoverTimeEl) hoverTimeEl.style.opacity = '0';
  }

  function quickCompleteSession(event, se) {
    event.stopPropagation();
    const prev = se.status;
    updateSession(se.id, { status: 'done' });
    toast(`«${se.title || 'Lernzeit'}» erledigt`, {
      action: { label: 'Rückgängig', fn: () => updateSession(se.id, { status: prev }) },
    });
  }

  function quickFocusSession(event, se) {
    event.stopPropagation();
    const result = startFocusOn({ kind: 'session', id: se.id });
    toast(result === 'busy' ? 'Gerade läuft eine Pause' : 'Fokus gestartet');
    navigate('/focus');
  }

  function stopAutoScroll() {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
  }

  function stepAutoScroll() {
    scrollRaf = 0;
    if ((!drag && !create) || !bodyEl) return;
    const vr = bodyEl.getBoundingClientRect();
    const delta = autoScrollDelta(lastPointerY, vr.top, vr.bottom);
    if (!delta) return;
    const prev = bodyEl.scrollTop;
    bodyEl.scrollTop += delta;
    if (bodyEl.scrollTop !== prev) {
      if (drag && drag.moved) scheduleDragOverlay(lastPointerX, lastPointerY);
      if (create && create.moved) updateCreatePosition(lastPointerY);
      scrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  }

  function ensureAutoScroll() {
    if (!scrollRaf && (drag || create)) {
      scrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  }

  function paintDragOverlay() {
    dragRaf = 0;
    if (!drag || !drag.moved || !bodyEl || !dragOverlayEl) return;
    const scrollDelta = (bodyEl.scrollTop || 0) - drag.scrollStart;
    const originCol = drag.cols.find((c) => c.key === drag.from.date) || drag.cols[0];
    let targetCol = originCol;
    let startMin = drag.origStart;
    let minutes = drag.minutes;
    let allDay = false;

    if (drag.resize) {
      const pointerMin = range.start + (lastPointerY - (originCol?.top ?? 0) + scrollDelta - PAD) / PX;
      const next = computeResizeSlot({
        edge: drag.resizeEdge,
        origStart: drag.origStart,
        origEnd: drag.origEnd,
        pointerMin,
        rangeStart: range.start,
        rangeEnd: range.end,
        snap: SNAP,
      });
      startMin = next.start;
      minutes = next.minutes;
      drag.preview = { date: drag.from.date, start: fromMinutes(startMin) };
      drag.minutes = minutes;
    } else {
      targetCol = findColumnInSnapshot(drag.cols, lastPointerX) || originCol;
      if (!targetCol) return;
      const inside = lastPointerY >= targetCol.top - 8;
      allDay = !inside;
      startMin = computeMoveSlot({
        pointerY: lastPointerY,
        grabOffset: drag.grab,
        colTop: targetCol.top,
        scrollDelta,
        pad: PAD,
        pxPerMin: PX,
        duration: drag.minutes,
        rangeStart: range.start,
        rangeEnd: range.end,
        snap: SNAP,
      });
      drag.preview = { date: targetCol.key, start: inside ? fromMinutes(startMin) : '' };
    }

    const colX = targetCol.left - drag.bodyLeft + 3;
    const colW = Math.max(48, targetCol.right - targetCol.left - 6);
    const topY = allDay ? 2 : (Math.max(startMin, range.start) - range.start) * PX + PAD;
    const h = allDay ? 28 : Math.max(22, minutes * PX - 2);

    dragOverlayEl.style.setProperty('--c', drag.color);
    dragOverlayEl.style.width = `${colW}px`;
    dragOverlayEl.style.height = `${h}px`;
    dragOverlayEl.style.transform = `translate3d(${colX}px, ${topY}px, 0) scale(1.012)`;
    dragOverlayEl.style.opacity = '1';
    dragOverlayEl.dataset.kind = drag.kind;
    if (dragTitleEl) dragTitleEl.textContent = drag.title;
    if (dragTimeEl) dragTimeEl.textContent = allDay ? 'Ohne Uhrzeit' : `${fromMinutes(startMin)}–${fromMinutes(startMin + minutes)}`;
  }

  function scheduleDragOverlay(clientX, clientY) {
    lastPointerX = clientX;
    lastPointerY = clientY;
    if (!dragRaf) dragRaf = requestAnimationFrame(paintDragOverlay);
  }

  function clearDragOverlay() {
    if (dragRaf) {
      cancelAnimationFrame(dragRaf);
      dragRaf = 0;
    }
    dragOverlayActive = false;
    draggingId = null;
    if (dragOverlayEl) {
      dragOverlayEl.style.opacity = '0';
      dragOverlayEl.style.transform = 'translate3d(-9999px, 0, 0)';
    }
  }

  function startDrag(event, se) {
    if (event.button !== 0 || se.status !== 'planned') return;
    if (event.target.closest?.('.b-quick')) return;
    hideHoverGuide();
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const bodyRect = bodyEl?.getBoundingClientRect();
    const resizeTop = !!event.target.closest?.('.resize-top') && !!se.start;
    const resizeBottom = !!event.target.closest?.('.resize-bottom') && !!se.start;
    const resizeEdge = resizeTop ? 'top' : resizeBottom ? 'bottom' : null;
    const startMin = se.start ? toMinutes(se.start) : null;
    const len = Number(se.minutes) || 30;
    drag = {
      kind: 'session',
      resize: !!resizeEdge,
      resizeEdge,
      origStart: startMin ?? range.start,
      origEnd: (startMin ?? range.start) + len,
      id: se.id,
      title: sessionName(se),
      color: moduleColor(se.moduleId, sessionColor(se)),
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      moved: false,
      grab: se.start ? event.clientY - rect.top : 10,
      scrollStart: bodyEl?.scrollTop || 0,
      bodyLeft: bodyRect?.left || 0,
      cols: snapshotColumns(bodyEl),
      from: { date: se.date, start: se.start || '' },
      preview: { date: se.date, start: se.start || '' },
      minutes: len,
      session: se,
    };
    target.setPointerCapture?.(event.pointerId);
  }

  function startExamDrag(event, ex) {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (!ex.time) {
      tagDown(event, 'exam', ex, ex.date);
      return;
    }
    hideHoverGuide();
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const bodyRect = bodyEl?.getBoundingClientRect();
    const len = Number(ex.durationMinutes) || 60;
    const resizeEdge = event.target.closest?.('.resize-top') ? 'top' : event.target.closest?.('.resize-bottom') ? 'bottom' : null;
    drag = {
      kind: 'exam',
      resize: !!resizeEdge,
      resizeEdge,
      origStart: toMinutes(ex.time) ?? range.start,
      origEnd: (toMinutes(ex.time) ?? range.start) + len,
      id: ex.id,
      title: ex.title || 'Prüfung',
      color: moduleColor(ex.moduleId, 'var(--ev-exam)'),
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      moved: false,
      grab: event.clientY - rect.top,
      scrollStart: bodyEl?.scrollTop || 0,
      bodyLeft: bodyRect?.left || 0,
      cols: snapshotColumns(bodyEl),
      from: { date: ex.date, start: ex.time },
      preview: { date: ex.date, start: ex.time },
      minutes: len,
      exam: ex,
    };
    target.setPointerCapture?.(event.pointerId);
    event.stopPropagation();
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 5) return;
      drag.moved = true;
      draggingId = drag.id;
      dragOverlayActive = true;
    }
    scheduleDragOverlay(event.clientX, event.clientY);
    ensureAutoScroll();
  }

  function endDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    stopAutoScroll();
    const d = drag;
    drag = null;
    clearDragOverlay();
    if (!d.moved) {
      if (d.kind === 'exam') {
        lastPeekAt = Date.now();
        dispatch('peek', { kind: 'exam', id: d.id, x: event.clientX, y: event.clientY });
      } else {
        dispatch('open', { session: d.session, x: event.clientX, y: event.clientY });
      }
      return;
    }
    if (d.kind === 'exam') {
      lastPeekAt = Date.now();
      moveToSlot('exam', d.id, { date: d.preview.date, start: d.preview.start, minutes: d.resize ? d.minutes : null });
      return;
    }
    if (d.resize) {
      moveToSlot('session', d.id, {
        date: d.from.date,
        start: d.preview.start,
        minutes: d.minutes,
      });
      return;
    }
    moveToSlot('session', d.id, { date: d.preview.date, start: d.preview.start });
  }

  function cancelDrag() {
    stopAutoScroll();
    drag = null;
    clearDragOverlay();
  }

  function keyMove(event, se) {
    if (isDeleteKey(event)) {
      event.preventDefault();
      const snapshot = { ...se };
      deleteSession(se.id);
      toast(`${sessionKind(se)} gelöscht`, { action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snapshot) } });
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
  let create = null; // {date, pointerId, y0, colTop, scrollStart, anchorMin, start, end, moved, touch}
  function updateCreatePosition(clientY) {
    if (!create || !bodyEl) return;
    const scrollDelta = (bodyEl.scrollTop || 0) - create.scrollStart;
    const pointerMin = range.start + (clientY - create.colTop + scrollDelta - PAD) / PX;
    const slot = computeCreateSlot({
      anchorMin: create.anchorMin,
      pointerMin,
      rangeStart: range.start,
      rangeEnd: range.end,
      snap: SNAP,
    });
    create = { ...create, moved: true, start: slot.start, end: slot.end };
  }
  function minuteAt(colEl, clientY) {
    const r = colEl.getBoundingClientRect();
    return range.start + (clientY - r.top - PAD) / PX;
  }
  function lessonAt(target, day) {
    const id = target?.closest?.('.block.lesson')?.dataset.lesson;
    return id ? day.lessons.find((l) => l.id === id) || null : null;
  }
  function openLesson(event, lesson, date) {
    const r = event.currentTarget.getBoundingClientRect();
    const keyboard = event.detail === 0;
    dispatch('lesson', { lesson, date, x: keyboard ? r.left + r.width / 2 : event.clientX, y: keyboard ? r.top + 20 : event.clientY });
  }
  function createDown(event, day) {
    // A press on a lesson counts too: dragging draws an entry over it, a click opens it.
    const lesson = lessonAt(event.target, day);
    if (drag || (event.target !== event.currentTarget && !lesson) || event.button > 0) return;
    const r = event.currentTarget.getBoundingClientRect();
    const m = Math.max(range.start, Math.min(range.end - SNAP, Math.floor(minuteAt(event.currentTarget, event.clientY) / SNAP) * SNAP));
    const touch = event.pointerType !== 'mouse';
    create = {
      date: day.key,
      lesson,
      pointerId: event.pointerId,
      y0: event.clientY,
      colTop: r.top,
      scrollStart: bodyEl?.scrollTop || 0,
      anchorMin: m,
      start: m,
      end: Math.min(range.end, m + 60),
      moved: false,
      touch,
    };
    if (!touch) {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  }
  function createMove(event) {
    if (!create || create.touch || event.pointerId !== create.pointerId) return;
    lastPointerY = event.clientY;
    if (!create.moved && Math.abs(event.clientY - create.y0) < 6) return;
    updateCreatePosition(event.clientY);
    ensureAutoScroll();
  }
  function createUp(event) {
    if (!create || event.pointerId !== create.pointerId) return;
    stopAutoScroll();
    const c = create;
    create = null;
    if (c.touch && Math.abs(event.clientY - c.y0) > 10) return; // that was a scroll
    if (c.lesson && !c.moved) {
      dispatch('lesson', { lesson: c.lesson, date: c.date, x: event.clientX, y: event.clientY });
      return;
    }
    if (c.touch && $mobileMode) {
      // Marked on the click that follows; marked now, that click would already hit it.
      tapped = { key: c.date, start: c.start, end: c.end };
      return;
    }
    const minutes = c.moved ? c.end - c.start : 60;
    dispatch('new', { date: c.date, start: fromMinutes(c.start), minutes, x: event.clientX, y: event.clientY });
  }
  // Phone: a tap marks an hour that can be dragged longer, holding draws at once.
  let touchSlot = null; // {key, start, end}
  let tapped = null;
  function markTapped() {
    if (tapped) touchSlot = tapped;
    tapped = null;
  }
  $: if (anchor) touchSlot = null;
  function touchPlace(target) {
    const el = $mobileMode ? target.closest('.col') : null;
    if (!el || target.closest('.block:not(.lesson):not([data-draw])')) return null;
    return { key: el.dataset.day, el };
  }
  function openTouchSlot(slot, at) {
    dispatch('new', { date: slot.key, start: fromMinutes(slot.start), minutes: slot.end - slot.start, ...at });
    touchSlot = null;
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

  onDestroy(() => {
    stopAutoScroll();
    if (dragRaf) cancelAnimationFrame(dragRaf);
    clearTimeout(zoomCommitTimer);
    if (zoomRaf) cancelAnimationFrame(zoomRaf);
    if (wheelBoundEl) wheelBoundEl.removeEventListener('wheel', onGridWheel);
    drag = null;
  });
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
    <div class="gutter head-gutter">
      {#if !weekendHasContent && !single}
        <button
          class="wknd-toggle"
          class:active={$calendarPrefs.weekend}
          type="button"
          title={$calendarPrefs.weekend ? 'Wochenende ausblenden' : 'Wochenende zeigen'}
          aria-pressed={$calendarPrefs.weekend === true}
          on:click={() => calendarPrefs.update((p) => ({ ...p, weekend: !p.weekend }))}
        >
          Sa/So
        </button>
      {/if}
    </div>
    {#each days as day (day.key)}
      <div class="head" class:today={day.isToday} class:past={day.isPast} class:drop={tagDrag?.moving && tagDropKey === day.key} data-day={day.key}>
        {#if !single}
          <button class="date date-btn" type="button" title={`${formatDate(day.key, 'long')} öffnen`} on:click={() => dispatch('day', day.key)}>
            <span class="wd">{weekdayShort(parseDateKey(day.key))}</span>
            <span class="num mono">{Number(day.key.slice(8))}</span>
          </button>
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
            ><Icon name="homework" size={12} /><span class="t">{hw.title}</span>{#if single}<span class="tag-note">fällig</span>{/if}</a>
          {/each}
          {#each day.sessions.filter((s) => !s.start) as se (se.id)}
            <button
              class="tag session"
              class:appointment={isAppointment(se)}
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
              <Icon name={sessionIcon(se)} size={12} /><span class="t">{sessionName(se)}</span>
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
  <div class="body" class:phone={$mobileMode} bind:this={bodyEl} use:touchDraw={{ place: touchPlace, minuteAt, range, slot: touchSlot, change: (next) => ((create = null), (touchSlot = next)), done: openTouchSlot }} bind:clientHeight={bodyHeight} tabindex="0" role="region" aria-label="Wochenraster" on:pointerleave={hideHoverGuide}>
    <div class="gutter hours" style={`height:${height}px`} aria-hidden="true">
      {#each hours as h}
        <span class="hour" class:covered={showsNow && Math.abs(h - nowMinutes) * PX < 13} style={`top:${(h - range.start) * PX + PAD}px`}>{h >= 24 * 60 ? '24:00' : fromMinutes(h)}</span>
      {/each}
      {#if showsNow}<span class="now-time" style={`top:${(nowMinutes - range.start) * PX + PAD}px`}>{fromMinutes(nowMinutes)}</span>{/if}
      <span class="hover-time" bind:this={hoverTimeEl}></span>
    </div>
    <span class="hover-guide" bind:this={hoverGuideEl} aria-hidden="true"></span>
    <div class="drag-overlay" class:active={dragOverlayActive} bind:this={dragOverlayEl} aria-hidden="true">
      <span class="do-title" bind:this={dragTitleEl}></span>
      <span class="do-time mono" bind:this={dragTimeEl}></span>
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
        on:pointermove={(e) => { createMove(e); onColHoverMove(e); }}
        on:pointerup={createUp}
        on:click|self={markTapped}
        on:pointercancel={() => (create = null)}
        on:keydown={(e) => createKey(e, day)}
      >
        {#if touchSlot?.key === day.key}
          <TouchSlot
            day={day.key}
            start={touchSlot.start}
            end={touchSlot.end}
            top={(touchSlot.start - range.start) * PX + PAD}
            height={Math.max(30, (touchSlot.end - touchSlot.start) * PX - 2)}
            on:click={(e) => openTouchSlot(touchSlot, { x: e.clientX, y: e.clientY })}
          />
        {/if}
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
        {#each blocksByDay.get(day.key) || [] as b (b.kind + b.id)}
          {#if b.kind === 'lesson'}
            <button class="block lesson" type="button" data-lesson={b.item.id} style={blockStyle(b, PX)} on:click={(e) => e.detail === 0 && openLesson(e, b.item, day.key)} title={`Lektion: ${b.title} ${timeRange(b)}${b.sub ? ` · ${b.sub}` : ''}`}>
              <span class="b-title"><i class="b-dot" aria-hidden="true"></i><span class="bt">{b.title}</span></span>
              <span class="b-time mono">{timeRange(b)}{#if single && b.sub}{` · ${b.sub}`}{/if}</span>
              {#if !single && b.sub && (b.end - b.start) * PX >= 50}<span class="b-time b-room">{b.sub}</span>{/if}
            </button>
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
              class:origin-dimmed={draggingId === b.id}
              href={`#/exams?id=${b.id}`}
              style={blockStyle(b, PX)}
              title={peekable ? `Prüfung: ${b.title} ${timeRange(b)} · ziehen, um Zeit oder Tag zu ändern` : `Prüfung: ${b.title} ${timeRange(b)}`}
              on:pointerdown={(e) => (peekable ? startExamDrag(e, b.item) : null)}
              on:pointermove={moveDrag}
              on:pointerup={endDrag}
              on:pointercancel={cancelDrag}
              on:click={(e) => tagClick(e, 'exam', b.item)}
              on:keydown={(e) => tagKey(e, 'exam', b.item, day.key)}
              draggable="false"
            >
              {#if peekable}<span class="resize resize-top" aria-hidden="true"></span>{/if}
              <span class="b-title"><Icon name="exams" size={12} /><span class="bt">{b.title}</span></span>
              <span class="b-time mono">Prüfung · {timeRange(b)}</span>
              {#if peekable}<span class="resize resize-bottom" aria-hidden="true"></span>{/if}
            </a>
          {:else}
            <button
              class="block session"
              class:short={(b.end - b.start) * PX < 36}
              class:done={b.item.status !== 'planned'}
              class:origin-dimmed={draggingId === b.id}
              class:conflict={(conflictsBySession.get(b.item.id) || []).length > 0}
              type="button"
              style={blockStyle(b, PX)}
              title={sessionTitle(b.item)}
              aria-describedby="planner-keys"
              on:click={(e) => b.item.status !== 'planned' && dispatch('open', { session: b.item, x: e.clientX, y: e.clientY })}
              on:pointerdown={(e) => startDrag(e, b.item)}
              on:pointermove={moveDrag}
              on:pointerup={endDrag}
              on:pointercancel={cancelDrag}
              on:keydown={(e) => keyMove(e, b.item)}
            >
              {#if b.item.status === 'planned'}<span class="resize resize-top" aria-hidden="true" title="Ziehen ändert den Beginn"></span>{/if}
              <span class="b-title"><i class="b-dot" aria-hidden="true"></i><span class="bt">{b.title}</span></span>
              <span class="b-time mono">{timeRange(b)}</span>
              {#if b.item.status === 'planned' && !isAppointment(b.item) && (b.end - b.start) * PX >= 44}
                <span class="b-quick" role="group" aria-label="Schnellaktionen">
                  <span
                    class="bq-btn"
                    role="button"
                    tabindex="-1"
                    title="Erledigt"
                    on:pointerdown|stopPropagation
                    on:click={(e) => quickCompleteSession(e, b.item)}
                  ><Icon name="check" size={11} /></span>
                  <span
                    class="bq-btn"
                    role="button"
                    tabindex="-1"
                    title="Fokus starten"
                    on:pointerdown|stopPropagation
                    on:click={(e) => quickFocusSession(e, b.item)}
                  ><Icon name="play" size={10} /></span>
                </span>
              {/if}
              <span class="sr-only">, {sessionMetaText(b.item)}</span>
              {#if b.item.status === 'planned'}<span class="resize resize-bottom" aria-hidden="true" title="Ziehen ändert die Dauer"></span>{/if}
            </button>
          {/if}
        {/each}
        {#if day.isToday && nowMinutes >= range.start && nowMinutes <= range.end}
          <span class="now" style={`top:${(nowMinutes - range.start) * PX + PAD}px`} aria-hidden="true"></span>
        {/if}
      </div>
    {/each}
  </div>
  <p class="sr-only" id="planner-keys">
    Ziehen verschiebt eine Lernzeit · oberen oder unteren Rand ziehen ändert Beginn oder Dauer · Alt + Pfeile verschiebt, Alt + Umschalt + Pfeile ändert die Länge · Ziehen auf einer freien Stelle plant neu.
  </p>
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
                <a class="wl-item due" href={`#/homework?id=${it.item.id}`} on:click={(e) => peekable && (e.preventDefault(), dispatch('peek', { kind: 'homework', id: it.item.id, x: e.clientX, y: e.clientY }))}><span class="wl-due-tag">fällig</span><span class="wl-t">{it.item.title}</span><span class="wl-k">Hausaufgabe</span></a>
              {:else if it.kind === 'session'}
                <button class="wl-item session" class:appointment={isAppointment(it.item)} class:done={it.item.status !== 'planned'} type="button" on:click={() => dispatch('open', it.item)}>
                  <span class="mono">{it.item.start || (isAppointment(it.item) ? 'ganztags' : 'offen')}</span><span class="wl-t">{sessionName(it.item)}</span><span class="wl-k">{isAppointment(it.item) ? 'Termin' : formatMinutes(it.item.minutes)}</span>
                </button>
              {:else}
                <button class="wl-item lesson" type="button" on:click={(e) => openLesson(e, it.item, day.key)} style={`--c:${colorOf(colors, it.item.moduleId, 'var(--rule-strong)')}`}><span class="mono">{it.item.start}</span><span class="wl-t">{lessonLabelFor($appState, it.item)}</span></button>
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
    grid-template-columns: 52px repeat(var(--cols), minmax(0, 1fr));
  }
  .heads {
    position: sticky;
    top: 0;
    z-index: 3;
    background: var(--frame);
    border-bottom: 1px solid var(--rule);
  }
  .head-gutter {
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 8px;
  }
  .wknd-toggle {
    padding: 2px 5px;
    border: 1px solid transparent;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 0.625rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out), border-color 120ms var(--ease-out);
  }
  .wknd-toggle.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  @media (hover: hover) and (pointer: fine) {
    .wknd-toggle:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 8px 6px;
    min-width: 0;
    border-left: 1px solid var(--rule-soft);
  }
  .head.past .wd,
  .head.past .num {
    color: var(--ink-3);
  }
  .date {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
  }
  .date-btn {
    padding: 2px 6px 2px 2px;
    margin: -2px 0 -2px -2px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition: background-color 120ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .date-btn:hover {
      background: var(--surface-2);
    }
  }
  .date-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .wd {
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--ink-3);
  }
  .num {
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .head.today .num {
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }
  .load {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
  }
  .load-bar {
    flex: 0 1 24px;
    min-width: 12px;
    height: 3px;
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
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .load,
  .free-label {
    font-size: 0.6875rem;
    color: var(--ink-3);
    line-height: 1.25;
  }
  .free-label {
    color: var(--ok);
    font-weight: 500;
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
    border: 1px solid color-mix(in srgb, var(--ev-homework) 42%, transparent);
  }
  .tag.session {
    background: var(--ev-session-bg);
    touch-action: none;
  }
  .tag.session.appointment {
    background: color-mix(in srgb, var(--ev-event) 14%, var(--surface));
  }
  .tag.external {
    background: color-mix(in srgb, var(--c, var(--ink-3)) 18%, var(--surface, #fff));
    color: var(--ink-2);
    box-shadow: inset 3px 0 0 var(--c, var(--ink-3));
  }
  @media (hover: hover) and (pointer: fine) {
    .tag:hover {
      filter: brightness(0.97);
    }
  }
  .tag.done,
  .block.done {
    background: var(--surface-2);
    border: 1px solid var(--rule);
    color: var(--ink-3);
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
  .hour,
  .now-time {
    position: absolute;
    right: 8px;
    transform: translateY(-50%);
    font-size: 0.6875rem;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--ink-3);
  }
  .hour.covered {
    visibility: hidden;
  }
  .now-time {
    color: var(--danger);
    font-weight: 600;
  }
  .hover-time {
    position: absolute;
    top: 0;
    right: 6px;
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 0.625rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    margin-top: -8px;
    opacity: 0;
    pointer-events: none;
    z-index: 6;
    transition: opacity 80ms var(--ease-out);
  }
  .hover-guide {
    position: absolute;
    top: 0;
    left: 52px;
    right: 0;
    height: 1px;
    background: color-mix(in srgb, var(--accent) 45%, transparent);
    opacity: 0;
    pointer-events: none;
    z-index: 4;
    transition: opacity 80ms var(--ease-out);
  }
  .drag-overlay {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 4px 8px;
    border-radius: 7px;
    border: 1.5px solid var(--c, var(--accent));
    background: color-mix(in srgb, var(--c, var(--accent)) 18%, var(--surface));
    box-shadow: var(--shadow-3);
    color: var(--ink);
    font-size: 0.72rem;
    line-height: 1.25;
    pointer-events: none;
    opacity: 0;
    transform: translate3d(-9999px, 0, 0);
    will-change: transform;
  }
  .do-title {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .do-time {
    font-size: 0.66rem;
    font-weight: 600;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .col {
    position: relative;
    border-left: 1px solid var(--rule-soft);
    cursor: cell;
    contain: layout style;
  }
  .col.today {
    background: color-mix(in srgb, var(--accent) 3%, transparent);
  }
  .col.free {
    background: repeating-linear-gradient(135deg, transparent 0 8px, var(--surface-2) 8px 9px);
  }
  .line {
    position: absolute;
    left: 0;
    right: 0;
    border-top: 1px solid var(--rule-soft);
    pointer-events: none;
  }
  .line.half {
    border-top: 1px dashed var(--rule-soft);
    opacity: 0.6;
  }
  .block {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 4px 7px;
    border-radius: 7px;
    overflow: hidden;
    font: inherit;
    font-size: 0.72rem;
    line-height: 1.25;
    text-align: left;
    color: var(--ink);
    text-decoration: none;
    transition: border-color 120ms var(--ease-out), background-color 120ms var(--ease-out), opacity 120ms var(--ease-out);
  }
  .b-dot {
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: 50%;
    background: var(--c);
  }
  .block.done .b-dot {
    background: var(--ink-3);
  }
  .block.lesson {
    left: 2px;
    width: calc(100% - 4px);
    border: 1px solid color-mix(in srgb, var(--c) 16%, transparent);
    background: color-mix(in srgb, var(--c) 7%, var(--frame));
    color: var(--ink-2);
    border-radius: 6px;
    cursor: pointer;
  }
  @media (hover: hover) and (pointer: fine) {
    .block.lesson:hover {
      background: color-mix(in srgb, var(--c) 13%, var(--frame));
    }
  }
  .block.lesson .b-title {
    font-weight: 500;
  }
  .block.external {
    z-index: 1;
    border: 1px solid var(--rule);
    cursor: pointer;
    color: var(--ink-2);
    background: color-mix(in srgb, var(--c, var(--ink-3)) 18%, var(--surface, #fff));
    box-shadow: inset 3px 0 0 var(--c, var(--ink-3));
  }
  .block.external.readonly {
    cursor: default;
    background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--ink-3) 10%, transparent) 0 6px, transparent 6px 12px);
  }
  .block.external .b-title {
    font-weight: 600;
    color: var(--ink);
  }
  /* Exams stand out: stronger tint and a crisp full border in the subject colour. */
  .block.exam {
    z-index: 2;
    border: 1.5px solid color-mix(in srgb, var(--c) 72%, transparent);
    background: color-mix(in srgb, var(--c) 18%, var(--surface));
    cursor: grab;
    touch-action: none;
  }
  .block.exam .b-title :global(svg) {
    color: var(--c);
  }
  .body.phone {
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .block.ghost {
    left: 3px;
    right: 3px;
    z-index: 5;
    border: 1px dashed color-mix(in srgb, var(--accent) 60%, transparent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    color: var(--accent-strong);
    pointer-events: none;
  }
  .block.session {
    z-index: 3;
    border: 1px solid color-mix(in srgb, var(--c) 32%, transparent);
    background: color-mix(in srgb, var(--c) 12%, var(--surface));
    cursor: grab;
    touch-action: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .block.session:hover {
      border-color: color-mix(in srgb, var(--c) 58%, transparent);
      background: color-mix(in srgb, var(--c) 16%, var(--surface));
    }
    .block.exam:hover {
      border-color: var(--c);
      background: color-mix(in srgb, var(--c) 22%, var(--surface));
    }
  }
  .block.origin-dimmed {
    opacity: 0.25;
  }
  .block.session.conflict {
    border-color: var(--warn);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--warn) 35%, transparent);
  }
  .b-quick {
    position: absolute;
    top: 3px;
    right: 3px;
    display: inline-flex;
    gap: 2px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 110ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .block.session:hover .b-quick,
    .block.session:focus-within .b-quick {
      opacity: 1;
      pointer-events: auto;
    }
  }
  .bq-btn {
    display: inline-grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    border: 1px solid var(--rule);
    color: var(--ink-2);
    cursor: pointer;
    transition: background-color 100ms var(--ease-out), color 100ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .bq-btn:hover {
      background: var(--surface);
      color: var(--ink);
    }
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
    height: 7px;
    cursor: ns-resize;
    z-index: 3;
  }
  .resize-top {
    top: 0;
  }
  .resize-bottom {
    bottom: 0;
  }
  .resize::after {
    content: '';
    position: absolute;
    left: 50%;
    width: 18px;
    height: 3px;
    margin-left: -9px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--c) 65%, transparent);
    opacity: 0;
    transition: opacity 120ms var(--ease-out);
  }
  .resize-top::after {
    top: 2px;
  }
  .resize-bottom::after {
    bottom: 2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .block.session:hover .resize::after,
    .block.exam:hover .resize::after {
      opacity: 1;
    }
  }
  .block.session:focus-visible,
  .block.exam:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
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
  /* Day view: one wide column, more room for each entry. */
  .single .head {
    padding: 8px 12px;
  }
  .single .block {
    padding: 6px 10px;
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
    cursor: pointer;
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
  .wl-due-tag {
    color: var(--ev-homework);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .wl-item.due .wl-k {
    color: var(--ev-homework);
  }
  .wl-item.session {
    background: var(--ev-session-bg);
    --wl-bar: var(--ev-session);
    font-weight: 600;
    cursor: pointer;
  }
  .wl-item.session.appointment {
    background: color-mix(in srgb, var(--ev-event) 14%, var(--surface));
    --wl-bar: var(--ev-event);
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
