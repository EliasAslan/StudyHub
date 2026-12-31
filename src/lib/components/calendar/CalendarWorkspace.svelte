<script>
  /**
   * Spatial Calendar Workspace Canvas.
   * Monat, Woche and Tag are one environment at three scales, Jahr is an overview beside it:
   * - True Dual-Layer Apple Calendar-style spatial zoom: both outgoing and incoming
   *   views animate simultaneously around the clicked/hovered origin (zero flash)
   * - Ctrl/Cmd+wheel and pinch: in Week/Day the hours grow around the pointer, and a new
   *   gesture at the limit moves on to the next scale; in Year/Month it steps the scale
   * - Shift+wheel and horizontal trackpad period navigation with dual-layer slide
   * - Unhijacked native vertical scrolling on the Week/Day timeline
   */
  import { onMount, onDestroy } from 'svelte';
  import { get } from 'svelte/store';
  import { appState, getState } from '../../stores/app.js';
  import { planningState } from '../../stores/planning.js';
  import { openExternalEvent } from '../../stores/externalEvent.js';
  import { scheduleCalendarPush } from '../../services/calendarSync/index.js';
  import { hapticTap } from '../../services/vfx.js';
  import { now as clockNow } from '../../stores/clock.js';
  import { route, replacePath } from '../../router.js';
  import {
    calendarWorkspace,
    normalizeCalendarWorkspace,
    setCalendarScale,
    setCalendarAnchor,
    setCalendarSelected,
    setCalendarHourHeight,
    calendarCommand,
  } from '../../stores/workspace.js';
  import { calendarPrefs } from '../../stores/viewPrefs.js';
  import { monthModel } from '../../data/calendar.js';
  import { fromMinutes, nextLessonDateForModule } from '../../data/planning.js';
  import {
    todayKey,
    parseDateKey,
    formatMonth,
    formatDate,
    weekdayShort,
    relativeDayLabel,
    dateKey,
    addDays,
    startOfWeek,
  } from '../../data/dates.js';
  import { moduleColorMap, moduleColor as colorOf } from '../../data/moduleColors.js';
  import {
    SPATIAL_SCALES,
    DEFAULT_HOUR_HEIGHT,
    MAX_HOUR_HEIGHT,
    stepScale,
    shiftAnchorByScale,
    computeInteractiveZoomScale,
    shouldCommitZoom,
    computeInteractiveSwipeOffset,
    shouldCommitSwipe,
    yearModel,
    wheelZoomFactor,
  } from './spatialCalendar.js';
  import { isDiscreteMouseWheel, normalizeWheelDelta } from './wheelPhysics.js';
  import YearGrid from './YearGrid.svelte';
  import MonthPager from './MonthPager.svelte';
  import SpatialMonthGrid from './SpatialMonthGrid.svelte';
  import SpatialTimeline from './SpatialTimeline.svelte';
  import QuickAdd from '../QuickAdd.svelte';
  import AppointmentDialog from '../AppointmentDialog.svelte';
  import { sessionName, sessionColor, sessionCategory } from '../../data/appointments.js';
  import EventPeek from '../EventPeek.svelte';
  import LessonPeek from './LessonPeek.svelte';
  import SessionPeek from './SessionPeek.svelte';
  import PlanSessionDialog from '../PlanSessionDialog.svelte';
  import HomeworkDialog from '../HomeworkDialog.svelte';
  import ExamDialog from '../ExamDialog.svelte';
  import Icon from '../Icon.svelte';

  const SCALE_TABS = [
    { id: 'year', label: 'Jahr' },
    { id: 'month', label: 'Monat' },
    { id: 'week', label: 'Woche' },
    { id: 'day', label: 'Tag' },
  ];

  let stageEl;
  let activeLayerEl;
  let timelineRef;
  let pagerRef;
  let preservedTopMinute = null;

  /**
   * Dual-layer spatial transition state:
   * Holds a snapshot of the outgoing view so BOTH outgoing and incoming layers
   * animate simultaneously on GPU composite-only transform + opacity.
   */
  let transition = null;
  let transitionTimer = 0;
  // The visible layer is rebuilt when a transition starts, never when it ends:
  // a rebuild at the end would lose the scroll position and a running drag.
  let layerSeq = 0;

  // Zoom of the hour grid. Kept here while the wheel turns, stored once it rests.
  let hourHeight = normalizeCalendarWorkspace(get(calendarWorkspace)).hourHeight;
  let hourHeightTimer = 0;
  let hourZoomAt = -Infinity;
  let hourZoomPastLimit = false;
  let hourZoomLabel = '';
  let hourZoomLabelTimer = 0;

  // 1:1 continuous touchpad pinch / Ctrl+wheel zoom state (direct DOM transform, zero per-frame re-renders)
  let zoomIntent = 0;
  let liveZoomScale = 1;
  let zoomOrigin = '50% 50%';
  let zoomAnchorCtx = null;
  let zoomSettleTimer = 0;
  let zoomLockUntil = 0;
  let zoomHint = null; // { targetLabel, dir, progress } — only updated when crossing visibility threshold

  // Continuous infinite-tape window anchors (can span across weeks & months seamlessly)
  let weekStart = '';
  let monthTapeStart = '';
  let lastTapeAnchor = '';
  let anchorCommitTimer = 0;
  let pendingAnchorCommit = '';
  let resetTransformTimer = 0;

  // 1:1 continuous laptop touchpad horizontal swipe state (with inertia absorption)
  let swipeAccumX = 0;
  let swipeSettleTimer = 0;
  let swipeInertiaUntil = 0;
  let swipeHintDir = 0; // -1 | 0 | 1

  // Touch pointer horizontal swipe state
  let touchSwipe = null; // { id, x0, y0, locked, dx }

  // Dialogs & Popovers (shared with Classic mode)
  let quick = null;
  let quickDraft = null;
  let peek = null;
  let sessionPeek = null;
  let editHomework = null;
  let editExam = null;
  let planOpen = false;
  let planSession = null;
  /** A new appointment handed over from the quick add ('Mehr Optionen'). */
  let appointmentDraft = null;
  let planDate = '';
  let planStart = '';
  let planTitle = '';
  let planMinutes = 0;
  let planModule = '';
  let planHomeworkId = null;
  let planExamId = null;
  let addOpen = false;
  let addKind = 'homework';
  let addDate = '';
  let addTitle = '';
  let addModule = '';
  let addTime = '';

  $: todayNow = new Date($clockNow);
  $: today = todayKey(todayNow);
  $: ws = normalizeCalendarWorkspace($calendarWorkspace, today);
  $: scale = ws.scale;
  $: anchorDate = ws.anchorDate;
  $: selectedDate = ws.selectedDate;
  $: categories = ws.categories;
  // Months side by side, or (Einstellungen) one long tape of weeks up and down.
  $: monthsSideways = $calendarPrefs.monthFlow !== 'vertical';
  $: fullDay = $calendarPrefs.fullDay === true;

  $: anchorObj = parseDateKey(anchorDate) || todayNow;
  $: year = anchorObj.getFullYear();
  $: month = anchorObj.getMonth();

  // Keep tape windows synced whenever anchorDate changes externally (sidebar, Heute, arrows, URL)
  $: followAnchor(anchorDate);

  /**
   * In a function, so that only a new anchor runs it: scrolling the tape sets
   * lastTapeAnchor first, and would otherwise be put back to where it was.
   */
  function followAnchor() {
    if (!anchorDate || anchorDate === lastTapeAnchor) return;
    lastTapeAnchor = anchorDate;
    const d = parseDateKey(anchorDate) || todayNow;
    weekStart = dateKey(startOfWeek(d));
    monthTapeStart = dateKey(startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1)));
  }

  $: effectiveWeekStart = weekStart || dateKey(startOfWeek(anchorObj));
  $: effectiveMonthStart = monthTapeStart || dateKey(startOfWeek(new Date(year, month, 1)));
  $: weeks = monthModel(year, month, $appState, todayNow);
  $: weekdayLabels = weeks[0].map((d) => weekdayShort(parseDateKey(d.key)));
  $: weekDays = Array.from({ length: 7 }, (_, i) => addDays(effectiveWeekStart, i));
  $: weekNumber = isoWeekNumber(weekDays[0]);
  $: yearMonths = scale === 'year' ? yearModel(year, $planningState, categories, todayNow) : [];
  $: colors = moduleColorMap($appState.modules || []);
  $: ghost = quick && quickDraft && quickDraft.kind !== 'homework' && quickDraft.start ? quickDraft : null;

  $: periodTitle =
    scale === 'year'
      ? String(year)
      : scale === 'month'
        ? monthRangeLabel(effectiveMonthStart, year, month)
        : scale === 'week'
          ? weekRangeLabel(weekDays)
          : new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(anchorObj);

  $: periodMeta =
    scale === 'week'
      ? `KW ${weekNumber}`
      : scale === 'day' && ['heute', 'morgen', 'gestern'].includes(relativeDayLabel(anchorDate, todayNow))
        ? relativeDayLabel(anchorDate, todayNow)
        : '';

  $: isAwayFromToday =
    (scale === 'year' && year !== todayNow.getFullYear()) ||
    (scale === 'month' && (today < effectiveMonthStart || today > addDays(effectiveMonthStart, 41))) ||
    (scale === 'week' && !weekDays.includes(today)) ||
    (scale === 'day' && anchorDate !== today);

  // Route query support (?view=, ?date=, ?plan=, ?session=)
  $: if ($route.name === 'calendar' && ($route.query?.session || $route.query?.date || $route.query?.plan || $route.query?.view)) {
    // After this update: a store changed in here would not reach the statements
    // above any more, and the week on screen would stay the old one.
    const q = $route.query;
    queueMicrotask(() => followQuery(q));
  }

  function followQuery(q) {
    replacePath('/calendar');
    if (SPATIAL_SCALES.includes(q.view)) setCalendarScale(q.view);
    else if (q.view === 'agenda') setCalendarScale('day');
    if (q.date && parseDateKey(q.date)) setCalendarAnchor(q.date);
    if (q.plan === 'event') openAdd('event', q.date || today);
    else if (q.plan) openPlanDialog({ date: today, start: '' });
    if (q.session) {
      const s = ($appState.sessions || []).find((x) => x.id === q.session);
      if (s) {
        if (s.date) setCalendarAnchor(s.date);
        openSessionDialog(s);
      }
    }
  }

  // Subscribe to commands from CalendarWorkspaceSidebar
  let lastCmdSeq = 0;
  const unsubCmd = calendarCommand.subscribe((cmd) => {
    if (!cmd || cmd.seq === lastCmdSeq) return;
    lastCmdSeq = cmd.seq;
    if (cmd.type === 'scale' && cmd.payload?.scale) {
      transitionToScale(cmd.payload.scale);
    } else if (cmd.type === 'jumpTo' && cmd.payload?.date) {
      setCalendarAnchor(cmd.payload.date);
    } else if (cmd.type === 'create') {
      openAdd(cmd.payload?.kind || 'session', cmd.payload?.date || selectedDate);
    } else if (cmd.type === 'peek' && cmd.payload?.kind && cmd.payload?.id) {
      const r = stageEl?.getBoundingClientRect();
      openPeek({
        kind: cmd.payload.kind,
        id: cmd.payload.id,
        x: r ? r.left + 80 : 320,
        y: r ? r.top + 90 : 140,
      });
    }
  });

  let safariGestureScale = 1;
  function onGestureStart(event) {
    event.preventDefault();
    safariGestureScale = 1;
    zoomAnchorCtx = resolveZoomAnchorAtPoint(event.clientX, event.clientY);
    const stageRect = stageEl?.getBoundingClientRect();
    if (stageRect && stageRect.width > 0 && stageRect.height > 0 && Number.isFinite(event.clientX)) {
      const ox = Math.max(8, Math.min(92, Math.round(((event.clientX - stageRect.left) / stageRect.width) * 100)));
      const oy = Math.max(8, Math.min(92, Math.round(((event.clientY - stageRect.top) / stageRect.height) * 100)));
      zoomOrigin = `${ox}% ${oy}%`;
    } else {
      zoomOrigin = '50% 50%';
    }
  }
  function onGestureChange(event) {
    event.preventDefault();
    const s = Number(event.scale) || 1;
    const ratio = s / (safariGestureScale || 1);
    safariGestureScale = s;
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    const nowTs = Date.now();
    if (nowTs < zoomLockUntil) return;
    if (zoomIntent === 0 && zoomHours(ratio, event.clientY)) return;
    const delta = (ratio - 1) * 260;
    zoomIntent += Math.max(-44, Math.min(44, delta));
    const canZoomIn = stepScale(scale, 1) !== null;
    const canZoomOut = stepScale(scale, -1) !== null;
    const liveScale = computeInteractiveZoomScale(zoomIntent, { canZoomIn, canZoomOut });
    liveZoomScale = liveScale;
    if (activeLayerEl && !reducedMotion()) {
      clearTimeout(resetTransformTimer);
      activeLayerEl.style.transition = 'none';
      activeLayerEl.style.transformOrigin = zoomOrigin;
      activeLayerEl.style.transform = `scale(${liveScale})`;
    }
    if (shouldCommitZoom(zoomIntent, { settling: false }) !== 0) finishZoomGesture(false);
  }
  function onGestureEnd(event) {
    event.preventDefault();
    if (zoomIntent !== 0) finishZoomGesture(true);
    safariGestureScale = 1;
  }

  onMount(() => {
    if (stageEl) {
      stageEl.addEventListener('wheel', onStageWheel, { passive: false });
      stageEl.addEventListener('gesturestart', onGestureStart, { passive: false });
      stageEl.addEventListener('gesturechange', onGestureChange, { passive: false });
      stageEl.addEventListener('gestureend', onGestureEnd, { passive: false });
    }
    // Quiet background two-way sync pull when entering Calendar workspace
    scheduleCalendarPush(getState, 600);
  });

  onDestroy(() => {
    unsubCmd();
    if (stageEl) {
      stageEl.removeEventListener('wheel', onStageWheel);
      stageEl.removeEventListener('gesturestart', onGestureStart);
      stageEl.removeEventListener('gesturechange', onGestureChange);
      stageEl.removeEventListener('gestureend', onGestureEnd);
    }
    clearTimeout(transitionTimer);
    clearTimeout(zoomSettleTimer);
    clearTimeout(swipeSettleTimer);
    clearTimeout(resetTransformTimer);
    clearTimeout(anchorCommitTimer);
    clearTimeout(hourZoomLabelTimer);
    if (hourHeightTimer) storeHourHeight();
    if (pendingAnchorCommit) setCalendarAnchor(pendingAnchorCommit);
  });

  function reducedMotion() {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  function isoWeekNumber(key) {
    const d = parseDateKey(key);
    if (!d) return 1;
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  }

  function weekRangeLabel(keys) {
    const a = parseDateKey(keys[0]);
    const b = parseDateKey(keys[6]);
    if (!a || !b) return '';
    const fmt = (d, opts) => new Intl.DateTimeFormat('de-CH', opts).format(d);
    if (a.getMonth() === b.getMonth()) return `${a.getDate()}.–${b.getDate()}. ${fmt(b, { month: 'long', year: 'numeric' })}`;
    if (a.getFullYear() !== b.getFullYear()) {
      return `${fmt(a, { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    return `${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  function monthRangeLabel(firstWeekKey, fallbackYear, fallbackMonth) {
    if (!firstWeekKey) return formatMonth(fallbackYear, fallbackMonth);
    const topMid = parseDateKey(addDays(firstWeekKey, 6));
    const botMid = parseDateKey(addDays(firstWeekKey, 34));
    if (!topMid || !botMid) return formatMonth(fallbackYear, fallbackMonth);
    // If rows 0..4 all belong to the same dominant month (standard single-month alignment), show clean single month
    const standardStart = dateKey(startOfWeek(new Date(topMid.getFullYear(), topMid.getMonth(), 1)));
    if (firstWeekKey === standardStart || (topMid.getFullYear() === botMid.getFullYear() && topMid.getMonth() === botMid.getMonth())) {
      return formatMonth(topMid.getFullYear(), topMid.getMonth());
    }
    const fmt = (d, opts) => new Intl.DateTimeFormat('de-CH', opts).format(d).replace('.', '');
    if (topMid.getFullYear() === botMid.getFullYear()) {
      return `${fmt(topMid, { month: 'short' })} – ${fmt(botMid, { month: 'short', year: 'numeric' })}`;
    }
    return `${fmt(topMid, { month: 'short', year: 'numeric' })} – ${fmt(botMid, { month: 'short', year: 'numeric' })}`;
  }

  function scheduleAnchorPersist(nextKey) {
    lastTapeAnchor = nextKey;
    pendingAnchorCommit = nextKey;
    clearTimeout(anchorCommitTimer);
    anchorCommitTimer = setTimeout(() => {
      const k = pendingAnchorCommit;
      pendingAnchorCommit = '';
      if (k) setCalendarAnchor(k);
    }, 220);
  }

  function onWeekTapeShift(event) {
    const nextStart = event.detail?.weekStart;
    if (!nextStart) return;
    weekStart = nextStart;
    scheduleAnchorPersist(nextStart);
  }

  function onMonthTapeShift(event) {
    const nextStart = event.detail?.firstWeekStart;
    if (!nextStart) return;
    monthTapeStart = nextStart;
    const mid = addDays(nextStart, 17);
    scheduleAnchorPersist(mid);
  }

  function entriesForMonthDay(day) {
    const out = [];
    if (categories.exams !== false) {
      for (const e of day.exams || []) {
        out.push({ kind: 'exam', id: `e-${e.id}`, title: e.title, time: e.time || '', color: 'var(--ev-exam)' });
      }
    }
    const sorted = (day.sessions || []).filter((s) => categories[sessionCategory(s)] !== false).sort((a, b) => String(a.start || '99').localeCompare(String(b.start || '99')));
    for (const s of sorted) {
      out.push({ kind: 'session', id: `s-${s.id}`, title: sessionName(s), time: s.start || '', color: sessionColor(s) });
    }
    if (categories.external !== false) {
      const extAllDay = $planningState.externalAllDay?.[day.key] || [];
      for (const [i, ev] of extAllDay.entries()) {
        out.push({ kind: 'external', id: `x-ad-${ev.id || i}`, title: ev.title || 'Google-Termin', time: '', color: ev.color || 'var(--ev-external)', raw: ev });
      }
      const extBusy = [...($planningState.externalBusy?.[day.key] || [])]
        .sort((a, b) => (Number(a.start) || 0) - (Number(b.start) || 0));
      for (const [i, ev] of extBusy.entries()) {
        const timeStr = typeof ev.start === 'number' ? fromMinutes(ev.start) : (ev.start || '');
        out.push({ kind: 'external', id: `x-${ev.id || i}`, title: ev.title || 'Google-Termin', time: timeStr, color: ev.color || 'var(--ev-external)', raw: ev });
      }
    }
    if (categories.homework !== false) {
      for (const h of day.homework || []) {
        out.push({ kind: 'hw', id: `h-${h.id}`, title: h.title, time: '', color: 'var(--ev-homework)' });
      }
    }
    return out;
  }

  function dayMenu(key) {
    return {
      label: formatDate(key, 'long'),
      items: () => [
        { label: 'Tag öffnen', icon: 'calendar', run: () => openDay(key) },
        { separator: true },
        { label: 'Termin hier', icon: 'calendar', run: () => openAdd('event', key) },
        { label: 'Lernzeit planen', icon: 'plan', run: () => openAdd('session', key) },
        { label: 'Hausaufgabe hier', icon: 'homework', run: () => openAdd('homework', key) },
        { label: 'Prüfung hier', icon: 'exams', run: () => openAdd('exam', key) },
      ],
    };
  }

  /* ---------- Dual-Layer Apple Calendar-Style Spatial Transitions ---------- */
  function findActiveAnchorRect(currentScale, targetAnchor) {
    if (!stageEl) return null;
    const d = parseDateKey(targetAnchor || anchorDate) || todayNow;
    if (currentScale === 'year') {
      return stageEl.querySelector(`[data-month-index="${d.getMonth()}"]`)?.getBoundingClientRect?.() || null;
    }
    if (currentScale === 'month') {
      const cell = stageEl.querySelector(`[data-key="${targetAnchor || anchorDate}"]`);
      const row = cell?.closest?.('[data-week-row]');
      return row?.getBoundingClientRect?.() || cell?.getBoundingClientRect?.() || null;
    }
    if (currentScale === 'week') {
      return stageEl.querySelector(`.day-col[data-day-key="${targetAnchor || anchorDate}"]`)?.getBoundingClientRect?.() || null;
    }
    return null;
  }

  function computeOriginPercent(rect) {
    const stageRect = stageEl?.getBoundingClientRect();
    if (!stageRect || !rect || stageRect.width <= 0 || stageRect.height <= 0) return '50% 44%';
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const ox = Math.max(8, Math.min(92, Math.round(((cx - stageRect.left) / stageRect.width) * 100)));
    const oy = Math.max(8, Math.min(92, Math.round(((cy - stageRect.top) / stageRect.height) * 100)));
    return `${ox}% ${oy}%`;
  }

  function snapshotCurrentLayer() {
    return {
      scale,
      anchorDate,
      selectedDate,
      weekStart: effectiveWeekStart,
      monthTapeStart: effectiveMonthStart,
      year,
      month,
      weeks,
      yearMonths: scale === 'year' ? yearMonths : [],
      hourHeight,
      topMinute: timelineRef?.getTopMinute?.() ?? null,
    };
  }

  function startDualLayerTransition(kind, origin, durationMs = 480, { fromScale = 1 } = {}) {
    if (reducedMotion()) {
      transition = null;
      return;
    }
    clearTimeout(transitionTimer);
    const from = snapshotCurrentLayer();
    // Paging keeps the time of day that is on screen.
    if (kind.startsWith('shift')) preservedTopMinute = from.topMinute;
    layerSeq += 1;
    const seq = Date.now() + Math.random();
    transition = { kind, origin, from, seq, fromScale };
    transitionTimer = setTimeout(() => {
      if (transition?.seq === seq) transition = null;
    }, durationMs);
  }

  function transitionToScale(targetScale, { anchor = null, rect = null, topMinute = null, origin: explicitOrigin = null, fromScale = 1 } = {}) {
    const prevScale = scale;
    if (targetScale === prevScale) {
      if (anchor) setCalendarAnchor(anchor);
      return;
    }

    const prevIdx = SPATIAL_SCALES.indexOf(prevScale);
    const nextIdx = SPATIAL_SCALES.indexOf(targetScale);
    const zoomingIn = nextIdx > prevIdx;

    if ((prevScale === 'week' && targetScale === 'day') || (prevScale === 'day' && targetScale === 'week')) {
      preservedTopMinute = topMinute ?? timelineRef?.getTopMinute?.() ?? null;
    } else {
      preservedTopMinute = null;
    }

    const resolvedRect = rect || findActiveAnchorRect(prevScale, anchor || anchorDate);
    const origin = explicitOrigin || computeOriginPercent(resolvedRect);
    startDualLayerTransition(zoomingIn ? 'zoom-in' : 'zoom-out', origin, 480, { fromScale });
    hapticTap(7);

    if (anchor) setCalendarAnchor(anchor);
    setCalendarScale(targetScale);
  }

  /* ---------- Zoom of the hour grid (Week and Day) ---------- */
  function storeHourHeight() {
    clearTimeout(hourHeightTimer);
    hourHeightTimer = 0;
    setCalendarHourHeight(hourHeight);
  }

  function setHourHeight(height) {
    hourHeight = height;
    clearTimeout(hourHeightTimer);
    hourHeightTimer = setTimeout(storeHourHeight, 300);
    hourZoomLabel = `${Math.round((height / DEFAULT_HOUR_HEIGHT) * 100)} %`;
    clearTimeout(hourZoomLabelTimer);
    hourZoomLabelTimer = setTimeout(() => (hourZoomLabel = ''), 900);
  }

  /**
   * Zoom the hours. Returns false when the grid was already at its limit as the
   * gesture began: only then may the gesture change the scale, so that one long
   * turn of the wheel never falls through into another view.
   */
  function zoomHours(factor, clientY = null, at = performance.now()) {
    if (!timelineRef || (scale !== 'week' && scale !== 'day')) return false;
    const newGesture = at - hourZoomAt > 260;
    hourZoomAt = at;
    if (newGesture) hourZoomPastLimit = false;
    if (hourZoomPastLimit) return false;
    const next = timelineRef.zoomBy(factor, clientY);
    if (next == null && newGesture) {
      hourZoomPastLimit = true;
      return false;
    }
    return true;
  }

  let shownHourHeight = DEFAULT_HOUR_HEIGHT;
  let minHourHeight = DEFAULT_HOUR_HEIGHT;
  $: zoomPercent = Math.round((shownHourHeight / DEFAULT_HOUR_HEIGHT) * 100);
  function resetHourZoom() {
    timelineRef?.zoomBy(DEFAULT_HOUR_HEIGHT / shownHourHeight);
  }

  /** Leaving a zoomed grid: the next view starts at the normal size, around the same time. */
  function topMinuteAtDefaultZoom(topMinute) {
    if (topMinute == null) return null;
    const half = (stageEl?.clientHeight || 600) / 2;
    return Math.max(0, topMinute + (half * 60) / timelineRef.getHourHeight() - (half * 60) / DEFAULT_HOUR_HEIGHT);
  }

  function stepScaleFromGesture(target, options = {}) {
    const fromTimeline = scale === 'week' || scale === 'day';
    const toTimeline = target === 'week' || target === 'day';
    transitionToScale(target, {
      ...options,
      ...(fromTimeline ? { topMinute: toTimeline ? (timelineRef?.getTopMinute?.() ?? null) : topMinuteAtDefaultZoom(timelineRef?.getTopMinute?.() ?? null) } : {}),
    });
  }

  function zoomFromKeyboard(dir) {
    if (zoomHours(dir > 0 ? 1.2 : 1 / 1.2)) return;
    const target = stepScale(scale, dir);
    if (target) stepScaleFromGesture(target);
  }

  /* ---------- 1:1 Continuous Touchpad Zoom & Horizontal Swipe ---------- */
  const SCALE_LABEL = { year: 'Jahr', month: 'Monat', week: 'Woche', day: 'Tag' };

  function resetLiveLayerTransform({ springBack = false } = {}) {
    clearTimeout(resetTransformTimer);
    if (!activeLayerEl) return;
    if (springBack && !reducedMotion()) {
      activeLayerEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      activeLayerEl.style.transform = 'translate3d(0, 0, 0) scale(1)';
      resetTransformTimer = setTimeout(() => {
        if (activeLayerEl) {
          activeLayerEl.style.transition = '';
          activeLayerEl.style.transform = '';
          activeLayerEl.style.transformOrigin = '';
        }
      }, 230);
    } else {
      activeLayerEl.style.transition = '';
      activeLayerEl.style.transform = '';
      activeLayerEl.style.transformOrigin = '';
    }
  }

  function finishZoomGesture(settling = false) {
    clearTimeout(zoomSettleTimer);
    const dir = shouldCommitZoom(zoomIntent, { settling });
    const target = dir ? stepScale(scale, dir) : null;
    const ctx = zoomAnchorCtx;
    const handoffScale = liveZoomScale;
    const handoffOrigin = zoomOrigin;
    zoomIntent = 0;
    liveZoomScale = 1;
    zoomAnchorCtx = null;
    zoomHint = null;

    if (target) {
      zoomLockUntil = Date.now() + 340;
      resetLiveLayerTransform({ springBack: false });
      stepScaleFromGesture(target, { ...(ctx || {}), origin: handoffOrigin, fromScale: handoffScale });
    } else {
      resetLiveLayerTransform({ springBack: true });
    }
  }

  function finishSwipeGesture(settling = false) {
    clearTimeout(swipeSettleTimer);
    const dir = shouldCommitSwipe(swipeAccumX, { settling });
    swipeAccumX = 0;
    swipeHintDir = 0;

    if (dir !== 0) {
      swipeInertiaUntil = Date.now() + 420;
      resetLiveLayerTransform({ springBack: false });
      shiftPeriod(dir, { animate: true });
    } else {
      resetLiveLayerTransform({ springBack: true });
    }
  }

  function resolveZoomAnchorAtPoint(x, y) {
    const el = typeof document !== 'undefined' ? document.elementFromPoint(x, y) : null;
    if (scale === 'year') {
      const card = el?.closest?.('[data-month-index]');
      if (card) {
        const mIdx = Number(card.getAttribute('data-month-index'));
        if (Number.isFinite(mIdx)) {
          return {
            anchor: dateKey(new Date(year, mIdx, 1)),
            rect: card.getBoundingClientRect(),
          };
        }
      }
      return { anchor: dateKey(new Date(year, month, 1)), rect: null };
    }
    if (scale === 'month') {
      const dayCell = el?.closest?.('[data-key]');
      const rowEl = el?.closest?.('[data-week-row]');
      if (dayCell) {
        return {
          anchor: dayCell.getAttribute('data-key'),
          rect: rowEl?.getBoundingClientRect?.() || dayCell.getBoundingClientRect(),
        };
      }
      return { anchor: selectedDate || anchorDate, rect: null };
    }
    if (scale === 'week') {
      const col = el?.closest?.('[data-day-key]');
      if (col) {
        return {
          anchor: col.getAttribute('data-day-key'),
          rect: col.getBoundingClientRect(),
          topMinute: timelineRef?.getTopMinute?.() ?? null,
        };
      }
      const fallbackDay = weekDays.includes(today) ? today : anchorDate;
      return { anchor: fallbackDay, rect: null, topMinute: timelineRef?.getTopMinute?.() ?? null };
    }
    return { anchor: anchorDate, rect: null, topMinute: timelineRef?.getTopMinute?.() ?? null };
  }

  function onStageWheel(event) {
    const nowTs = Date.now();

    // 0) Alt + Wheel in Week/Day adjusts vertical hour density directly
    if (event.altKey && !event.ctrlKey && !event.metaKey && (scale === 'week' || scale === 'day')) {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const discrete = isDiscreteMouseWheel(event, event.deltaY);
      const factor = wheelZoomFactor(normalizeWheelDelta(event, event.deltaY), discrete);
      timelineRef?.zoomBy?.(factor, event.clientY);
      return;
    }

    // 1) Continuous 1:1 Touchpad Pinch / Ctrl+Cmd + Wheel Semantic Microscope Zoom
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const discrete = isDiscreteMouseWheel(event, event.deltaY);
      if (nowTs < zoomLockUntil) {
        // Absorb trailing inertia of a pinch that just crossed a scale boundary.
        if (!discrete) zoomLockUntil = Math.max(zoomLockUntil, nowTs + 110);
        return;
      }
      if (event.deltaY === 0) return;

      if (zoomIntent === 0) {
        const factor = wheelZoomFactor(normalizeWheelDelta(event, event.deltaY), discrete);
        if (zoomHours(factor, event.clientY)) return;
      }

      if (zoomIntent === 0) {
        zoomAnchorCtx = resolveZoomAnchorAtPoint(event.clientX, event.clientY);
        if (zoomAnchorCtx?.rect) {
          zoomOrigin = computeOriginPercent(zoomAnchorCtx.rect);
        } else {
          const stageRect = stageEl?.getBoundingClientRect();
          if (stageRect && stageRect.width > 0 && stageRect.height > 0) {
            const ox = Math.max(8, Math.min(92, Math.round(((event.clientX - stageRect.left) / stageRect.width) * 100)));
            const oy = Math.max(8, Math.min(92, Math.round(((event.clientY - stageRect.top) / stageRect.height) * 100)));
            zoomOrigin = `${ox}% ${oy}%`;
          } else {
            zoomOrigin = '50% 50%';
          }
        }
      }

      // Discrete mouse wheel (Ctrl + notched wheel): 1 deliberate click zooms 1 scale cleanly!
      if (discrete) {
        const dir = event.deltaY < 0 ? 1 : -1;
        const target = stepScale(scale, dir);
        zoomIntent = 0;
        liveZoomScale = 1;
        zoomHint = null;
        if (target) {
          zoomLockUntil = nowTs + 320;
          const ctx = zoomAnchorCtx || resolveZoomAnchorAtPoint(event.clientX, event.clientY);
          zoomAnchorCtx = null;
          stepScaleFromGesture(target, { ...(ctx || {}), origin: zoomOrigin });
        } else {
          zoomAnchorCtx = null;
        }
        return;
      }

      // Continuous trackpad pinch: responsive 2.2x gain so a natural 2-finger pinch
      // expands directly toward the focal cell/week and commits cleanly without feeling heavy.
      const clampedDelta = Math.max(-52, Math.min(52, -event.deltaY * 2.2));
      zoomIntent += clampedDelta;

      const canZoomIn = stepScale(scale, 1) !== null;
      const canZoomOut = stepScale(scale, -1) !== null;
      const liveScale = computeInteractiveZoomScale(zoomIntent, { canZoomIn, canZoomOut });
      liveZoomScale = liveScale;

      if (activeLayerEl && !reducedMotion()) {
        clearTimeout(resetTransformTimer);
        activeLayerEl.style.transition = 'none';
        activeLayerEl.style.transformOrigin = zoomOrigin;
        activeLayerEl.style.transform = `scale(${liveScale})`;
      }

      const previewDir = zoomIntent > 32 ? 1 : zoomIntent < -32 ? -1 : 0;
      const previewTarget = previewDir ? stepScale(scale, previewDir) : null;
      if (previewTarget) {
        const pct = Math.min(100, Math.round((Math.abs(zoomIntent) / 145) * 100));
        zoomHint = { fromLabel: SCALE_LABEL[scale], toLabel: SCALE_LABEL[previewTarget], pct };
      } else if (zoomHint) {
        zoomHint = null;
      }

      if (shouldCommitZoom(zoomIntent, { settling: false }) !== 0) {
        finishZoomGesture(false);
        return;
      }

      clearTimeout(zoomSettleTimer);
      zoomSettleTimer = setTimeout(() => finishZoomGesture(true), 120);
      return;
    }

    // 2) Shift + Wheel => direct horizontal period navigation
    if (event.shiftKey) {
      const primary = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(primary) < 4) return;
      event.preventDefault();
      if (nowTs < swipeInertiaUntil) return;
      swipeInertiaUntil = nowTs + 360;
      shiftPeriod(primary > 0 ? 1 : -1, { animate: true });
      return;
    }

    // 3) Laptop Touchpad 2-Finger Horizontal Swipe ("Wischen" left <-> right)
    // Week mode owns 1:1 horizontal tape scrolling in SpatialTimeline; never hijack it here.
    if (scale === 'week') return;
    if (Math.abs(event.deltaX) >= 2 && Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.25) {
      event.preventDefault();
      if (nowTs < swipeInertiaUntil) {
        // Absorb trailing trackpad momentum until fingers stop or inertia decays
        if (Math.abs(event.deltaX) > 4) swipeInertiaUntil = Math.max(swipeInertiaUntil, nowTs + 140);
        return;
      }

      swipeAccumX += event.deltaX;
      const offsetX = computeInteractiveSwipeOffset(swipeAccumX);

      if (activeLayerEl && !reducedMotion()) {
        activeLayerEl.style.transition = 'none';
        activeLayerEl.style.transform = `translate3d(${offsetX}px, 0, 0)`;
      }

      const nextHint = swipeAccumX > 26 ? 1 : swipeAccumX < -26 ? -1 : 0;
      if (nextHint !== swipeHintDir) swipeHintDir = nextHint;

      if (shouldCommitSwipe(swipeAccumX, { settling: false }) !== 0) {
        finishSwipeGesture(false);
        return;
      }

      clearTimeout(swipeSettleTimer);
      swipeSettleTimer = setTimeout(() => finishSwipeGesture(true), 95);
    }
  }

  // Touchscreen 1:1 horizontal swipe support (for Day & Year; Week has its own infinite tape)
  function onStagePointerDown(event) {
    if (event.pointerType !== 'touch' || scale === 'week' || (scale === 'month' && monthsSideways)) return;
    touchSwipe = { id: event.pointerId, x0: event.clientX, y0: event.clientY, locked: false, dx: 0 };
  }

  function onStagePointerMove(event) {
    if (!touchSwipe || event.pointerId !== touchSwipe.id) return;
    const dx = event.clientX - touchSwipe.x0;
    const dy = event.clientY - touchSwipe.y0;
    if (!touchSwipe.locked) {
      if (Math.abs(dy) > 14 && Math.abs(dy) >= Math.abs(dx)) {
        touchSwipe = null;
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        touchSwipe.locked = true;
      } else {
        return;
      }
    }
    touchSwipe.dx = dx;
    const visual = computeInteractiveSwipeOffset(-dx);
    if (activeLayerEl && !reducedMotion()) {
      activeLayerEl.style.transition = 'none';
      activeLayerEl.style.transform = `translate3d(${visual}px, 0, 0)`;
    }
    swipeHintDir = dx < -26 ? 1 : dx > 26 ? -1 : 0;
  }

  function onStagePointerUp(event) {
    if (!touchSwipe || event.pointerId !== touchSwipe.id) return;
    const { locked, dx } = touchSwipe;
    touchSwipe = null;
    swipeHintDir = 0;
    if (!locked) return;
    if (Math.abs(dx) >= 56) {
      resetLiveLayerTransform({ springBack: false });
      shiftPeriod(dx < 0 ? 1 : -1, { animate: true });
    } else {
      resetLiveLayerTransform({ springBack: true });
    }
  }

  function shiftPeriod(delta, { animate = false } = {}) {
    if (!delta) return;
    if (animate && scale === 'month' && monthsSideways && pagerRef) {
      pagerRef.turn(delta);
      return;
    }
    if (animate) {
      startDualLayerTransition(delta > 0 ? 'shift-next' : 'shift-prev', '50% 50%', 460);
      hapticTap(6);
    }
    const next = shiftAnchorByScale(anchorDate, scale, delta);
    setCalendarAnchor(next);
  }

  function goToday() {
    if (isAwayFromToday) {
      const dir = anchorDate < today ? 'shift-next' : 'shift-prev';
      startDualLayerTransition(dir, '50% 50%', 460);
      hapticTap(7);
    }
    // Reset tape windows cleanly to today's week / month
    lastTapeAnchor = '';
    setCalendarAnchor(today);
    // Already the anchor, only the tape had moved on: back to it by hand.
    if (anchorDate === today) followAnchor();
  }

  function openDay(key, rect = null, topMinute = null) {
    transitionToScale('day', { anchor: key, rect, topMinute });
  }

  /* ---------- Keyboard Shortcuts ---------- */
  let lastKey = '';
  let lastKeyAt = 0;
  function onWindowKeydown(event) {
    const prevKey = lastKey;
    const prevAt = lastKeyAt;
    lastKey = event.key;
    lastKeyAt = Date.now();
    if (event.defaultPrevented || event.altKey) return;
    const t = event.target;
    if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    if (addOpen || planOpen || appointmentDraft || quick || peek || sessionPeek || lessonPeek || editHomework || editExam) return;
    if (typeof document !== 'undefined' && document.querySelector('[role="dialog"], .focus-mode, [role="listbox"]')) return;
    if (prevKey.toLowerCase() === 'g' && Date.now() - prevAt < 1200) return;

    // Ctrl/Cmd and + or - stay with the browser: that is its own page zoom.
    if (event.ctrlKey || event.metaKey) return;

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const scaleMap = { y: 'year', m: 'month', w: 'week', d: 'day' };
    if (scaleMap[key]) {
      event.preventDefault();
      transitionToScale(scaleMap[key]);
    } else if (key === '+' || key === '-') {
      event.preventDefault();
      zoomFromKeyboard(key === '-' ? -1 : 1);
    } else if (key === 't') {
      event.preventDefault();
      goToday();
    } else if (key === 'ArrowLeft' || key === 'j') {
      event.preventDefault();
      shiftPeriod(-1, { animate: true });
    } else if (key === 'ArrowRight' || key === 'k') {
      event.preventDefault();
      shiftPeriod(1, { animate: true });
    } else if (key === 'c') {
      event.preventDefault();
      openQuickCentered();
    }
  }

  /* ---------- Creation & Peek Actions (same underlying data layer) ---------- */
  function openQuickCentered(kind = '', date = '') {
    peek = null;
    sessionPeek = null;
    const r = stageEl?.getBoundingClientRect();
    quickDraft = null;
    quick = {
      x: r ? r.left + r.width / 2 - 170 : 280,
      y: r ? r.top + 80 : 140,
      date: date || selectedDate || anchorDate,
      start: '',
      minutes: 60,
      kind: kind || (scale === 'week' || scale === 'day' ? 'session' : 'homework'),
    };
  }

  function openQuickAtSlot(detail) {
    peek = null;
    sessionPeek = null;
    quickDraft = null;
    quick = {
      x: detail.x ?? 320,
      y: detail.y ?? 160,
      date: detail.date,
      start: detail.start || '',
      minutes: detail.minutes || 60,
      kind: detail.kind || 'session',
    };
  }

  function openQuickOnMonthDay(event, key) {
    setCalendarSelected(key);
    const r = event.currentTarget?.getBoundingClientRect?.();
    peek = null;
    sessionPeek = null;
    quickDraft = null;
    quick = {
      x: event.clientX || (r ? r.left + r.width / 2 : 300),
      y: event.clientY || (r ? r.top + 24 : 160),
      date: key,
      start: '',
      minutes: 60,
      kind: 'homework',
    };
  }

  function updateQuickFromGhost(detail) {
    if (!quick) return;
    quick = {
      ...quick,
      date: detail.date ?? quick.date,
      start: detail.start ?? quick.start,
      minutes: detail.minutes ?? quick.minutes,
      ...(detail.x != null ? { x: detail.x } : {}),
      ...(detail.y != null ? { y: detail.y } : {}),
    };
  }

  function closeQuick() {
    quick = null;
    quickDraft = null;
  }

  function quickMore(d) {
    closeQuick();
    if (d.kind === 'event') {
      appointmentDraft = d;
      return;
    }
    if (d.kind === 'session') {
      planSession = null;
      planDate = d.date;
      planStart = d.start || '';
      planTitle = d.title;
      planMinutes = d.minutes;
      planModule = d.moduleId || '';
      planOpen = true;
      return;
    }
    addKind = d.kind;
    addDate = d.date;
    addTitle = d.title;
    addModule = d.moduleId || '';
    addTime = d.kind === 'exam' ? d.start || '' : '';
    addOpen = true;
  }

  function openAdd(kind = 'session', date = null) {
    const targetDate = date || selectedDate || anchorDate;
    if (kind === 'event') {
      openQuickCentered('event', targetDate);
      return;
    }
    if (kind === 'session') {
      openPlanDialog({ date: targetDate, start: '' });
      return;
    }
    addKind = kind;
    addDate = targetDate;
    addTitle = '';
    addModule = '';
    addTime = '';
    addOpen = true;
  }

  function openPlanDialog({ date, start, minutes = 0 }) {
    closeQuick();
    peek = null;
    sessionPeek = null;
    planHomeworkId = null;
    planExamId = null;
    planTitle = '';
    planMinutes = minutes;
    planModule = '';
    planSession = null;
    planDate = date || anchorDate;
    planStart = start || '';
    planOpen = true;
  }

  function openSessionDialog(session) {
    planHomeworkId = null;
    planExamId = null;
    planSession = session;
    planDate = '';
    planStart = '';
    planOpen = true;
  }

  function openPeek(detail) {
    quick = null;
    sessionPeek = null;
    peek = detail;
  }

  function openSessionPeek(detail) {
    const session = detail?.session || detail;
    if (!session?.id) return;
    quick = null;
    peek = null;
    sessionPeek = {
      id: session.id,
      x: detail?.x ?? window.innerWidth / 2,
      y: detail?.y ?? window.innerHeight / 3,
    };
  }

  let lessonPeek = null; // {lesson, date, x, y}
  function openLessonPeek(detail) {
    quick = null;
    peek = null;
    sessionPeek = null;
    lessonPeek = detail;
  }
  function addSubjectHomework({ date, moduleId }) {
    openAdd('homework', date);
    addModule = moduleId;
  }
  function addForLesson({ lesson, date }) {
    const moduleId = lesson.moduleId || '';
    addSubjectHomework({ date: (moduleId && nextLessonDateForModule($appState, moduleId, date)) || date, moduleId });
  }

  function onMonthEntryClick(event, entry) {
    if (entry.kind === 'external') {
      if (entry.raw) openExternalEvent(entry.raw);
      return;
    }
    const id = entry.id.slice(2);
    if (entry.kind === 'session') {
      const s = ($appState.sessions || []).find((x) => x.id === id);
      if (s) openSessionPeek({ session: s, x: event.clientX, y: event.clientY });
      return;
    }
    openPeek({ kind: entry.kind === 'hw' ? 'homework' : 'exam', id, x: event.clientX, y: event.clientY });
  }

  function peekEdit({ kind, item }) {
    if (kind === 'exam') editExam = item;
    else editHomework = item;
  }

  function peekPlan({ kind, item }) {
    planHomeworkId = kind === 'homework' ? item.id : null;
    planExamId = kind === 'exam' ? item.id : null;
    planTitle = '';
    planMinutes = kind === 'homework' ? Number(item.estimateMinutes) || 0 : 0;
    planModule = item.moduleId || '';
    planSession = null;
    planDate = '';
    planStart = '';
    planOpen = true;
  }
</script>

<svelte:window on:keydown={onWindowKeydown} />

<div class="cal-page cal-workspace">
  <h1 class="sr-only">Kalender</h1>

  <!-- Clean, restrained Workspace Header -->
  <header class="ws-bar">
    <div class="ws-left">
      <button
        class="bar-btn today-btn"
        class:away={isAwayFromToday}
        type="button"
        on:click={goToday}
      >
        Heute
      </button>

      <div class="nav-pair" role="group" aria-label="Zeitraum wechseln">
        <button
          class="nav-btn"
          type="button"
          aria-label="Zurück"
          title="Zurück (←)"
          on:click={() => shiftPeriod(-1, { animate: true })}
        >
          <Icon name="chevronLeft" size={16} />
        </button>
        <button
          class="nav-btn"
          type="button"
          aria-label="Weiter"
          title="Weiter (→)"
          on:click={() => shiftPeriod(1, { animate: true })}
        >
          <Icon name="chevronRight" size={16} />
        </button>
      </div>

      <h2 class="period-title" aria-live="polite">
        <span>{periodTitle}</span>
        {#if periodMeta}
          <span class="period-meta mono">{periodMeta}</span>
        {/if}
      </h2>
    </div>

    <div class="ws-right">
      {#if scale === 'week' || scale === 'day'}
        <div class="ws-density" class:engaged={fullDay || zoomPercent !== 100}>
          <button
            class="density-btn full-day"
            class:active={fullDay}
            type="button"
            aria-pressed={fullDay}
            aria-label="24 h, Ganzen Tag zeigen"
            title={fullDay ? 'Nur meine Zeiten zeigen' : 'Ganzen Tag zeigen (00–24 Uhr)'}
            on:click={() => calendarPrefs.update((p) => ({ ...p, fullDay: !fullDay }))}
          >
            24 h
          </button>
          <span class="density-sep" aria-hidden="true"></span>
          <div class="zoom-ctl" role="group" aria-label="Stundenhöhe">
            <button class="density-icon" type="button" aria-label="Verkleinern" title="Verkleinern (-)" disabled={shownHourHeight <= minHourHeight + 0.5} on:click={() => timelineRef?.zoomBy(1 / 1.25)}><Icon name="minus" size={13} /></button>
            <button class="zoom-pct mono" type="button" aria-label={`Zoom ${zoomPercent} %, zurücksetzen`} title="Zurücksetzen. Auch mit Ctrl + Mausrad oder zwei Fingern" on:click={resetHourZoom}>{zoomPercent} %</button>
            <button class="density-icon" type="button" aria-label="Vergrössern" title="Vergrössern (+)" disabled={shownHourHeight >= MAX_HOUR_HEIGHT - 0.5} on:click={() => timelineRef?.zoomBy(1.25)}><Icon name="plus" size={13} /></button>
          </div>
        </div>
      {/if}
      <div
        class="scale-seg"
        role="group"
        aria-label="Kalender-Skala"
        style={`--idx:${Math.max(0, SCALE_TABS.findIndex((t) => t.id === scale))}`}
      >
        <span class="seg-thumb" aria-hidden="true"></span>
        {#each SCALE_TABS as tab (tab.id)}
          <button
            class="seg-btn"
            class:active={scale === tab.id}
            type="button"
            aria-pressed={scale === tab.id}
            on:click={() => transitionToScale(tab.id === 'year' && scale === 'year' ? 'month' : tab.id)}
          >
            {tab.label}
          </button>
        {/each}
      </div>
    </div>
  </header>

  <!-- Dual-Layer Apple Calendar-Style Spatial Stage -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="spatial-stage"
    bind:this={stageEl}
    on:pointerdown={onStagePointerDown}
    on:pointermove={onStagePointerMove}
    on:pointerup={onStagePointerUp}
    on:pointercancel={onStagePointerUp}
  >
    {#if zoomHint}
      <div class="zoom-pill" aria-live="polite">
        <span class="zp-from">{zoomHint.fromLabel}</span>
        <span class="zp-arrow" aria-hidden="true">→</span>
        <span class="zp-to">{zoomHint.toLabel}</span>
        <span class="zp-track" aria-hidden="true"><i style={`transform:scaleX(${zoomHint.pct / 100})`}></i></span>
      </div>
    {/if}
    {#if hourZoomLabel && !zoomHint}
      <div class="zoom-pill" aria-live="polite"><span class="zp-to">{hourZoomLabel}</span></div>
    {/if}
    {#if swipeHintDir !== 0}
      <div class="swipe-cue" class:left={swipeHintDir < 0} class:right={swipeHintDir > 0} aria-hidden="true">
        <Icon name={swipeHintDir < 0 ? 'chevronLeft' : 'chevronRight'} size={18} />
      </div>
    {/if}
    {#if transition}
      {#key transition.seq}
        <div
          class="stage-layer leaving {transition.kind}"
          style={`transform-origin:${transition.origin};--from-scale:${transition.fromScale ?? 1};`}
          aria-hidden="true"
        >
          {#if transition.from.scale === 'year'}
            <YearGrid months={transition.from.yearMonths} selectedDate={transition.from.selectedDate} />
          {:else if transition.from.scale === 'month'}
            <SpatialMonthGrid
              firstWeekStart={transition.from.monthTapeStart}
              weeks={transition.from.weeks}
              {weekdayLabels}
              selected={transition.from.selectedDate}
              year={transition.from.year}
              month={transition.from.month}
              fixed={monthsSideways}
              appStateData={$appState}
              entriesForFn={entriesForMonthDay}
              dayMenuFn={dayMenu}
            />
          {:else}
            <SpatialTimeline
              mode={transition.from.scale === 'day' ? 'day' : 'week'}
              anchor={transition.from.anchorDate}
              weekStart={transition.from.weekStart}
              {categories}
              hourHeight={transition.from.hourHeight}
              initialTopMinute={transition.from.topMinute}
            />
          {/if}
        </div>
      {/key}
    {/if}

    {#key layerSeq}
      <div
        bind:this={activeLayerEl}
        class="stage-layer active {transition ? `entering ${transition.kind}` : ''}"
        style={transition ? `transform-origin:${transition.origin};` : ''}
      >
        {#if scale === 'year'}
          <YearGrid
            months={yearMonths}
            {selectedDate}
            on:openMonth={(e) => transitionToScale('month', { anchor: dateKey(new Date(e.detail.year, e.detail.monthIndex, 1)), rect: e.detail.rect })}
            on:selectDay={(e) => setCalendarSelected(e.detail.key)}
            on:openDay={(e) => transitionToScale('day', { anchor: e.detail.key, rect: e.detail.rect })}
          />
        {:else if scale === 'month' && monthsSideways}
          <MonthPager
            bind:this={pagerRef}
            {weekdayLabels}
            selected={selectedDate}
            {year}
            {month}
            appStateData={$appState}
            entriesForFn={entriesForMonthDay}
            dayMenuFn={dayMenu}
            on:turn={(e) => setCalendarAnchor(shiftAnchorByScale(anchorDate, 'month', e.detail))}
            on:select={(e) => setCalendarSelected(e.detail)}
            on:entryClick={(e) => onMonthEntryClick(e.detail.event, e.detail.entry)}
            on:dayClick={(e) => openQuickOnMonthDay(e.detail.event, e.detail.key)}
            on:openDay={(e) => openDay(e.detail)}
            on:openWeek={(e) => transitionToScale('week', { anchor: e.detail.anchor, rect: e.detail.rect })}
          />
        {:else if scale === 'month'}
          <SpatialMonthGrid
            firstWeekStart={effectiveMonthStart}
            {weeks}
            {weekdayLabels}
            selected={selectedDate}
            {year}
            {month}
            appStateData={$appState}
            entriesForFn={entriesForMonthDay}
            dayMenuFn={dayMenu}
            on:select={(e) => setCalendarSelected(e.detail)}
            on:entryClick={(e) => onMonthEntryClick(e.detail.event, e.detail.entry)}
            on:dayClick={(e) => openQuickOnMonthDay(e.detail.event, e.detail.key)}
            on:openDay={(e) => openDay(e.detail)}
            on:openWeek={(e) => transitionToScale('week', { anchor: e.detail.anchor, rect: e.detail.rect })}
            on:monthTapeShift={onMonthTapeShift}
          />
        {:else if scale === 'week'}
          <SpatialTimeline
            bind:this={timelineRef}
            bind:shownHourHeight
            bind:minHourHeight
            on:lesson={(e) => openLessonPeek(e.detail)}
            on:lessonHomework={(e) => addForLesson(e.detail)}
            mode="week"
            anchor={anchorDate}
            weekStart={effectiveWeekStart}
            {categories}
            {ghost}
            {hourHeight}
            on:hourHeight={(e) => setHourHeight(e.detail)}
            initialTopMinute={preservedTopMinute}
            on:tapeShift={onWeekTapeShift}
            on:quickAddKind={(e) => openAdd(e.detail.kind, e.detail.date)}
            on:openDay={(e) => openDay(e.detail.key, e.detail.rect, e.detail.topMinute)}
            on:openSession={(e) => openSessionPeek(e.detail)}
            on:editSession={(e) => openSessionDialog(e.detail)}
            on:editExam={(e) => (editExam = e.detail)}
            on:openFullCreate={(e) => openPlanDialog(e.detail)}
            on:newAppointment={(e) => openQuickAtSlot({ ...e.detail, kind: 'event' })}
            on:peek={(e) => openPeek(e.detail)}
            on:newSlot={(e) => openQuickAtSlot(e.detail)}
            on:updateGhost={(e) => updateQuickFromGhost(e.detail)}
          />
        {:else}
          <SpatialTimeline
            bind:this={timelineRef}
            bind:shownHourHeight
            bind:minHourHeight
            on:lesson={(e) => openLessonPeek(e.detail)}
            on:lessonHomework={(e) => addForLesson(e.detail)}
            mode="day"
            anchor={anchorDate}
            {categories}
            {ghost}
            {hourHeight}
            on:hourHeight={(e) => setHourHeight(e.detail)}
            initialTopMinute={preservedTopMinute}
            on:openSession={(e) => openSessionPeek(e.detail)}
            on:editSession={(e) => openSessionDialog(e.detail)}
            on:editExam={(e) => (editExam = e.detail)}
            on:openFullCreate={(e) => openPlanDialog(e.detail)}
            on:newAppointment={(e) => openQuickAtSlot({ ...e.detail, kind: 'event' })}
            on:peek={(e) => openPeek(e.detail)}
            on:newSlot={(e) => openQuickAtSlot(e.detail)}
            on:updateGhost={(e) => updateQuickFromGhost(e.detail)}
            on:quickAddKind={(e) => openAdd(e.detail.kind, e.detail.date)}
          />
        {/if}
      </div>
    {/key}
  </div>
</div>

<!-- Shared Dialogs & Popovers -->
<HomeworkDialog
  open={addOpen && addKind === 'homework'}
  initialDate={addDate}
  initialTitle={addTitle}
  initialModuleId={addModule}
  on:close={() => (addOpen = false)}
/>
<ExamDialog
  open={addOpen && addKind === 'exam'}
  initialDate={addDate}
  initialTitle={addTitle}
  initialTime={addTime}
  initialModuleId={addModule}
  on:close={() => (addOpen = false)}
/>

{#if peek}
  {#key peek.kind + peek.id + peek.x + peek.y}
    <EventPeek
      kind={peek.kind}
      id={peek.id}
      x={peek.x}
      y={peek.y}
      on:close={() => (peek = null)}
      on:edit={(e) => peekEdit(e.detail)}
      on:plan={(e) => peekPlan(e.detail)}
    />
  {/key}
{/if}

{#if sessionPeek}
  {#key sessionPeek.id + sessionPeek.x + sessionPeek.y}
    <SessionPeek
      id={sessionPeek.id}
      x={sessionPeek.x}
      y={sessionPeek.y}
      on:close={() => (sessionPeek = null)}
      on:edit={(e) => openSessionDialog(e.detail)}
    />
  {/key}
{/if}

{#if lessonPeek}
  {#key lessonPeek}
    <LessonPeek
      {...lessonPeek}
      on:close={() => (lessonPeek = null)}
      on:homework={(e) => addSubjectHomework(e.detail)}
      on:peek={(e) => openPeek(e.detail)}
    />
  {/key}
{/if}

<HomeworkDialog open={!!editHomework} homework={editHomework} on:close={() => (editHomework = null)} />
<ExamDialog open={!!editExam} exam={editExam} on:close={() => (editExam = null)} />

{#if quick}
  <QuickAdd
    x={quick.x}
    y={quick.y}
    date={quick.date}
    start={quick.start}
    minutes={quick.minutes}
    kind={quick.kind}
    on:draft={(e) => (quickDraft = e.detail)}
    on:close={closeQuick}
    on:more={(e) => quickMore(e.detail)}
  />
{/if}

{#if appointmentDraft}
  <AppointmentDialog
    date={appointmentDraft.date}
    start={appointmentDraft.start}
    minutes={appointmentDraft.minutes}
    initialTitle={appointmentDraft.title}
    initialLocation={appointmentDraft.location}
    initialDescription={appointmentDraft.description}
    on:close={() => (appointmentDraft = null)}
  />
{/if}

{#if planOpen}
  <PlanSessionDialog
    open
    session={planSession}
    homeworkId={planHomeworkId}
    examId={planExamId}
    date={planDate}
    start={planStart}
    initialTitle={planTitle}
    initialMinutes={planMinutes}
    moduleId={planModule}
    on:close={() => {
      planOpen = false;
      planSession = null;
      planHomeworkId = null;
      planExamId = null;
    }}
  />
{/if}

<style>
  .cal-workspace {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
    background: var(--frame);
  }

  .ws-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 50px;
    padding: 8px 18px;
    border-bottom: 1px solid var(--rule);
    background: var(--frame);
    flex: none;
  }
  @media (max-width: 899.98px) {
    .ws-bar {
      flex-wrap: wrap;
      padding: 8px 12px;
    }
  }
  .ws-left,
  .ws-right {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .ws-left {
    flex: 1 1 auto;
  }
  .ws-right {
    flex: none;
  }
  .nav-pair {
    display: inline-flex;
    gap: 2px;
  }
  .nav-btn {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .nav-btn:active,
  .bar-btn:active,
  .density-btn:active,
  .density-icon:active:not(:disabled),
  .zoom-pct:active {
    transform: scale(0.97);
  }
  .bar-btn {
    height: 28px;
    padding: 0 11px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .nav-btn:disabled,
  .density-icon:disabled {
    opacity: 0.32;
    cursor: default;
  }

  /* Quiet, recessed density controls (24 h + hour zoom) */
  .ws-density {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 28px;
    padding: 0 3px;
    border-radius: 8px;
    opacity: 0.72;
    transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .ws-density.engaged,
  .ws-density:focus-within {
    opacity: 1;
    background: var(--surface-2);
  }
  .density-btn {
    height: 22px;
    padding: 0 7px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: 0.72rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .density-btn.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .density-sep {
    width: 1px;
    height: 12px;
    margin: 0 2px;
    background: var(--rule);
    flex: none;
  }
  .zoom-ctl {
    display: inline-flex;
    align-items: center;
    flex: none;
  }
  .density-icon {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
    transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .zoom-pct {
    min-width: 40px;
    height: 22px;
    padding: 0 3px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink-3);
    font-size: 0.7rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .ws-density.engaged .zoom-pct {
    color: var(--ink-2);
  }
  @media (hover: hover) and (pointer: fine) {
    .nav-btn:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
    .bar-btn:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
    .ws-density:hover {
      opacity: 1;
      background: var(--surface-2);
    }
    .density-btn:hover,
    .density-icon:hover:not(:disabled),
    .zoom-pct:hover {
      background: var(--surface);
      color: var(--ink);
    }
  }
  .density-btn:focus-visible,
  .density-icon:focus-visible,
  .zoom-pct:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  @media (max-width: 1099.98px) {
    .zoom-pct {
      display: none;
    }
  }
  @media (max-width: 959.98px) {
    .zoom-ctl,
    .density-sep {
      display: none;
    }
  }
  .full-day {
    flex: none;
    white-space: nowrap;
  }
  .bar-btn.away {
    border-color: color-mix(in srgb, var(--accent) 36%, var(--rule));
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .period-title {
    margin: 0 0 0 8px;
    font-family: var(--font-display);
    font-size: 1.1875rem;
    font-weight: 500;
    letter-spacing: -0.02em;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    animation: title-glide 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes title-glide {
    from { opacity: 0; transform: translate3d(0, 6px, 0); }
  }
  .period-meta {
    margin-left: 8px;
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--surface-2);
    font-size: 0.7rem;
    font-weight: 500;
    color: var(--ink-2);
    vertical-align: middle;
  }

  .scale-group {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .scale-seg {
    position: relative;
    flex: none;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding: 2px;
    border-radius: 9px;
    background: var(--surface-2);
    border: 1px solid var(--rule-soft);
  }
  .seg-thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: calc((100% - 4px) / 4);
    border-radius: 7px;
    background: var(--seg-thumb);
    box-shadow: var(--card-shadow);
    transform: translate3d(calc(var(--idx, 0) * 100%), 0, 0);
    transition: transform 220ms var(--ease-out);
    pointer-events: none;
  }
  .seg-btn {
    position: relative;
    z-index: 1;
    height: 26px;
    padding: 0 11px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: color 140ms var(--ease-out), transform 90ms var(--ease-out);
  }
  .seg-btn:active {
    transform: scale(0.95);
  }
  .seg-btn.active {
    color: var(--ink);
    font-weight: 600;
  }

  @media (min-width: 900px) and (max-width: 1099.98px) {
    .seg-btn {
      padding: 0 8px;
    }
  }

  /* Dual-Layer Apple Calendar-Style Spatial Stage (composite-only: transform + opacity) */
  .spatial-stage {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: var(--frame);
  }
  .zoom-pill {
    position: absolute;
    left: 50%;
    bottom: 18px;
    z-index: 30;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid var(--rule-strong);
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(12px);
    box-shadow: var(--shadow-2);
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--ink);
    pointer-events: none;
    animation: zp-in 140ms var(--ease-out) both;
  }
  @keyframes zp-in {
    from { opacity: 0; transform: translate(-50%, 6px) scale(0.95); }
  }
  .zp-from { color: var(--ink-2); }
  .zp-arrow { color: var(--ink-3); }
  .zp-to { font-weight: 600; color: var(--ink); }
  .zp-track {
    width: 34px;
    height: 3px;
    border-radius: 999px;
    background: var(--rule);
    overflow: hidden;
  }
  .zp-track i {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--accent);
    transform-origin: left center;
  }

  .swipe-cue {
    position: absolute;
    top: 50%;
    z-index: 30;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    margin-top: -17px;
    border-radius: 50%;
    border: 1px solid var(--rule-strong);
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(10px);
    box-shadow: var(--shadow-1);
    color: var(--ink);
    pointer-events: none;
    animation: cue-in 120ms var(--ease-out) both;
  }
  .swipe-cue.left { left: 14px; }
  .swipe-cue.right { right: 14px; }
  @keyframes cue-in {
    from { opacity: 0; transform: scale(0.86); }
  }

  .stage-layer {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--frame);
  }
  .stage-layer.leaving {
    z-index: 2;
    pointer-events: none;
    will-change: transform, opacity;
  }
  .stage-layer.active {
    z-index: 1;
  }
  .stage-layer.active.entering {
    z-index: 3;
    will-change: transform, opacity;
  }
  /* On Zoom OUT, keep the shrinking child view ON TOP so it visibly collapses
     back into the parent scale underneath (Apple Calendar / iOS depth order). */
  .stage-layer.leaving.zoom-out {
    z-index: 4;
  }
  .stage-layer.active.entering.zoom-out {
    z-index: 2;
  }

  /* Microscope Zoom IN: camera dives into hovered origin as incoming detail expands to fit */
  .stage-layer.leaving.zoom-in {
    animation: sp-leave-zoom-in 380ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .stage-layer.entering.zoom-in {
    animation: sp-enter-zoom-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  @keyframes sp-leave-zoom-in {
    from { opacity: 1; transform: scale(var(--from-scale, 1)); }
    to { opacity: 0; transform: scale(1.95); }
  }
  @keyframes sp-enter-zoom-in {
    from { opacity: 0; transform: scale(0.58); }
    to { opacity: 1; transform: scale(1); }
  }

  /* Microscope Zoom OUT: child collapses cleanly back into its parent cell/week underneath */
  .stage-layer.leaving.zoom-out {
    animation: sp-leave-zoom-out 380ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .stage-layer.entering.zoom-out {
    animation: sp-enter-zoom-out 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  @keyframes sp-leave-zoom-out {
    from { opacity: 1; transform: scale(var(--from-scale, 1)); }
    to { opacity: 0; transform: scale(0.56); }
  }
  @keyframes sp-enter-zoom-out {
    from { opacity: 0; transform: scale(1.75); }
    to { opacity: 1; transform: scale(1); }
  }

  /* True edge-to-edge push transitions (zero fade-to-white slide gap) */
  .stage-layer.leaving.shift-next {
    animation: sp-push-leave-left 440ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .stage-layer.entering.shift-next {
    box-shadow: -12px 0 28px color-mix(in srgb, var(--ink) 8%, transparent);
    animation: sp-push-enter-right 440ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .stage-layer.leaving.shift-prev {
    animation: sp-push-leave-right 440ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .stage-layer.entering.shift-prev {
    box-shadow: 12px 0 28px color-mix(in srgb, var(--ink) 8%, transparent);
    animation: sp-push-enter-left 440ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  @keyframes sp-push-leave-left {
    from { transform: translate3d(0, 0, 0); }
    to { transform: translate3d(-100%, 0, 0); }
  }
  @keyframes sp-push-enter-right {
    from { transform: translate3d(100%, 0, 0); }
    to { transform: translate3d(0, 0, 0); }
  }
  @keyframes sp-push-leave-right {
    from { transform: translate3d(0, 0, 0); }
    to { transform: translate3d(100%, 0, 0); }
  }
  @keyframes sp-push-enter-left {
    from { transform: translate3d(-100%, 0, 0); }
    to { transform: translate3d(0, 0, 0); }
  }

  .nav-btn:focus-visible,
  .bar-btn:focus-visible,
  .seg-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  @media (prefers-reduced-motion: reduce) {
    .seg-thumb,
    .stage-layer {
      transition: none;
      animation: none !important;
    }
  }
</style>
