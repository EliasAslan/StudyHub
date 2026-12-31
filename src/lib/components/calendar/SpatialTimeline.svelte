<script>
  /**
   * Spatial Calendar — Infinite-Tape Week & Day Timeline.
   * - Week mode: continuous horizontal infinite tape of day columns (9-day seamless
   *   ribbon: 1 before + 7 visible + 1 after) so you can scroll horizontally at your
   *   own tempo across weeks and month boundaries, gently snapping to the nearest
   *   day column grid line on settle.
   * - The study day or, with «24 h», the whole day, scrolled with the normal wheel. Ctrl/Cmd + wheel or a
   *   pinch changes the hour height around the pointer (see zoomBy).
   * - Full mouse interaction matrix: single-click QuickAdd, drag-create (up or down),
   *   double-click full dialog, right-click context menus, middle-click quick actions,
   *   interactive ghost drag/resize, and editable Google Calendar drag/resize.
   */
  import { createEventDispatcher, onMount, onDestroy, tick } from 'svelte';
  import { sessionName, sessionColor, sessionCategory, sessionKind, isAppointment } from '../../data/appointments.js';
  import { appState, updateSession, deleteSession, createSession, restoreEntity, toggleHomework } from '../../stores/app.js';
  import { planningState } from '../../stores/planning.js';
  import { now as clockNow } from '../../stores/clock.js';
  import { calendarPrefs } from '../../stores/viewPrefs.js';
  import { toast } from '../../stores/toast.js';
  import { navigate, modulePath } from '../../router.js';
  import { openContextMenu } from '../../stores/contextMenu.js';
  import { startFocusOn } from '../../services/focusStart.js';
  import { moveToSlot } from '../../services/calendarMoves.js';
  import { updateExternalEvent } from '../../services/calendarSync/index.js';
  import {
    toMinutes,
    fromMinutes,
    formatMinutes,
    dayLoad,
    hourRange,
    freeDayFor,
    sessionConflictMap,
  } from '../../data/planning.js';
  import { dayBlocks, dayModel } from '../../data/dayBlocks.js';
  import { weekdayShort, parseDateKey, formatDate, todayKey, addDays, startOfWeek, dateKey } from '../../data/dates.js';
  import { moduleColorMap, moduleColor as colorOf } from '../../data/moduleColors.js';
  import { openExternalEvent } from '../../stores/externalEvent.js';
  import {
    computeResizeSlot,
    computeCreateSlot,
    computeMoveSlot,
    autoScrollDelta,
    snapshotColumns,
    findColumnInSnapshot,
  } from './calendarDrag.js';
  import { DEFAULT_HOUR_HEIGHT, MAX_HOUR_HEIGHT, MIN_HOUR_HEIGHT, nextHourHeight } from './spatialCalendar.js';
  import { computeZoomAnchor, computeAnchoredScrollTop } from './calendarZoom.js';
  import { createTapeScroller, isDiscreteMouseWheel, normalizeWheelDelta } from './wheelPhysics.js';
  import { isDeleteKey } from '../../actions/deleteKey.js';
  import { spawnCompletionBurst, hapticTap, hapticSuccess } from '../../services/vfx.js';
  import Icon from '../Icon.svelte';

  export let anchor = todayKey();
  /** 'week' | 'day' */
  export let mode = 'week';
  /** In Week mode, the first visible day (can be ANY day as you scroll the infinite tape!). */
  export let weekStart = '';
  export let categories = { lessons: true, exams: true, homework: true, sessions: true, external: true };
  export let ghost = null;
  export let hourHeight = DEFAULT_HOUR_HEIGHT;
  /** Read by the parent (bind:) for its zoom buttons: pixels per hour now and at least. */
  export let shownHourHeight = DEFAULT_HOUR_HEIGHT;
  export let minHourHeight = MIN_HOUR_HEIGHT;
  /** Time of day at the upper edge (minutes); null opens at the start of the study day. */
  export let initialTopMinute = null;

  const dispatch = createEventDispatcher();
  const SNAP = 15;
  const PAD = 12;
  const DAY = 24 * 60;

  let scrollEl;
  let viewHeight = 0;
  let bodyEl;
  let headStripEl;
  let alldayStripEl;
  let colsStripEl;
  let dragOverlayEl;
  let dragTitleEl;
  let dragTimeEl;
  let createOverlayEl;
  let createTimeEl;
  let hoverGuideEl;
  let hoverTimeEl;

  let drag = null;
  let create = null;
  let ghostDrag = null;
  let draggingId = null;
  /** Day that a drop into the all-day row (or a due date) would land on. */
  let dropDay = '';
  let lastPointerX = 0;
  let lastPointerY = 0;
  let scrollRaf = 0;
  let dragRaf = 0;
  let lastDragEndedAt = 0;

  // Infinite-tape horizontal pan state (Week mode: zero-flicker shared TapeScroller)
  let tapeTouch = null;
  let cachedColW = 120;
  let verticalLockUntil = 0;
  let tapeResizeObs = null;
  let tapeScroller = null;
  let localTapeStart = '';

  // «24 h» shows the whole day, otherwise the study day (same choice as in the classic
  // calendar). The study day always fills the height, so nothing is left empty below it.
  $: fullDay = $calendarPrefs.fullDay === true;
  $: studyRange = hourRange($planningState.settings, [
    ...(single ? days : days.slice(1, -1)).flatMap((d) => dayBlocks(d, $planningState, categories)),
    ...ghostBlock(ghost, visibleKeys),
  ]);
  $: range = fullDay ? { start: 0, end: DAY } : studyRange;
  $: fitHeight = fullDay || !viewHeight ? 0 : Math.min(MAX_HOUR_HEIGHT, (viewHeight - PAD * 2) / ((range.end - range.start) / 60));
  $: shownHourHeight = Math.max(hourHeight, fitHeight);
  $: minHourHeight = Math.max(MIN_HOUR_HEIGHT, fitHeight);
  $: PX = shownHourHeight / 60;
  $: keepTimeInView(range, PX, fullDay);
  $: nowDate = new Date($clockNow);
  $: today = todayKey(nowDate);
  $: nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  $: single = mode === 'day';
  $: nowShown = visibleKeys.includes(today) && nowMinutes >= range.start && nowMinutes <= range.end;

  // Effective start date of the 7-day visible window in Week mode
  $: propWeekStart = weekStart || dateKey(startOfWeek(parseDateKey(anchor) || nowDate));
  $: if (propWeekStart && propWeekStart !== localTapeStart) {
    localTapeStart = propWeekStart;
  }
  $: effectiveWeekStart = localTapeStart || propWeekStart;

  // Build day models: in Week mode render a 9-day infinite tape (1 before + 7 visible + 1 after)
  $: visibleKeys = single
    ? [anchor]
    : Array.from({ length: 7 }, (_, i) => addDays(effectiveWeekStart, i));

  $: renderKeys = single
    ? [anchor]
    : Array.from({ length: 9 }, (_, i) => addDays(effectiveWeekStart, i - 1));

  $: days = renderKeys.map((k) => dayModel(k, $planningState));
  $: modules = new Map(($appState.modules || []).map((m) => [m.id, m]));
  $: colors = moduleColorMap($appState.modules || []);
  $: conflictsBySession = sessionConflictMap($planningState, $planningState.sessions || []);

  $: totalHeight = (range.end - range.start) * PX + PAD * 2;
  $: hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);

  // Day view companion summary
  $: activeDay = single ? days[0] || null : null;
  $: activeDayLoad = single ? dayLoad($planningState, anchor, nowDate) : null;
  $: activeDayFree = single ? freeDayFor($planningState.settings, anchor) : null;
  $: activeDayHomework = single ? ($appState.homework || []).filter((h) => h.dueDate === anchor) : [];
  $: activeDayExams = single ? ($appState.exams || []).filter((e) => e.date === anchor) : [];

  // The row above the hours stays low: three entries per day, the rest on demand.
  const ALLDAY_SHOWN = 3;
  let allDayOpen = false;
  function allDayItems(d, cats, state) {
    return [
      ...(cats.external !== false ? state.externalAllDay?.[d.key] || [] : []).map((item, i) => ({ kind: 'external', id: `x-${i}`, title: item.title || 'Termin', item })),
      ...untimedExams(d).map((item) => ({ kind: 'exam', id: `e-${item.id}`, title: item.title, item })),
      ...untimedSessions(d.key, cats, state).map((item) => ({ kind: 'session', id: `s-${item.id}`, title: sessionName(item), item })),
      ...(cats.homework !== false ? d.due : []).map((item) => ({ kind: 'homework', id: `h-${item.id}`, title: item.title, item })),
    ];
  }
  $: allDayMost = Math.max(0, ...days.map((d) => allDayItems(d, categories, $planningState).length));
  $: if (allDayMost <= ALLDAY_SHOWN) allDayOpen = false;

  $: hasAllDayRow = days.some((d) => {
    if (d.freeDay) return true;
    if (categories.homework !== false && d.due?.length) return true;
    if (categories.exams !== false && untimedExams(d).length) return true;
    if (categories.external !== false && ($planningState.externalAllDay?.[d.key] || []).length) return true;
    if (untimedSessions(d.key, categories, $planningState).length) return true;
    return false;
  });

  /** Time of day at the upper edge; stays right when the hours or their height change. */
  export function getTopMinute() {
    return range.start + (scrollEl?.scrollTop ?? 0) / PX;
  }

  /** Pixels per hour on screen, which may be more than chosen to fill the height. */
  export function getHourHeight() {
    return shownHourHeight;
  }

  function scrollToMinute(minute) {
    if (scrollEl) scrollEl.scrollTop = Math.max(0, (minute - range.start) * PX);
  }

  /** A new entry being typed may lie outside the study day. */
  function ghostBlock(g, keys) {
    const start = g && keys.includes(g.date) ? toMinutes(g.start) : null;
    return start == null ? [] : [{ start, end: start + (Number(g.minutes) || 60) }];
  }

  // The hours change with «24 h», the week or an early entry: keep the time on screen.
  // Someone at the very top of the study day stays there and sees what came in earlier.
  let shown = null;
  function keepTimeInView(next, px, full) {
    const before = shown;
    shown = { start: next.start, end: next.end, px, full };
    if (!before || !scrollEl || (before.start === next.start && before.end === next.end)) return;
    const top = scrollEl.scrollTop;
    const minute = before.full === full && top <= 2 ? next.start : before.start + top / before.px;
    tick().then(() => scrollToMinute(minute));
  }

  /* ---------- Ctrl/Cmd + wheel and pinch: hour height around the pointer ---------- */
  let zoomRun = null; // { anchorMin, cursorY, height, at }
  let zoomRaf = 0;

  /**
   * Change the hour height by `factor`, keeping the time under the pointer in
   * place. Returns the new height, or null when the limit is already reached.
   */
  export function zoomBy(factor, clientY = null) {
    if (!scrollEl) return null;
    if (drag || create || ghostDrag) return shownHourHeight;
    const box = scrollEl.getBoundingClientRect();
    const cursorY = clientY == null ? box.height / 2 : Math.max(0, Math.min(box.height, clientY - box.top));
    const nowTs = performance.now();
    if (!zoomRun || nowTs - zoomRun.at > 260 || Math.abs(zoomRun.cursorY - cursorY) > 4) {
      zoomRun = {
        anchorMin: computeZoomAnchor({ scrollTop: scrollEl.scrollTop, cursorY, pad: PAD, oldPxPerMin: PX, rangeStart: range.start }),
        cursorY,
        height: shownHourHeight,
        at: nowTs,
      };
    }
    zoomRun.at = nowTs;
    const next = Math.max(fitHeight, nextHourHeight(zoomRun.height, factor));
    if (next === zoomRun.height) return null;
    zoomRun.height = next;
    hideHoverGuide();
    if (!zoomRaf) zoomRaf = requestAnimationFrame(applyZoom);
    return next;
  }

  async function applyZoom() {
    zoomRaf = 0;
    if (!zoomRun) return;
    const { anchorMin, cursorY, height } = zoomRun;
    dispatch('hourHeight', height);
    await tick();
    if (scrollEl) scrollEl.scrollTop = computeAnchoredScrollTop({ anchorMin, rangeStart: range.start, newPxPerMin: height / 60, pad: PAD, cursorY });
  }

  function applyTapeTransform(px) {
    const val = `translate3d(${px}px, 0, 0)`;
    for (const el of [headStripEl, alldayStripEl, colsStripEl]) {
      if (!el) continue;
      el.style.transition = 'none';
      el.style.transform = val;
    }
  }

  function updateCachedColW() {
    const w = colsStripEl?.parentElement?.clientWidth;
    if (w && w > 0) cachedColW = Math.max(60, w / 7);
  }

  function onTimelineWheel(event) {
    // Only handle horizontal scrolling on the Week infinite tape!
    // Ctrl/Cmd + wheel belongs to CalendarWorkspace zoom; vertical scroll is 100% native!
    if (single || event.ctrlKey || event.metaKey || !tapeScroller) return;
    const nowTs = Date.now();
    const isShiftHorizontal = event.shiftKey && Math.abs(event.deltaY || event.deltaX) >= 2;
    if (!isShiftHorizontal) {
      // Lock out horizontal jitter while user is actively scrolling vertically on trackpad
      if (Math.abs(event.deltaY) >= 4 && Math.abs(event.deltaY) > Math.abs(event.deltaX) * 1.4) {
        verticalLockUntil = nowTs + 160;
        return;
      }
      if (nowTs < verticalLockUntil) return;
    }
    const isTrackpadHorizontal = Math.abs(event.deltaX) >= 2.5 && Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.35;
    if (!isShiftHorizontal && !isTrackpadHorizontal) return;

    event.preventDefault();
    event.stopPropagation();
    hideHoverGuide();

    const rawDelta = isShiftHorizontal
      ? (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY)
      : event.deltaX;

    if (isShiftHorizontal || isDiscreteMouseWheel(event, rawDelta)) {
      // Discrete mouse wheel (Shift+wheel or horizontal tilt wheel): crisp 1-day glide per notch!
      tapeScroller.scrollDiscrete(rawDelta > 0 ? 1 : -1);
      return;
    }

    // Continuous 2-finger trackpad swipe: 1:1 finger tracking, then gentle snap to nearest day column
    const deltaPx = normalizeWheelDelta(event, rawDelta);
    tapeScroller.scrollContinuous(deltaPx, { autoSettle: true, settleDelayMs: 110 });
  }

  function onTapeTouchDown(event) {
    if (single || event.pointerType !== 'touch' || !tapeScroller) return;
    tapeTouch = { id: event.pointerId, x0: event.clientX, y0: event.clientY, lastX: event.clientX, locked: false };
  }
  function onTapeTouchMove(event) {
    if (!tapeTouch || event.pointerId !== tapeTouch.id || !tapeScroller) return;
    const dx = event.clientX - tapeTouch.x0;
    const dy = event.clientY - tapeTouch.y0;
    if (!tapeTouch.locked) {
      if (Math.abs(dy) > 14 && Math.abs(dy) >= Math.abs(dx)) { tapeTouch = null; return; }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) tapeTouch.locked = true;
      else return;
    }
    const step = event.clientX - tapeTouch.lastX;
    tapeTouch.lastX = event.clientX;
    // Finger moving right (step > 0) scrolls backward (-step)
    tapeScroller.scrollContinuous(-step, { autoSettle: false });
  }
  function onTapeTouchUp(event) {
    if (!tapeTouch || event.pointerId !== tapeTouch.id) return;
    const wasLocked = tapeTouch.locked;
    tapeTouch = null;
    if (wasLocked) tapeScroller?.settle();
  }

  let mainEl;
  onMount(() => {
    tapeScroller = createTapeScroller({
      getStepSize: () => cachedColW,
      onShift: async (steps) => {
        const nextStart = addDays(effectiveWeekStart, steps);
        localTapeStart = nextStart;
        dispatch('tapeShift', { weekStart: nextStart, deltaDays: steps });
        await tick();
      },
      applyTransform: applyTapeTransform,
      onTickHaptic: hapticTap,
    });
    if (mainEl) mainEl.addEventListener('wheel', onTimelineWheel, { passive: false });
    updateCachedColW();
    if (typeof ResizeObserver !== 'undefined' && colsStripEl?.parentElement) {
      tapeResizeObs = new ResizeObserver(updateCachedColW);
      tapeResizeObs.observe(colsStripEl.parentElement);
    }
    if (!scrollEl) return;
    viewHeight = scrollEl.clientHeight;
    const startPref = toMinutes($planningState.settings?.dayStartsAt) ?? 480;
    const minute = Number.isFinite(initialTopMinute) ? initialTopMinute : fullDay ? startPref - 30 : range.start;
    tick().then(() => scrollToMinute(minute));
  });

  onDestroy(() => {
    if (mainEl) mainEl.removeEventListener('wheel', onTimelineWheel);
    tapeResizeObs?.disconnect();
    tapeScroller?.destroy();
    cleanupDragListeners();
    cleanupCreateListeners();
    cleanupGhostListeners();
    stopAutoScroll();
    if (dragRaf) cancelAnimationFrame(dragRaf);
    if (zoomRaf) cancelAnimationFrame(zoomRaf);
    if (drag?.moved && typeof document !== 'undefined') document.body.style.cursor = '';
  });

  function blockColor(b) {
    if (b.kind === 'lesson') return colorOf(colors, b.item.moduleId, 'var(--ink-3)');
    if (b.kind === 'exam') return 'var(--ev-exam)';
    if (b.kind === 'external') return b.item.color || 'var(--sys-blue)';
    return sessionColor(b.item);
  }

  function hasOverlay(blocks, lessonBlock) {
    return blocks.some((other) => other.kind !== 'lesson' && other.start < lessonBlock.end && other.end > lessonBlock.start);
  }

  function blockStyle(b, px, range, overlaid = false) {
    const top = (Math.max(b.start, range.start) - range.start) * px + PAD;
    const h = Math.max(22, (Math.min(b.end, range.end) - Math.max(b.start, range.start)) * px - 2);
    const c = blockColor(b);
    if (b.kind === 'lesson') {
      if (overlaid) {
        const w = single ? 'calc(46% - 4px)' : '34px';
        return `top:${top}px;height:${h}px;left:2px;right:auto;width:${w};--c:${c};`;
      }
      return `top:${top}px;height:${h}px;--c:${c};`;
    }
    if (b.onLesson) {
      if (single) {
        const from = 48;
        const w = (100 - from) / b.lanes;
        return `top:${top}px;height:${h}px;left:calc(${from + b.lane * w}% + 2px);width:calc(${w}% - 4px);--c:${c};`;
      }
      const w = 100 / b.lanes;
      return `top:${top}px;height:${h}px;left:calc(38px + (100% - 40px) * ${b.lane * w / 100});width:calc((100% - 40px) * ${w / 100} - 2px);--c:${c};`;
    }
    const w = 100 / b.lanes;
    return `top:${top}px;height:${h}px;left:calc(${b.lane * w}% + 3px);width:calc(${w}% - 6px);--c:${c};`;
  }

  function untimedSessions(dayKey, cats, state) {
    return (state.sessions || []).filter((s) => s.date === dayKey && !s.start && s.status !== 'skipped' && cats[sessionCategory(s)] !== false);
  }

  /** Tests without a time still need a place in the week. */
  function untimedExams(day) {
    if (categories.exams === false) return [];
    return (day.exams || []).filter((e) => toMinutes(e.time) == null);
  }

  /** What the pointer can do with a block; cursor, handles and drag all use it. */
  function canMove(b) {
    return b.kind === 'session' || b.kind === 'exam' || (b.kind === 'external' && !!b.item?.editable);
  }

  function columns() {
    return snapshotColumns(bodyEl, { selector: '.day-col:not(.buffer-col)', key: 'dayKey' });
  }

  function moduleCode(id) {
    return modules.get(id)?.code || '';
  }

  function shortMonthBadge(key) {
    const d = parseDateKey(key);
    if (!d) return '';
    return new Intl.DateTimeFormat('de-CH', { month: 'short' }).format(d).replace('.', '');
  }

  function onHeaderClick(event, dayKey) {
    if (single) return;
    const colEl = bodyEl?.querySelector(`.day-col[data-day-key="${dayKey}"]`);
    dispatch('openDay', {
      key: dayKey,
      rect: colEl?.getBoundingClientRect?.() || event.currentTarget.getBoundingClientRect(),
      topMinute: getTopMinute(),
    });
  }

  function onBlockClick(event, b, dayKey) {
    event.stopPropagation();
    if (Date.now() - lastDragEndedAt < 180) return;
    if (b.kind === 'session') {
      dispatch('openSession', { session: b.item, x: event.clientX, y: event.clientY });
    } else if (b.kind === 'exam') {
      dispatch('peek', { kind: 'exam', id: b.item.id, x: event.clientX, y: event.clientY });
    } else if (b.kind === 'external') {
      openExternalEvent(b.item);
    } else if (b.kind === 'lesson') {
      dispatch('lesson', { lesson: b.item, date: dayKey, x: event.clientX, y: event.clientY });
    }
  }

  function onBlockDblClick(event, b) {
    event.stopPropagation();
    if (b.kind === 'session') dispatch('editSession', b.item);
    else if (b.kind === 'exam') dispatch('editExam', b.item);
    else if (b.kind === 'external') openExternalEvent(b.item);
  }

  function onBlockAuxClick(event, b) {
    if (event.button !== 1) return;
    event.preventDefault();
    event.stopPropagation();
    if (b.kind === 'session') {
      if (!isAppointment(b.item)) quickCompleteSession(event, b.item);
    } else if (b.kind === 'exam') {
      navigate(`/exams?id=${b.item.id}`);
    } else if (b.kind === 'external') {
      openExternalEvent(b.item);
    }
  }

  function onBlockContextMenu(event, b, dayKey) {
    event.preventDefault();
    event.stopPropagation();
    const items = [];
    if (b.kind === 'session') {
      const se = b.item;
      items.push({ label: 'Bearbeiten', icon: 'edit', run: () => dispatch('editSession', se) });
      if (!isAppointment(se)) items.push({
        label: se.status === 'done' ? 'Als offen markieren' : 'Als erledigt markieren',
        icon: 'check',
        run: () => {
          const next = se.status === 'done' ? 'planned' : 'done';
          updateSession(se.id, { status: next });
          if (next === 'done') {
            spawnCompletionBurst(event.clientX, event.clientY, 'var(--accent)');
            hapticSuccess();
          }
          toast(next === 'done' ? `«${se.title || 'Lernzeit'}» erledigt` : 'Wieder offen');
        },
      });
      if (!isAppointment(se)) items.push({ label: 'Fokus starten', icon: 'focus', run: () => quickFocusSession(event, se) });
      items.push({
        label: 'Auf nächsten Tag kopieren',
        icon: 'plus',
        run: () => {
          createSession({
            title: se.title,
            date: addDays(se.date, 1),
            start: se.start,
            minutes: se.minutes,
            moduleId: se.moduleId || null,
            homeworkId: se.homeworkId || null,
            examId: se.examId || null,
            external: isAppointment(se) ? { ...se.external } : {},
          });
          toast(`${sessionKind(se)} kopiert`);
        },
      });
      items.push({ separator: true });
      items.push({
        label: 'Löschen',
        icon: 'trash',
        danger: true,
        run: () => {
          const snap = { ...se };
          deleteSession(se.id);
          toast(`${sessionKind(se)} gelöscht`, {
            action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snap) },
          });
        },
      });
    } else if (b.kind === 'exam') {
      items.push({ label: 'Prüfung bearbeiten', icon: 'edit', run: () => dispatch('editExam', b.item) });
      items.push({ label: 'Lernzeit planen', icon: 'plan', run: () => dispatch('quickAddKind', { kind: 'session', date: dayKey }) });
    } else if (b.kind === 'external') {
      // Deleting there cannot be undone here, so it stays in the dialog, which asks first.
      items.push({ label: b.item.editable ? 'Bearbeiten oder löschen' : 'Details anzeigen', icon: 'edit', run: () => openExternalEvent(b.item) });
    }
    else if (b.kind === 'lesson') {
      const at = { x: event.clientX, y: event.clientY };
      items.push({ label: 'Details und Aufgaben', icon: 'overview', run: () => dispatch('lesson', { lesson: b.item, date: dayKey, ...at }) });
      items.push({ label: 'Hausaufgabe für dieses Fach', icon: 'homework', run: () => dispatch('lessonHomework', { lesson: b.item, date: dayKey }) });
      if (b.item.moduleId) items.push({ label: 'Modul öffnen', icon: 'modules', run: () => navigate(modulePath(b.item.moduleId)) });
      items.push({ separator: true });
      items.push({ label: 'Stundenplan bearbeiten', icon: 'clock', run: () => navigate('/settings/schedule') });
    }
    if (items.length) openContextMenu(event, items, { label: b.title });
  }

  function onColContextMenu(event, dayKey) {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    const colRect = event.currentTarget.getBoundingClientRect();
    const rawMin = range.start + (event.clientY - colRect.top - PAD) / PX;
    const snapped = Math.max(range.start, Math.min(range.end - SNAP, Math.floor(rawMin / SNAP) * SNAP));
    const timeStr = fromMinutes(snapped);
    openContextMenu(
      event,
      [
        { label: `Termin ab ${timeStr}`, icon: 'calendar', run: () => dispatch('newAppointment', { date: dayKey, start: timeStr, x: event.clientX, y: event.clientY }) },
        { label: `Lernzeit ab ${timeStr} planen`, icon: 'plan', run: () => dispatch('openFullCreate', { date: dayKey, start: timeStr }) },
        { label: 'Hausaufgabe an diesem Tag', icon: 'homework', run: () => dispatch('quickAddKind', { kind: 'homework', date: dayKey }) },
        { label: 'Prüfung an diesem Tag', icon: 'exams', run: () => dispatch('quickAddKind', { kind: 'exam', date: dayKey }) },
        { separator: true },
        { label: 'Tag öffnen', icon: 'calendar', run: () => onHeaderClick(event, dayKey) },
      ],
      { label: `${formatDate(dayKey, 'short')} · ${timeStr}` },
    );
  }

  function onColAuxClick(event, dayKey) {
    if (event.button !== 1 || event.target !== event.currentTarget) return;
    event.preventDefault();
    if (!single) onHeaderClick(event, dayKey);
  }

  function quickCompleteSession(event, se) {
    event.stopPropagation();
    const rect = event.currentTarget?.getBoundingClientRect?.();
    if (rect) spawnCompletionBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 'var(--accent)');
    hapticSuccess();
    const prev = se.status;
    const next = prev === 'done' ? 'planned' : 'done';
    updateSession(se.id, { status: next });
    toast(next === 'done' ? `«${se.title || 'Lernzeit'}» erledigt` : 'Wieder offen', {
      action: { label: 'Rückgängig', fn: () => updateSession(se.id, { status: prev }) },
    });
  }

  function quickFocusSession(event, se) {
    event.stopPropagation();
    const result = startFocusOn({ kind: 'session', id: se.id });
    toast(result === 'busy' ? 'Gerade läuft eine Pause' : 'Fokus gestartet');
    navigate('/focus');
  }

  function toggleHw(event, hw) {
    const becomingDone = !hw.done;
    if (becomingDone) {
      const rect = event?.currentTarget?.getBoundingClientRect?.();
      if (rect) spawnCompletionBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 'var(--ok)');
      hapticSuccess();
    }
    toggleHomework(hw.id);
    toast(hw.done ? `«${hw.title}» wieder offen` : `«${hw.title}» erledigt`, {
      action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) },
    });
  }

  function onColHoverMove(event) {
    if (drag || create || ghostDrag || event.pointerType !== 'mouse' || event.target !== event.currentTarget) {
      hideHoverGuide();
      return;
    }
    if (!bodyEl || !hoverGuideEl || !hoverTimeEl) return;
    const colRect = event.currentTarget.getBoundingClientRect();
    const bodyRect = bodyEl.getBoundingClientRect();
    const rawMin = range.start + (event.clientY - colRect.top - PAD) / PX;
    const snapped = Math.max(range.start, Math.min(range.end - SNAP, Math.floor(rawMin / SNAP) * SNAP));
    const y = (snapped - range.start) * PX + PAD;
    const colX = colRect.left - bodyRect.left;
    hoverGuideEl.style.width = `${colRect.width}px`;
    hoverGuideEl.style.transform = `translate3d(${colX}px, ${y}px, 0)`;
    hoverGuideEl.style.opacity = '1';
    hoverTimeEl.textContent = fromMinutes(snapped);
    hoverTimeEl.style.transform = `translate3d(0, ${y}px, 0)`;
    hoverTimeEl.style.opacity = '1';
  }

  function hideHoverGuide() {
    if (hoverGuideEl) hoverGuideEl.style.opacity = '0';
    if (hoverTimeEl) hoverTimeEl.style.opacity = '0';
  }

  /* ---------- Direct manipulation: drag & resize (Sessions, Exams, Editable Google Events) ---------- */
  function stopAutoScroll() {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
  }

  function stepAutoScroll() {
    scrollRaf = 0;
    if ((!drag && !create) || !scrollEl) return;
    const vr = scrollEl.getBoundingClientRect();
    const delta = autoScrollDelta(lastPointerY, vr.top, vr.bottom);
    if (!delta) return;
    const prev = scrollEl.scrollTop;
    scrollEl.scrollTop += delta;
    if (scrollEl.scrollTop !== prev) {
      if (drag?.moved) scheduleDragOverlay();
      if (create?.moved) updateCreateOverlay(lastPointerY);
      scrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  }

  function ensureAutoScroll() {
    if (!scrollRaf && (drag || create)) {
      scrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  }

  function cleanupDragListeners() {
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
    window.removeEventListener('pointercancel', cancelDrag);
  }

  function hideDragOverlay() {
    if (typeof document !== 'undefined') document.body.style.cursor = '';
    if (dragOverlayEl) {
      dragOverlayEl.style.opacity = '0';
      dragOverlayEl.style.transform = 'translate3d(-9999px, 0, 0)';
    }
  }

  function startBlockDrag(event, b, dayKey, resizeEdge = null) {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (!canMove(b)) return;
    event.stopPropagation();
    const cols = columns();
    const bodyRect = bodyEl?.getBoundingClientRect();
    const blockRect = event.currentTarget.closest('.ev-block')?.getBoundingClientRect();
    drag = {
      kind: b.kind,
      rawId: b.rawId,
      id: b.id,
      item: b.item,
      title: b.title,
      color: blockColor(b),
      fromDate: dayKey,
      origStart: b.start,
      origEnd: b.end,
      minutes: b.end - b.start,
      resizeEdge,
      grabOffset: blockRect ? event.clientY - blockRect.top : 10,
      x0: event.clientX,
      y0: event.clientY,
      scrollStart: scrollEl?.scrollTop || 0,
      bodyLeft: bodyRect?.left || 0,
      cols,
      moved: false,
      lastSnappedKey: '',
      preview: null,
    };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', cancelDrag);
  }

  /** Entries of the all-day row: to another day, or down into the grid to give them a time. */
  function startPillDrag(event, kind, item, dayKey) {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    drag = {
      kind,
      rawId: item.id,
      id: `pill-${item.id}`,
      item,
      title: kind === 'session' ? sessionName(item) : item.title,
      color: colorOf(colors, item.moduleId, kind === 'exam' ? 'var(--ev-exam)' : sessionColor(item)),
      fromDate: dayKey,
      origStart: 0,
      origEnd: 0,
      minutes: Number(kind === 'exam' ? item.durationMinutes : item.minutes) || 60,
      allDay: true,
      resizeEdge: null,
      grabOffset: 10,
      x0: event.clientX,
      y0: event.clientY,
      scrollStart: scrollEl?.scrollTop || 0,
      bodyLeft: bodyEl?.getBoundingClientRect()?.left || 0,
      cols: columns(),
      moved: false,
      lastSnappedKey: '',
      preview: null,
    };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', cancelDrag);
  }

  function onPillClick(event, kind, item) {
    if (Date.now() - lastDragEndedAt < 180) return;
    if (kind === 'session') dispatch('openSession', { session: item, x: event.clientX, y: event.clientY });
    else dispatch('peek', { kind, id: item.id, x: event.clientX, y: event.clientY });
  }

  function onDragMove(event) {
    if (!drag) return;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    if (!drag.moved && Math.hypot(event.clientX - drag.x0, event.clientY - drag.y0) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      draggingId = drag.id;
      if (typeof document !== 'undefined') document.body.style.cursor = drag.resizeEdge ? 'ns-resize' : 'grabbing';
    }
    scheduleDragOverlay();
    ensureAutoScroll();
  }

  function scheduleDragOverlay() {
    if (!dragRaf) dragRaf = requestAnimationFrame(paintDragOverlay);
  }

  function paintDragOverlay() {
    dragRaf = 0;
    if (!drag || !drag.moved || !dragOverlayEl) return;
    const scrollDelta = (scrollEl?.scrollTop || 0) - drag.scrollStart;
    const originCol = drag.cols.find((c) => c.key === drag.fromDate) || drag.cols[0];
    if (!originCol) return;
    let targetCol = originCol;
    let startMin = drag.origStart;
    let minutes = drag.minutes;

    if (drag.allDay) {
      targetCol = findColumnInSnapshot(drag.cols, lastPointerX) || originCol;
      const overGrid = drag.kind !== 'homework' && lastPointerY > (scrollEl?.getBoundingClientRect().top ?? Infinity);
      dropDay = overGrid ? '' : targetCol.key;
      if (!overGrid) {
        drag.preview = { date: targetCol.key, start: '', startMin: null, minutes: null };
        dragOverlayEl.style.opacity = '0';
        return;
      }
    }

    if (drag.resizeEdge) {
      const pointerMin = range.start + (lastPointerY - originCol.top + scrollDelta - PAD) / PX;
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
      drag.preview = { date: drag.fromDate, start: fromMinutes(startMin), startMin, minutes };
    } else {
      targetCol = findColumnInSnapshot(drag.cols, lastPointerX) || originCol;
      startMin = computeMoveSlot({
        pointerY: lastPointerY,
        grabOffset: drag.grabOffset,
        colTop: targetCol.top,
        scrollDelta,
        pad: PAD,
        pxPerMin: PX,
        duration: drag.minutes,
        rangeStart: range.start,
        rangeEnd: range.end,
        snap: SNAP,
      });
      drag.preview = { date: targetCol.key, start: fromMinutes(startMin), startMin, minutes: drag.minutes };
    }

    const snapKey = `${drag.preview.date}-${startMin}-${minutes}`;
    if (snapKey !== drag.lastSnappedKey) {
      drag.lastSnappedKey = snapKey;
      hapticTap(4);
    }

    const colX = targetCol.left - drag.bodyLeft + 3;
    const colW = Math.max(48, targetCol.right - targetCol.left - 6);
    const topY = (Math.max(startMin, range.start) - range.start) * PX + PAD;
    const h = Math.max(22, minutes * PX - 2);

    dragOverlayEl.style.setProperty('--c', drag.color);
    dragOverlayEl.style.width = `${colW}px`;
    dragOverlayEl.style.height = `${h}px`;
    dragOverlayEl.style.transform = `translate3d(${colX}px, ${topY}px, 0) scale(1.015)`;
    dragOverlayEl.style.opacity = '1';
    if (dragTitleEl) dragTitleEl.textContent = drag.title;
    if (dragTimeEl) dragTimeEl.textContent = `${fromMinutes(startMin)}–${fromMinutes(startMin + minutes)} · ${formatMinutes(minutes)}`;
  }

  function onDragUp() {
    // The last move may still wait for its frame: count it, so the entry lands where it was dropped.
    if (dragRaf) {
      cancelAnimationFrame(dragRaf);
      paintDragOverlay();
    }
    cleanupDragListeners();
    stopAutoScroll();
    hideDragOverlay();
    const finished = drag;
    drag = null;
    draggingId = null;
    dropDay = '';
    if (!finished) return;
    if (finished.moved) lastDragEndedAt = Date.now();
    if (!finished.moved || !finished.preview) return;
    const { date, start, startMin, minutes } = finished.preview;
    hapticTap(8);

    if (finished.kind === 'external') {
      if (date === finished.fromDate && startMin === finished.origStart && minutes === finished.minutes) return;
      const place = (d, from, to) => updateExternalEvent(finished.item, { title: finished.title, date: d, startMin: from, endMin: to, allDay: false });
      const failed = (e) => toast(e?.message || 'Aktualisieren fehlgeschlagen.');
      place(date, startMin, startMin + minutes)
        .then(() =>
          toast('Termin verschoben', {
            action: { label: 'Rückgängig', fn: () => place(finished.fromDate, finished.origStart, finished.origEnd).catch(failed) },
          }),
        )
        .catch(failed);
      return;
    }
    // Same rules, conflict note and undo as in the classic calendar.
    moveToSlot(finished.kind, finished.rawId, { date, start, minutes: finished.resizeEdge ? minutes : null });
  }

  function cancelDrag() {
    cleanupDragListeners();
    stopAutoScroll();
    hideDragOverlay();
    drag = null;
    draggingId = null;
    dropDay = '';
  }

  /* ---------- Drag-create (up or down), single-click QuickAdd (double-click: see the ghost block) ---------- */
  function cleanupCreateListeners() {
    window.removeEventListener('pointermove', onCreateMove);
    window.removeEventListener('pointerup', onCreateUp);
    window.removeEventListener('pointercancel', cancelCreate);
  }

  function hideCreateOverlay() {
    if (createOverlayEl) {
      createOverlayEl.style.opacity = '0';
      createOverlayEl.style.transform = 'translate3d(-9999px, 0, 0)';
    }
  }

  function onColPointerDown(event, dayKey) {
    if (event.button === 2) {
      if (drag) cancelDrag();
      if (create) cancelCreate();
      return;
    }
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    hideHoverGuide();
    const colRect = event.currentTarget.getBoundingClientRect();
    const bodyRect = bodyEl?.getBoundingClientRect();
    const rawMin = range.start + (event.clientY - colRect.top - PAD) / PX;
    const anchorMin = Math.max(range.start, Math.min(range.end - SNAP, Math.floor(rawMin / SNAP) * SNAP));
    create = {
      dayKey,
      anchorMin,
      startMin: anchorMin,
      minutes: 60,
      colScreenLeft: colRect.left,
      colScreenRight: colRect.right,
      colLeft: colRect.left - (bodyRect?.left || 0),
      colWidth: colRect.width,
      colTop: colRect.top,
      scrollStart: scrollEl?.scrollTop || 0,
      x0: event.clientX,
      y0: event.clientY,
      moved: false,
    };
    window.addEventListener('pointermove', onCreateMove);
    window.addEventListener('pointerup', onCreateUp);
    window.addEventListener('pointercancel', cancelCreate);
  }

  function onCreateMove(event) {
    if (!create) return;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    if (!create.moved && Math.abs(event.clientY - create.y0) < 8) return;
    create.moved = true;
    updateCreateOverlay(event.clientY);
    ensureAutoScroll();
  }

  function updateCreateOverlay(clientY) {
    if (!create || !createOverlayEl) return;
    const scrollDelta = (scrollEl?.scrollTop || 0) - create.scrollStart;
    const currentMin = range.start + (clientY - create.colTop + scrollDelta - PAD) / PX;
    const slot = computeCreateSlot({
      anchorMin: create.anchorMin,
      pointerMin: currentMin,
      rangeStart: range.start,
      rangeEnd: range.end,
      snap: SNAP,
    });
    create.startMin = slot.start;
    create.minutes = slot.minutes;
    const topY = (slot.start - range.start) * PX + PAD;
    const h = Math.max(20, slot.minutes * PX - 2);
    createOverlayEl.style.width = `${Math.max(48, create.colWidth - 6)}px`;
    createOverlayEl.style.height = `${h}px`;
    createOverlayEl.style.transform = `translate3d(${create.colLeft + 3}px, ${topY}px, 0)`;
    createOverlayEl.style.opacity = '1';
    if (createTimeEl) {
      createTimeEl.textContent = `${fromMinutes(slot.start)}–${fromMinutes(slot.start + slot.minutes)} · ${formatMinutes(slot.minutes)}`;
    }
  }

  function onCreateUp(event) {
    cleanupCreateListeners();
    stopAutoScroll();
    hideCreateOverlay();
    const done = create;
    create = null;
    if (!done) return;

    // Keep QuickAdd anchored right beside the created column even if pointer drifted sideways while dragging
    const clampedX = done.moved
      ? Math.max(done.colScreenLeft + 12, Math.min(done.colScreenRight, event.clientX))
      : event.clientX;

    dispatch('newSlot', {
      date: done.dayKey,
      start: fromMinutes(done.startMin),
      minutes: done.moved ? done.minutes : 60,
      x: clampedX,
      y: event.clientY,
    });
  }

  function cancelCreate() {
    cleanupCreateListeners();
    stopAutoScroll();
    hideCreateOverlay();
    create = null;
  }

  /* ---------- Interactive Ghost Block Drag & Resize (while QuickAdd is open) ---------- */
  function cleanupGhostListeners() {
    window.removeEventListener('pointermove', onGhostMove);
    window.removeEventListener('pointerup', onGhostUp);
    window.removeEventListener('pointercancel', onGhostUp);
  }

  function startGhostDrag(event, modeEdge = null) {
    if (event.button !== 0 || !ghost || !ghost.start) return;
    event.stopPropagation();
    event.preventDefault();
    const origStart = toMinutes(ghost.start);
    if (origStart == null) return;
    const origMinutes = Number(ghost.minutes) || 60;
    const cols = columns();
    const ghostRect = event.currentTarget.closest('.ghost-block')?.getBoundingClientRect();
    ghostDrag = {
      edge: modeEdge,
      date: ghost.date,
      origStart,
      origEnd: origStart + origMinutes,
      minutes: origMinutes,
      grabOffset: ghostRect ? event.clientY - ghostRect.top : 10,
      scrollStart: scrollEl?.scrollTop || 0,
      cols,
    };
    window.addEventListener('pointermove', onGhostMove);
    window.addEventListener('pointerup', onGhostUp);
    window.addEventListener('pointercancel', onGhostUp);
  }

  function onGhostMove(event) {
    if (!ghostDrag) return;
    const scrollDelta = (scrollEl?.scrollTop || 0) - ghostDrag.scrollStart;
    const originCol = ghostDrag.cols.find((c) => c.key === ghostDrag.date) || ghostDrag.cols[0];
    if (!originCol) return;

    if (ghostDrag.edge) {
      const pointerMin = range.start + (event.clientY - originCol.top + scrollDelta - PAD) / PX;
      const next = computeResizeSlot({
        edge: ghostDrag.edge,
        origStart: ghostDrag.origStart,
        origEnd: ghostDrag.origEnd,
        pointerMin,
        rangeStart: range.start,
        rangeEnd: range.end,
        snap: SNAP,
      });
      dispatch('updateGhost', {
        date: ghostDrag.date,
        start: fromMinutes(next.start),
        minutes: next.minutes,
      });
    } else {
      const targetCol = findColumnInSnapshot(ghostDrag.cols, event.clientX) || originCol;
      const nextStart = computeMoveSlot({
        pointerY: event.clientY,
        grabOffset: ghostDrag.grabOffset,
        colTop: targetCol.top,
        scrollDelta,
        pad: PAD,
        pxPerMin: PX,
        duration: ghostDrag.minutes,
        rangeStart: range.start,
        rangeEnd: range.end,
        snap: SNAP,
      });
      dispatch('updateGhost', {
        date: targetCol.key,
        start: fromMinutes(nextStart),
        minutes: ghostDrag.minutes,
      });
    }
  }

  function onGhostUp() {
    cleanupGhostListeners();
    ghostDrag = null;
  }

  /** Same keys as in the classic calendar: Entf, Enter, Alt + arrows, Alt + Shift + arrows. */
  function onBlockKey(event, b, dayKey) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const r = event.currentTarget.getBoundingClientRect();
      onBlockClick({ clientX: r.left + r.width / 2, clientY: r.top + 12, stopPropagation() {} }, b, dayKey);
      return;
    }
    if (b.kind === 'session' && isDeleteKey(event)) {
      event.preventDefault();
      const snap = { ...b.item };
      deleteSession(b.rawId);
      toast(`${sessionKind(b.item)} gelöscht`, { action: { label: 'Rückgängig', fn: () => restoreEntity('sessions', snap) } });
      return;
    }
    if (!event.altKey || !['session', 'exam'].includes(b.kind)) return;
    if (b.kind === 'session' && b.item.status !== 'planned') return;
    const length = b.end - b.start;
    const slot = { date: dayKey, start: fromMinutes(b.start), silent: true };
    if (event.shiftKey && event.key === 'ArrowDown') slot.minutes = Math.min(DAY - b.start, length + SNAP);
    else if (event.shiftKey && event.key === 'ArrowUp') slot.minutes = Math.max(SNAP, length - SNAP);
    else if (event.shiftKey) return;
    else if (event.key === 'ArrowUp') slot.start = fromMinutes(Math.max(0, b.start - SNAP));
    else if (event.key === 'ArrowDown') slot.start = fromMinutes(Math.min(DAY - SNAP, b.start + SNAP));
    else if (event.key === 'ArrowLeft') slot.date = addDays(dayKey, -1);
    else if (event.key === 'ArrowRight') slot.date = addDays(dayKey, 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
    moveToSlot(b.kind, b.rawId, slot);
  }

  function ghostTimeLabel(g) {
    const s = toMinutes(g.start);
    if (s == null) return g.start || '';
    const m = Number(g.minutes) || 60;
    return `${fromMinutes(s)}–${fromMinutes(s + m)} · ${formatMinutes(m)}`;
  }

  function ghostStyle(g, px, range) {
    const s = toMinutes(g.start);
    if (s == null) return '';
    const top = (Math.max(s, range.start) - range.start) * px + PAD;
    const h = Math.max(22, (Number(g.minutes) || 60) * px - 2);
    return `top:${top}px;height:${h}px;`;
  }
</script>

<svelte:window on:keydown={(e) => { if (e.key === 'Escape') { if (drag) cancelDrag(); if (create) cancelCreate(); } }} />

<div class="timeline-shell" class:day-mode={single}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="timeline-main"
    bind:this={mainEl}
    on:pointerdown={onTapeTouchDown}
    on:pointermove={onTapeTouchMove}
    on:pointerup={onTapeTouchUp}
    on:pointercancel={onTapeTouchUp}
  >
    <!-- Sticky Day Headers (tracks infinite tape in Week mode) -->
    <div class="tl-head">
      <div class="gutter-head" aria-hidden="true"></div>
      <div class="tape-clip">
        <div class="tape-strip" class:week-tape={!single} bind:this={headStripEl}>
          {#each days as d, di (d.key)}
            {@const isBuffer = !single && (di === 0 || di === days.length - 1)}
            {@const dateObj = parseDateKey(d.key)}
            {@const dow = dateObj ? dateObj.getDay() : 1}
            {@const isWeekend = dow === 0 || dow === 6}
            {@const isFirstOfMonth = Number(d.key.slice(8)) === 1}
            <button
              class="day-head-cell"
              class:buffer-col={isBuffer}
              class:today={d.key === today}
              class:weekend={isWeekend}
              class:month-start={!single && isFirstOfMonth}
              class:single
              type="button"
              tabindex={isBuffer ? -1 : undefined}
              aria-hidden={isBuffer ? 'true' : undefined}
              on:click={(e) => onHeaderClick(e, d.key)}
              title={single ? undefined : `${formatDate(d.key, 'long')} öffnen`}
            >
              <span class="dh-wd">{dateObj ? weekdayShort(dateObj) : ''}</span>
              <span class="dh-num mono">{Number(d.key.slice(8))}</span>
              {#if !single && isFirstOfMonth}
                <span class="dh-month">{shortMonthBadge(d.key)}</span>
              {/if}
            </button>
          {/each}
        </div>
      </div>
    </div>

    <!-- Sticky All-Day / Due Homework Strip -->
    {#if hasAllDayRow}
      <div class="allday-row" class:open={allDayOpen}>
        <div class="allday-gutter">
          {#if allDayMost > ALLDAY_SHOWN}
            <button class="allday-toggle" type="button" aria-expanded={allDayOpen} aria-label={allDayOpen ? 'Weniger Einträge zeigen' : 'Alle Einträge zeigen'} title={allDayOpen ? 'Weniger zeigen' : 'Alle zeigen'} on:click={() => (allDayOpen = !allDayOpen)}>
              <Icon name="chevronDown" size={14} />
            </button>
          {:else}Tag{/if}
        </div>
        <div class="tape-clip">
          <div class="tape-strip" class:week-tape={!single} bind:this={alldayStripEl}>
            {#each days as d (d.key)}
              {@const items = allDayItems(d, categories, $planningState)}
              {@const shownItems = allDayOpen || items.length <= ALLDAY_SHOWN ? items : items.slice(0, ALLDAY_SHOWN - 1)}
              <div class="allday-cell" class:drop={dropDay === d.key}>
                {#if d.freeDay}
                  <span class="ad-pill free">{d.freeDay.label || 'Frei'}</span>
                {/if}
                {#each shownItems as it (it.id)}
                  {#if it.kind === 'external'}
                    <button class="ad-pill ext" type="button" title={it.title} on:click={() => openExternalEvent(it.item)}>{it.title}</button>
                  {:else}
                    <button
                      class="ad-pill {it.kind === 'homework' ? 'hw' : it.kind} movable"
                      class:appointment={it.kind === 'session' && isAppointment(it.item)}
                      class:dimmed={draggingId === `pill-${it.item.id}`}
                      type="button"
                      title={it.title}
                      on:pointerdown={(e) => startPillDrag(e, it.kind, it.item, d.key)}
                      on:click={(e) => onPillClick(e, it.kind, it.item)}
                    >
                      {#if it.kind !== 'session'}<i class="ad-dot" style={`background:${it.kind === 'exam' ? 'var(--ev-exam)' : 'var(--ev-homework)'}`} aria-hidden="true"></i>{/if}
                      <span>{it.title}</span>
                    </button>
                  {/if}
                {/each}
                {#if shownItems.length < items.length}
                  <button class="ad-more" type="button" on:click={() => (allDayOpen = true)}>+{items.length - shownItems.length} weitere</button>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      </div>
    {/if}

    <!-- Vertically Scrollable 60px/hr Grid -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="tl-scroll" bind:this={scrollEl} bind:clientHeight={viewHeight} tabindex="0" role="region" aria-label="Zeitraster">
      <div class="tl-body" bind:this={bodyEl} style={`height:${totalHeight}px;`}>
        <!-- Pinned Time Gutter -->
        <div class="time-gutter" aria-hidden="true">
          {#each hours as m (m)}
            <span class="hour-label mono" class:covered={nowShown && Math.abs(m - nowMinutes) * PX < 13} style={`top:${(m - range.start) * PX + PAD}px`}>
              {m === 24 * 60 ? '24:00' : fromMinutes(m)}
            </span>
          {/each}
          {#if nowShown}<span class="now-label mono" style={`top:${(nowMinutes - range.start) * PX + PAD}px`}>{fromMinutes(nowMinutes)}</span>{/if}
        </div>

        <!-- Infinite-Tape Day Columns -->
        <div class="tape-clip cols-clip">
          <div class="tape-strip cols-strip" class:week-tape={!single} bind:this={colsStripEl}>
            {#each days as d, di (d.key)}
              {@const isBuffer = !single && (di === 0 || di === days.length - 1)}
              {@const dateObj = parseDateKey(d.key)}
              {@const dow = dateObj ? dateObj.getDay() : 1}
              {@const isWeekend = dow === 0 || dow === 6}
              {@const isFirstOfMonth = Number(d.key.slice(8)) === 1}
              {@const blocks = dayBlocks(d, $planningState, categories)}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="day-col"
                class:buffer-col={isBuffer}
                class:today={d.key === today}
                class:weekend={isWeekend}
                class:month-seam={!single && isFirstOfMonth}
                class:drop={dropDay === d.key}
                data-day-key={d.key}
                aria-hidden={isBuffer ? 'true' : undefined}
                inert={isBuffer || undefined}
                on:pointerdown={(e) => onColPointerDown(e, d.key)}
                on:pointermove={onColHoverMove}
                on:pointerleave={hideHoverGuide}
                on:contextmenu={(e) => onColContextMenu(e, d.key)}
                on:auxclick={(e) => onColAuxClick(e, d.key)}
              >
                {#each hours as m (m)}
                  <div class="h-line" style={`top:${(m - range.start) * PX + PAD}px`} aria-hidden="true"></div>
                  {#if m + 30 < range.end}
                    <div class="half-line" style={`top:${(m + 30 - range.start) * PX + PAD}px`} aria-hidden="true"></div>
                  {/if}
                {/each}

                {#if d.key === today && nowMinutes >= range.start && nowMinutes <= range.end}
                  <div class="now-line" style={`top:${(nowMinutes - range.start) * PX + PAD}px`} aria-hidden="true">
                    <i class="now-dot"></i>
                  </div>
                {/if}

                {#if ghost && ghost.date === d.key && ghost.start}
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div
                    class="ghost-block"
                    style={ghostStyle(ghost, PX, range)}
                    title="Ziehen verschiebt, oben und unten ändert die Länge, Doppelklick öffnet alle Felder"
                    on:dblclick|stopPropagation={() => dispatch('openFullCreate', { date: ghost.date, start: ghost.start, minutes: Number(ghost.minutes) || 60 })}
                    on:pointerdown={(e) => startGhostDrag(e, null)}
                  >
                    <div class="ghost-handle top" on:pointerdown={(e) => startGhostDrag(e, 'top')}></div>
                    <span class="ghost-title">{ghost.title || 'Neuer Eintrag'}</span>
                    <span class="ghost-time mono">{ghostTimeLabel(ghost)}</span>
                    <div class="ghost-handle bottom" on:pointerdown={(e) => startGhostDrag(e, 'bottom')}></div>
                  </div>
                {/if}

                {#each blocks as b (b.id)}
                  {@const isDone = b.kind === 'session' && b.item.status === 'done'}
                  {@const hasConflict = b.kind === 'session' && (conflictsBySession.get(b.rawId) || []).length > 0}
                  {@const canResize = canMove(b)}
                  {@const overlaid = b.kind === 'lesson' && hasOverlay(blocks, b)}
                  <div
                    class="ev-block {b.kind}"
                    class:done={isDone}
                    class:conflict={hasConflict}
                    class:dimmed={draggingId === b.id}
                    class:detailed={single}
                    class:editable={canResize}
                    class:overlaid
                    style={blockStyle(b, PX, range, overlaid)}
                    title={b.kind === 'lesson' ? `${b.title}${b.sub ? ` · ${b.sub}` : ''}` : undefined}
                    role="button"
                    tabindex="0"
                    on:click={(e) => onBlockClick(e, b, d.key)}
                    on:dblclick={(e) => {
                      if (b.kind === 'lesson') {
                        e.stopPropagation();
                        navigate(b.item.moduleId ? modulePath(b.item.moduleId) : '/settings/schedule');
                        return;
                      }
                      onBlockDblClick(e, b);
                    }}
                    on:auxclick={(e) => onBlockAuxClick(e, b)}
                    on:contextmenu={(e) => onBlockContextMenu(e, b, d.key)}
                    on:keydown={(e) => onBlockKey(e, b, d.key)}
                    on:pointerdown={(e) => startBlockDrag(e, b, d.key)}
                  >
                    {#if canResize}
                      <!-- svelte-ignore a11y_no_static_element_interactions -->
                      <div class="resize-handle top" on:pointerdown={(e) => startBlockDrag(e, b, d.key, 'top')}></div>
                    {/if}

                    <div class="ev-content">
                      {#if overlaid && !single}
                        <span class="ev-mod-chip mono">{moduleCode(b.item.moduleId) || b.title.slice(0, 2)}</span>
                      {:else}
                        <div class="ev-top">
                          {#if b.kind === 'lesson' && b.item.moduleId}
                            <i class="ev-mod-dot" style={`background:${colorOf(colors, b.item.moduleId, 'var(--ink-3)')}`} aria-hidden="true"></i>
                          {:else if b.kind === 'session' && !isAppointment(b.item) && b.item.moduleId}
                            <i class="ev-mod-dot" style={`background:${colorOf(colors, b.item.moduleId, 'var(--accent)')}`} aria-hidden="true"></i>
                          {/if}
                          <span class="ev-title">{b.title}</span>
                          {#if moduleCode(b.item.moduleId) && (single || (b.kind !== 'lesson' && (b.end - b.start) * PX >= 34))}
                            <span class="ev-mod mono">{moduleCode(b.item.moduleId)}</span>
                          {/if}
                        </div>
                        {#if (b.end - b.start) * PX >= (single ? 44 : 54)}
                          <div class="ev-sub mono">{fromMinutes(b.start)}–{fromMinutes(b.end)}</div>
                        {/if}
                        {#if b.sub && b.kind !== 'session' && (b.end - b.start) * PX >= (single ? 56 : 66)}
                          <div class="ev-sub ev-sub-meta">{b.sub}</div>
                        {/if}
                        {#if isAppointment(b.item) && b.item.external.location && (b.end - b.start) * PX >= (single ? 56 : 66)}
                          <div class="ev-sub ev-sub-meta">{b.item.external.location}</div>
                        {/if}
                        {#if single && (b.item.notes || b.item.topic)}
                          <p class="ev-notes">{b.item.notes || b.item.topic}</p>
                        {/if}
                      {/if}
                    </div>

                    {#if b.kind === 'session' && !isDone && !isAppointment(b.item)}
                      <div class="ev-actions">
                        <button
                          type="button"
                          class="ev-act"
                          title="Als erledigt markieren"
                          aria-label="Als erledigt markieren"
                          on:pointerdown|stopPropagation
                          on:click={(e) => quickCompleteSession(e, b.item)}
                        >
                          <Icon name="check" size={12} />
                        </button>
                        <button
                          type="button"
                          class="ev-act"
                          title="Fokus starten"
                          aria-label="Fokus starten"
                          on:pointerdown|stopPropagation
                          on:click={(e) => quickFocusSession(e, b.item)}
                        >
                          <Icon name="focus" size={12} />
                        </button>
                      </div>
                    {/if}

                    {#if canResize}
                      <!-- svelte-ignore a11y_no_static_element_interactions -->
                      <div class="resize-handle bottom" on:pointerdown={(e) => startBlockDrag(e, b, d.key, 'bottom')}></div>
                    {/if}
                  </div>
                {/each}
              </div>
            {/each}
          </div>
        </div>

        <!-- GPU-composited Hover Time-Snap Guide, Drag & Create previews -->
        <div class="hover-guide" bind:this={hoverGuideEl} aria-hidden="true"></div>
        <span class="hover-time mono" bind:this={hoverTimeEl} aria-hidden="true"></span>
        <div class="drag-overlay" bind:this={dragOverlayEl} aria-hidden="true">
          <span class="do-title" bind:this={dragTitleEl}></span>
          <span class="do-time mono" bind:this={dragTimeEl}></span>
        </div>
        <div class="create-overlay" bind:this={createOverlayEl} aria-hidden="true">
          <span class="do-time mono" bind:this={createTimeEl}></span>
        </div>
      </div>
    </div>
  </div>

  <!-- Day View Companion Panel -->
  {#if single && activeDay}
    <aside class="day-companion" aria-label="Tagesdetails">
      <div class="dc-section">
        <div class="dc-head">
          <h3>Tagesüberblick</h3>
          {#if activeDayFree}
            <span class="dc-badge free">{activeDayFree.label || 'Frei'}</span>
          {:else if activeDayLoad}
            <span class="dc-meta mono">
              {activeDayLoad.plannedMinutes ? `${formatMinutes(activeDayLoad.plannedMinutes)} geplant` : 'Offen'}
              · {formatMinutes(activeDayLoad.freeMinutes)} frei
            </span>
          {/if}
        </div>
        <div class="dc-quick-row">
          <button class="dc-btn" type="button" on:click={() => dispatch('quickAddKind', { kind: 'event', date: anchor })}>
            <Icon name="plus" size={13} /> Termin
          </button>
          <button class="dc-btn" type="button" on:click={() => dispatch('quickAddKind', { kind: 'session', date: anchor })}>
            <Icon name="plus" size={13} /> Lernzeit
          </button>
          <button class="dc-btn" type="button" on:click={() => dispatch('quickAddKind', { kind: 'homework', date: anchor })}>
            <Icon name="plus" size={13} /> Aufgabe
          </button>
          <button class="dc-btn" type="button" on:click={() => dispatch('quickAddKind', { kind: 'exam', date: anchor })}>
            <Icon name="plus" size={13} /> Prüfung
          </button>
        </div>
      </div>

      <div class="dc-section">
        <h3>Fällige Aufgaben ({activeDayHomework.length})</h3>
        {#if activeDayHomework.length}
          <ul class="dc-list">
            {#each activeDayHomework as hw (hw.id)}
              <li class="dc-hw-row" class:done={hw.done}>
                <button
                  class="dc-check"
                  class:checked={hw.done}
                  type="button"
                  aria-label={`${hw.title} ${hw.done ? 'als offen markieren' : 'erledigen'}`}
                  on:click={(e) => toggleHw(e, hw)}
                >
                  {#if hw.done}<Icon name="check" size={11} stroke={2.5} />{/if}
                </button>
                <button
                  class="dc-hw-title"
                  type="button"
                  on:click={(e) => dispatch('peek', { kind: 'homework', id: hw.id, x: e.clientX, y: e.clientY })}
                >
                  <span>{hw.title}</span>
                  {#if moduleCode(hw.moduleId)}<span class="dc-mod mono">{moduleCode(hw.moduleId)}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="dc-empty">Keine Aufgaben fällig.</p>
        {/if}
      </div>

      {#if activeDayExams.length}
        <div class="dc-section">
          <h3>Prüfungen ({activeDayExams.length})</h3>
          <ul class="dc-list">
            {#each activeDayExams as ex (ex.id)}
              <li>
                <button
                  class="dc-exam-row"
                  type="button"
                  on:click={(e) => dispatch('peek', { kind: 'exam', id: ex.id, x: e.clientX, y: e.clientY })}
                >
                  <i class="dc-dot exam" aria-hidden="true"></i>
                  <span class="dc-exam-title">{ex.title}</span>
                  {#if ex.time}<span class="dc-meta mono">{ex.time}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </aside>
  {/if}
</div>

<style>
  .timeline-shell {
    display: flex;
    flex: 1;
    min-height: 0;
    background: var(--frame);
  }
  .timeline-main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  /* Infinite-tape viewport clip + 9-day ribbon (1 before + 7 visible + 1 after) */
  .tape-clip {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }
  .cols-clip {
    height: 100%;
  }
  .tape-strip {
    display: grid;
    grid-template-columns: 1fr;
    width: 100%;
    height: 100%;
  }
  .tape-strip.week-tape {
    grid-template-columns: repeat(9, minmax(0, 1fr));
    width: calc(900% / 7);
    margin-left: calc(-100% / 7);
    will-change: transform;
  }

  /* Sticky day headers */
  .tl-head {
    display: flex;
    border-bottom: 1px solid var(--rule);
    background: var(--frame);
    flex: none;
  }
  .gutter-head {
    width: 56px;
    flex: none;
    border-right: 1px solid var(--rule-soft);
  }
  .day-head-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 40px;
    padding: 0 6px;
    border: 0;
    border-left: 1px solid var(--rule-soft);
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    cursor: pointer;
    transition: background-color 110ms var(--ease-out), color 110ms var(--ease-out);
  }
  .day-head-cell.month-start {
    border-left: 1.5px solid var(--rule-strong);
  }
  .day-head-cell.weekend {
    background: color-mix(in srgb, var(--surface-sunken) 55%, transparent);
  }
  @media (hover: hover) and (pointer: fine) {
    .day-head-cell:not(.single):hover {
      background: var(--surface-soft);
      color: var(--ink);
    }
  }
  .day-head-cell.single {
    justify-content: flex-start;
    padding-left: 14px;
    border-left: 0;
    cursor: default;
  }
  .dh-wd {
    font-size: 0.72rem;
    font-weight: 500;
  }
  .dh-num {
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    padding: 0 5px;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .dh-month {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: 0.62rem;
    font-weight: 600;
  }
  .day-head-cell.today .dh-wd {
    color: var(--accent-strong);
    font-weight: 600;
  }
  .day-head-cell.today .dh-num {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }

  /* All-day / due strip */
  .allday-row {
    display: flex;
    border-bottom: 1px solid var(--rule);
    background: var(--surface-sunken);
    flex: none;
  }
  .allday-gutter {
    width: 56px;
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    padding: 7px 8px 6px 4px;
    font-size: 0.6875rem;
    color: var(--ink-3);
    border-right: 1px solid var(--rule-soft);
  }
  .allday-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 5px 5px;
    border-left: 1px solid var(--rule-soft);
    min-width: 0;
  }
  .ad-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    padding: 2px 6px;
    border: 0;
    border-radius: 5px;
    font: inherit;
    font-size: 0.7rem;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ad-pill span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ad-pill.free { background: var(--ok-soft); color: var(--ok); font-weight: 500; cursor: default; }
  .ad-pill.movable { cursor: grab; }
  .ad-pill.dimmed { opacity: 0.4; }
  .ad-pill.exam { background: var(--ev-exam-bg); color: var(--ink); font-weight: 500; }
  .ad-pill.hw { background: var(--ev-homework-bg); color: var(--ink); }
  .ad-pill.session { background: var(--ev-session-bg); color: var(--ink); }
  .ad-pill.session.appointment { background: color-mix(in srgb, var(--ev-event) 14%, var(--surface)); }
  .ad-pill.ext { background: color-mix(in srgb, var(--sys-blue) 12%, var(--surface)); color: var(--ink); }
  .ad-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; }
  .allday-row.open { max-height: 45%; overflow-y: auto; }
  .allday-toggle {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
  }
  .allday-toggle:hover { background: var(--surface-2); color: var(--ink); }
  .allday-row.open .allday-toggle :global(svg) { transform: rotate(180deg); }
  .ad-more {
    align-self: flex-start;
    padding: 1px 6px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
  }
  .ad-more:hover { background: var(--surface-2); color: var(--ink); }

  /* Scrollable hourly timeline */
  .tl-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
  }
  .tl-scroll:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .tl-body {
    position: relative;
    display: flex;
  }
  .time-gutter {
    position: relative;
    width: 56px;
    flex: none;
    border-right: 1px solid var(--rule-soft);
    user-select: none;
  }
  .hour-label,
  .now-label {
    position: absolute;
    right: 8px;
    transform: translateY(-50%);
    font-size: 0.6875rem;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }

  .hour-label.covered { visibility: hidden; }
  .now-label { color: var(--danger); font-weight: 600; }

  .day-col {
    position: relative;
    border-left: 1px solid var(--rule-soft);
    min-width: 0;
    height: 100%;
    cursor: cell;
  }
  .day-col.drop,
  .allday-cell.drop {
    background: color-mix(in srgb, var(--accent) 9%, transparent);
  }
  .day-col.month-seam {
    border-left: 1.5px solid var(--rule-strong);
  }
  .day-col.weekend {
    background: color-mix(in srgb, var(--surface-sunken) 45%, transparent);
  }
  .day-col.today {
    background: color-mix(in srgb, var(--accent) 2.5%, transparent);
  }

  .h-line {
    position: absolute;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .half-line {
    position: absolute;
    left: 0;
    right: 0;
    height: 1px;
    border-top: 1px dashed color-mix(in srgb, var(--rule-soft) 65%, transparent);
    pointer-events: none;
  }

  .now-line {
    position: absolute;
    left: 0;
    right: 0;
    height: 1.5px;
    background: var(--danger);
    z-index: 6;
    pointer-events: none;
  }
  .now-dot {
    position: absolute;
    left: -4px;
    top: -3.25px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--danger);
  }

  /* Event blocks */
  .ev-block {
    position: absolute;
    z-index: 3;
    border-radius: 7px;
    padding: 4px 8px;
    overflow: hidden;
    cursor: pointer;
    user-select: none;
    border: 1px solid color-mix(in srgb, var(--c) 30%, transparent);
    background: color-mix(in srgb, var(--c) 11%, var(--surface));
    color: var(--ink);
    animation: ev-pop 180ms cubic-bezier(0.22, 1, 0.36, 1);
    transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .ev-block:active {
    transform: scale(0.97);
  }
  @keyframes ev-pop {
    from { opacity: 0.2; transform: scale(0.97); }
  }
  @media (prefers-reduced-motion: reduce) {
    .ev-block {
      animation: none;
      transition: none;
    }
  }
  .ev-block.lesson {
    left: 2px;
    right: 2px;
    z-index: 2;
    border: 1px solid var(--rule-soft);
    background: color-mix(in srgb, var(--c) var(--lesson-tint), var(--surface-sunken));
    color: var(--ink-2);
  }
  .ev-block.exam {
    z-index: 4;
    background: color-mix(in srgb, var(--c) 16%, var(--surface));
    border-color: color-mix(in srgb, var(--c) 38%, transparent);
  }
  .ev-block.session,
  .ev-block.exam,
  .ev-block.external.editable {
    z-index: 4;
    cursor: grab;
  }
  @media (hover: hover) and (pointer: fine) {
    .ev-block.session:hover,
    .ev-block.exam:hover,
    .ev-block.external:hover {
      background: color-mix(in srgb, var(--c) 19%, var(--surface));
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .ev-block.lesson:hover { background: color-mix(in srgb, var(--c) calc(var(--lesson-tint) + 6%), var(--surface-sunken)); }
  }
  .ev-block:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .ev-block.done { opacity: 0.58; }
  .ev-block.done .ev-title { text-decoration: line-through; }
  .ev-block.conflict { border-color: var(--warn); }
  .ev-block.dimmed { opacity: 0.28; }
  .ev-block.detailed { padding: 7px 11px; }

  .ev-content { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .ev-block.lesson.overlaid:not(.detailed) {
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 5px 2px;
  }
  .ev-mod-chip {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    color: var(--ink-2);
    white-space: nowrap;
  }
  .ev-top { display: flex; align-items: baseline; gap: 5px; }
  .ev-mod-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
    align-self: center;
  }
  .ev-title { flex: 1 1 auto; min-width: 0; font-size: 0.75rem; font-weight: 600; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ev-block.detailed .ev-title { font-size: 0.85rem; }
  .ev-mod { flex: none; font-size: 0.6875rem; color: var(--ink-2); }
  .ev-sub { font-size: 0.6875rem; color: var(--ink-2); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ev-sub-meta { font-family: var(--font-ui); color: var(--ink-3); }
  .ev-notes { margin: 3px 0 0; font-size: 0.72rem; color: var(--ink-2); line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

  .ev-actions {
    position: absolute;
    top: 3px;
    right: 3px;
    display: inline-flex;
    gap: 2px;
    opacity: 0;
    transition: opacity 110ms var(--ease-out);
  }
  .ev-block:hover .ev-actions,
  .ev-block:focus-within .ev-actions { opacity: 1; }
  .ev-act {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid var(--rule);
    border-radius: 5px;
    background: var(--surface);
    color: var(--ink-2);
    cursor: pointer;
  }
  .ev-act:hover { color: var(--ink); background: var(--surface-2); }

  .resize-handle {
    position: absolute;
    left: 0;
    right: 0;
    height: min(7px, 28%);
    cursor: ns-resize;
    z-index: 2;
  }
  .resize-handle::after {
    content: '';
    position: absolute;
    left: 50%;
    width: 24px;
    height: 2px;
    margin-left: -12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--c, var(--accent)) 65%, transparent);
    opacity: 0;
    transition: opacity 110ms var(--ease-out);
  }
  .resize-handle.top { top: 0; }
  .resize-handle.top::after { top: 2px; }
  .resize-handle.bottom { bottom: 0; }
  .resize-handle.bottom::after { bottom: 2px; }
  .ev-block:hover .resize-handle::after { opacity: 0.75; }

  .ghost-block {
    touch-action: none;
    position: absolute;
    left: 4px;
    right: 4px;
    z-index: 8;
    padding: 5px 8px;
    border-radius: 7px;
    border: 1.5px dashed var(--accent);
    background: color-mix(in srgb, var(--accent) 13%, var(--surface));
    box-shadow: var(--shadow-1);
    color: var(--ink);
    font-size: 0.74rem;
    display: flex;
    flex-direction: column;
    gap: 2px;
    cursor: grab;
    user-select: none;
  }
  .ghost-block:active { cursor: grabbing; }
  .ghost-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ghost-time { font-size: 0.66rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .ghost-handle { position: absolute; left: 0; right: 0; height: 8px; cursor: ns-resize; z-index: 2; }
  .ghost-handle::after {
    content: '';
    position: absolute;
    left: 50%;
    width: 28px;
    height: 2.5px;
    margin-left: -14px;
    border-radius: 999px;
    background: var(--accent);
    opacity: 0.55;
    transition: opacity 110ms var(--ease-out);
  }
  .ghost-handle:hover::after { opacity: 1; }
  .ghost-handle.top { top: -1px; }
  .ghost-handle.top::after { top: 2px; }
  .ghost-handle.bottom { bottom: -1px; }
  .ghost-handle.bottom::after { bottom: 2px; }

  .hover-guide {
    position: absolute;
    top: 0;
    left: 0;
    height: 15px;
    border-top: 1.5px solid color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    border-radius: 0 0 4px 4px;
    pointer-events: none;
    opacity: 0;
    z-index: 5;
    transition: opacity 90ms var(--ease-out);
    will-change: transform;
  }
  .hover-time {
    position: absolute;
    top: -8px;
    left: 4px;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 0.625rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
    opacity: 0;
    z-index: 7;
    transition: opacity 90ms var(--ease-out);
    will-change: transform;
  }

  .drag-overlay,
  .create-overlay {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 20;
    padding: 5px 8px;
    border-radius: 7px;
    pointer-events: none;
    opacity: 0;
    transform: translate3d(-9999px, 0, 0);
    will-change: transform;
  }
  .drag-overlay {
    border: 1px solid color-mix(in srgb, var(--c, var(--accent)) 55%, transparent);
    background: color-mix(in srgb, var(--c, var(--accent)) 14%, var(--surface));
    box-shadow: var(--shadow-2);
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .create-overlay {
    border: 1.5px dashed var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  .do-title { font-size: 0.74rem; font-weight: 600; color: var(--ink); }
  .do-time { font-size: 0.66rem; color: var(--ink-2); }

  /* Day view companion panel */
  .day-companion {
    width: 280px;
    flex: none;
    border-left: 1px solid var(--rule);
    background: var(--surface-sunken);
    padding: 16px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  @media (max-width: 1120px) { .day-companion { width: 232px; } }
  .dc-section { display: flex; flex-direction: column; gap: 8px; }
  .dc-section + .dc-section { padding-top: 14px; border-top: 1px solid var(--rule-soft); }
  .dc-head { display: flex; flex-direction: column; gap: 2px; }
  .dc-section h3 { margin: 0; font-size: 0.8125rem; font-weight: 600; color: var(--ink); }
  .dc-meta { font-size: 0.75rem; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .dc-badge.free { padding: 2px 7px; border-radius: 5px; background: var(--ok-soft); color: var(--ok); font-size: 0.7rem; font-weight: 500; }
  .dc-quick-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .dc-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 9px;
    border: 1px solid var(--rule);
    border-radius: 7px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 0.74rem;
    font-weight: 500;
    cursor: pointer;
  }
  .dc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .dc-hw-row { display: flex; align-items: center; gap: 8px; padding: 4px; border-radius: 6px; }
  .dc-check {
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    flex: none;
    padding: 0;
    border: 1.5px solid var(--rule-strong);
    border-radius: 4px;
    background: var(--surface);
    color: var(--accent-ink);
    cursor: pointer;
  }
  .dc-check.checked { background: var(--accent); border-color: var(--accent); }
  .dc-hw-title {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.78rem;
    text-align: left;
    cursor: pointer;
  }
  .dc-hw-row.done .dc-hw-title { color: var(--ink-3); text-decoration: line-through; }
  .dc-mod { font-size: 0.66rem; color: var(--ink-3); }
  .dc-exam-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 6px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.78rem;
    text-align: left;
    cursor: pointer;
  }
  .dc-dot.exam { width: 6px; height: 6px; border-radius: 50%; background: var(--ev-exam); flex: none; }
  .dc-exam-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dc-empty { margin: 0; font-size: 0.75rem; color: var(--ink-3); }
  @media (hover: hover) and (pointer: fine) {
    .allday-toggle:hover,
    .ad-more:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
    .ev-act:hover {
      color: var(--ink);
      background: var(--surface-2);
    }
    .dc-btn:hover,
    .dc-hw-row:hover,
    .dc-exam-row:hover {
      background: var(--surface-2);
    }
  }
  .dc-btn:active,
  .ev-act:active,
  .allday-toggle:active,
  .ad-more:active {
    transform: scale(0.97);
  }
</style>
