<script>
  import { onMount, tick } from 'svelte';
  import { appState, updateHomework, updateExam, updateSession, openHomework, toggleHomework } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { monthModel } from '../data/calendar.js';
  import { formatMonth, formatDate, todayKey, weekdayShort, relativeDayLabel, addDays, parseDateKey } from '../data/dates.js';
  import { upcomingDeadlines } from '../data/deadlines.js';
  import { weekKeys, agendaModel, formatMinutes, dayLoad, freeDayFor, lessonsOnDate } from '../data/planning.js';
  import { lessonLabel } from '../data/schedule.js';
  import { toast } from '../stores/toast.js';
  import { calendarPrefs } from '../stores/viewPrefs.js';
  import { moveToDate } from '../services/calendarMoves.js';
  import { route, replacePath } from '../router.js';
  import { downloadIcs } from '../services/calendarExport.js';
  import Icon from '../components/Icon.svelte';
  import { rowMenu } from '../stores/contextMenu.js';
  import WeekPlanner from '../components/WeekPlanner.svelte';
  import CalendarSyncChip from '../components/CalendarSyncChip.svelte';
  import PhoneDaySchedule from '../components/PhoneDaySchedule.svelte';
  import PlanSessionDialog from '../components/PlanSessionDialog.svelte';
  import QuickAdd from '../components/QuickAdd.svelte';
  import CalendarToggles from '../components/CalendarToggles.svelte';
  import EventPeek from '../components/EventPeek.svelte';
  import ExamDialog from '../components/ExamDialog.svelte';
  import HomeworkDialog from '../components/HomeworkDialog.svelte';
  import { mobileMode } from '../stores/mobile.js';
  import { moduleColorMap, moduleColor as colorOf } from '../data/moduleColors.js';
  import { now as clockNow } from '../stores/clock.js';

  const VIEWS = [
    { id: 'day', label: 'Tag' },
    { id: 'week', label: 'Woche' },
    { id: 'month', label: 'Monat' },
    { id: 'agenda', label: 'Agenda' },
  ];

  const initialDate = new Date();
  let year = initialDate.getFullYear();
  let month = initialDate.getMonth();
  let selected = todayKey();
  let weekAnchor = todayKey();
  let phoneDayLayout = 'timeline'; // 'timeline' | 'grid'
  let addOpen = false;
  let addKind = 'homework';
  let addDate = selected;
  let menuOpen = false;

  // Session dialog: edit one, or plan a new one at a date/time.
  let planOpen = false;
  let planSession = null;
  let planDate = '';
  let planStart = '';
  let planTitle = '';
  let planMinutes = 0;
  let planModule = '';
  let addTitle = '';
  let addModule = '';
  let addTime = '';

  // Quick add beside the pointer (Google-Calendar style).
  let quick = null; // {x, y, date, start, minutes, kind}
  let quickDraft = null;
  $: ghost = quick && quickDraft && quickDraft.kind !== 'homework' && quickDraft.start ? quickDraft : null;
  function gridNew(detail) {
    if (detail?.x == null) {
      planNew(detail);
      return;
    }
    menuOpen = false;
    quickDraft = null;
    quick = { x: detail.x, y: detail.y, date: detail.date, start: detail.start || '', minutes: detail.minutes || 60, kind: 'session' };
  }
  function monthQuick(event, key) {
    selected = key;
    const r = event.currentTarget.getBoundingClientRect();
    const x = event.clientX || r.left + r.width / 2;
    const y = event.clientY || r.top + 20;
    quickDraft = null;
    quick = { x, y, date: key, start: '', minutes: 60, kind: 'homework' };
  }
  function closeQuick() {
    quick = null;
    quickDraft = null;
  }
  function quickMore(d) {
    closeQuick();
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

  // A view from the address (?view=) wins once; Svelte orders this before "view".
  let routeView = null;
  // Phones start on the day, larger screens on the week.
  $: todayNow = new Date($clockNow);
  $: today = todayKey(todayNow);
  $: view = routeView || (VIEWS.some((v) => v.id === $calendarPrefs.view) ? $calendarPrefs.view : $mobileMode ? 'agenda' : 'week');
  $: weeks = monthModel(year, month, $appState, todayNow);
  $: selectedHomework = ($appState.homework || []).filter((h) => h.dueDate === selected);
  $: selectedExams = ($appState.exams || []).filter((e) => e.date === selected);
  $: selectedSessions = ($appState.sessions || []).filter((s) => s.date === selected);
  $: selectedLessons = lessonsOnDate($planningState, selected);
  $: deadlines = upcomingDeadlines($appState, { limit: 6, now: todayNow });
  $: monthName = new Intl.DateTimeFormat('de-CH', { month: 'long' }).format(new Date(year, month, 1));
  $: weekdayLabels = weeks[0].map((d) => weekdayShort(new Date(d.key + 'T00:00:00')));
  $: monthEntries = weeks
    .flat()
    .filter((day) => isInMonth(day.key))
    .reduce(
      (acc, day) => ({ homework: acc.homework + day.homework.length, exams: acc.exams + day.exams.length, sessions: acc.sessions + day.sessions.length }),
      { homework: 0, exams: 0, sessions: 0 },
    );
  $: weekDays = weekKeys(weekAnchor);
  $: weekTitle = weekRangeLabel(weekDays);
  $: weekNumber = isoWeekNumber(weekDays[0]);
  $: agenda = agendaModel($appState, today, 14, todayNow);
  $: dayTitle = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' }).format(parseDateKey(weekAnchor));
  $: dayShortTitle = new Intl.DateTimeFormat('de-CH', { weekday: 'short', day: 'numeric', month: 'long' }).format(parseDateKey(weekAnchor));
  $: dayRelative = relativeDayLabel(weekAnchor, todayNow);
  $: activeDayLoad = dayLoad($planningState, weekAnchor, todayNow);
  $: activeDayFree = freeDayFor($planningState.settings, weekAnchor);
  $: isAwayFromToday =
    (view === 'day' && weekAnchor !== today) ||
    (view === 'week' && !weekDays.includes(today)) ||
    (view === 'month' && (year !== todayNow.getFullYear() || month !== todayNow.getMonth() || selected !== today));
  $: phoneHeading = view === 'agenda' ? 'Agenda' : view === 'week' ? `KW ${weekNumber}` : formatMonth(year, month);
  /** Day view: the week as a strip with one mark per kind of entry. */
  $: strip = weekDays.map((key) => ({
    key,
    wd: weekdayShort(parseDateKey(key)),
    num: Number(key.slice(8)),
    isToday: key === today,
    exam: ($appState.exams || []).some((e) => e.date === key),
    due: ($appState.homework || []).some((h) => !h.done && h.dueDate === key),
    session: ($appState.sessions || []).some((s) => s.date === key && s.status === 'planned'),
  }));
  $: prevLabel = view === 'day' ? 'Vorheriger Tag' : view === 'week' ? 'Vorherige Woche' : 'Vorheriger Monat';
  $: nextLabel = view === 'day' ? 'Nächster Tag' : view === 'week' ? 'Nächste Woche' : 'Nächster Monat';

  // #/calendar?session=<id> opens that session; ?date=<key> jumps to its week;
  // ?plan=today opens "Lernzeit planen"; ?view=week|month|agenda switches.
  $: if ($route.name === 'calendar' && ($route.query?.session || $route.query?.date || $route.query?.plan || $route.query?.view)) {
    const q = $route.query;
    replacePath('/calendar');
    if (VIEWS.some((v) => v.id === q.view)) {
      routeView = q.view;
      setView(q.view);
    }
    if (q.plan) planNew({ date: todayKey(), start: '' });
    if (q.date && parseDateKey(q.date)) jumpTo(q.date);
    if (q.session) {
      const s = ($appState.sessions || []).find((x) => x.id === q.session);
      if (s) {
        if (s.date) jumpTo(s.date);
        openSession(s);
      }
    }
  }

  // Desktop: the page fills the window; only the calendar scrolls inside.
  let pageEl;
  let pageHeight = 0;
  let winWidth = typeof window === 'undefined' ? 1280 : window.innerWidth;
  function measure() {
    winWidth = window.innerWidth;
    if (!pageEl) return;
    const scroller = pageEl.closest('.main-wrap');
    const fixedFrame = scroller && getComputedStyle(scroller).position === 'fixed';
    if (!fixedFrame || winWidth < 900) {
      pageHeight = 0;
      return;
    }
    const top = pageEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const pad = (parseFloat(getComputedStyle(pageEl.closest('main') || pageEl.parentElement).paddingBottom) || 0) + (parseFloat(getComputedStyle(scroller).paddingBottom) || 0);
    pageHeight = Math.max(480, Math.floor(scroller.clientHeight - top - pad));
  }
  onMount(() => {
    tick().then(measure);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });
  $: if (pageEl && !$mobileMode) tick().then(measure);

  // Right-hand panel: mini month, the chosen day, next deadlines.
  $: wideEnough = winWidth >= 1100;
  $: sideOpen = wideEnough && $calendarPrefs.side !== false;
  // The side panel's width: drag its left edge, or arrow keys on it.
  const SIDE_MIN = 220;
  const SIDE_MAX = 420;
  const SIDE_DEFAULT = 264;
  let sideResize = null;
  $: sideWidth = Math.min(SIDE_MAX, Math.max(SIDE_MIN, Number($calendarPrefs.sideWidth) || SIDE_DEFAULT));
  function setSideWidth(px) {
    const next = Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, px)));
    calendarPrefs.update((prefs) => ({ ...prefs, sideWidth: next }));
  }
  function sideResizeDown(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    sideResize = { x: event.clientX, width: sideWidth };
    const move = (e) => setSideWidth(sideResize.width + (sideResize.x - e.clientX));
    const up = () => {
      sideResize = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }
  function sideResizeKey(event) {
    const step = event.shiftKey ? 40 : 16;
    if (event.key === 'ArrowLeft') setSideWidth(sideWidth + step);
    else if (event.key === 'ArrowRight') setSideWidth(sideWidth - step);
    else if (event.key === 'Home') setSideWidth(SIDE_MIN);
    else if (event.key === 'End') setSideWidth(SIDE_MAX);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
  function toggleSide() {
    calendarPrefs.update((prefs) => ({ ...prefs, side: prefs.side === false }));
  }
  let miniOffset = 0;
  $: miniDate = new Date(year, month + miniOffset, 1);
  $: miniYear = miniDate.getFullYear();
  $: miniMonth = miniDate.getMonth();
  $: miniPrefix = `${miniYear}-${String(miniMonth + 1).padStart(2, '0')}`;
  $: miniWeeks = monthModel(miniYear, miniMonth, $appState, todayNow);
  $: sideKey = view === 'month' ? selected : weekAnchor;
  $: sideHomework = ($appState.homework || []).filter((h) => h.dueDate === sideKey);
  $: sideExams = ($appState.exams || []).filter((e) => e.date === sideKey);
  $: sideSessions = ($appState.sessions || []).filter((s) => s.date === sideKey).sort((a, b) => String(a.start || '99').localeCompare(String(b.start || '99')));
  $: sideLessons = lessonsOnDate($planningState, sideKey);
  function pickDate(key) {
    jumpTo(key);
  }

  // Weekend: one rule for the week grid and the day strip.
  $: weekendBusy = weekDays.slice(5).some(
    (key) =>
      ($appState.exams || []).some((e) => e.date === key) ||
      ($appState.homework || []).some((h) => !h.done && h.dueDate === key) ||
      ($appState.sessions || []).some((s) => s.date === key),
  );
  $: showWeekend = $calendarPrefs.weekend === true || weekendBusy || weekDays.slice(5).includes(weekAnchor);
  $: stripDays = showWeekend ? strip : strip.slice(0, 5);

  function jumpTo(key) {
    miniOffset = 0;
    weekAnchor = key;
    selected = key;
    const d = parseDateKey(key);
    year = d.getFullYear();
    month = d.getMonth();
  }

  function shiftWeek(delta) {
    jumpTo(addDays(weekAnchor, delta * 7));
  }

  function isoWeekNumber(key) {
    const d = parseDateKey(key);
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  }

  function weekRangeLabel(keys) {
    const a = parseDateKey(keys[0]);
    const b = parseDateKey(keys[6]);
    const fmt = (d, opts) => new Intl.DateTimeFormat('de-CH', opts).format(d);
    if (a.getMonth() === b.getMonth()) return `${a.getDate()}.–${b.getDate()}. ${fmt(b, { month: 'long', year: 'numeric' })}`;
    return `${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  /** Flexible marks — new item kinds only need one entry here. */
  function marksFor(day) {
    const out = [];
    if (day.homework?.length) out.push({ kind: 'hw', icon: 'homework', label: `${day.homework.length} Hausaufgaben`, count: day.homework.length });
    if (day.exams?.length) out.push({ kind: 'exam', icon: 'exams', label: `${day.exams.length} Prüfungen`, count: day.exams.length });
    if (day.sessions?.length) out.push({ kind: 'session', icon: 'plan', label: `${day.sessions.length} Lernzeiten`, count: day.sessions.length });
    return out;
  }

  // Month: drag an entry onto another day (mouse or pen). A plain click still
  // opens quick add on the day; a drag swallows that click.
  let monthDrag = null;
  let monthDropKey = '';
  let swallowClick = false;
  function entryDown(event, entry, fromKey) {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    monthDrag = { entry, fromKey, x: event.clientX, y: event.clientY, moving: false };
  }
  function dayKeyAt(x, y) {
    const el = typeof document !== 'undefined' ? document.elementFromPoint(x, y)?.closest?.('.cal-page .grid .day[data-key]') : null;
    return el?.getAttribute('data-key') || '';
  }
  function monthDragMove(event) {
    if (!monthDrag) return;
    if (!monthDrag.moving && Math.hypot(event.clientX - monthDrag.x, event.clientY - monthDrag.y) < 6) return;
    monthDrag.moving = true;
    monthDrag = monthDrag;
    monthDropKey = dayKeyAt(event.clientX, event.clientY);
  }
  function monthDragUp() {
    if (!monthDrag) return;
    const { entry, fromKey, moving } = monthDrag;
    const to = monthDropKey;
    monthDrag = null;
    monthDropKey = '';
    if (!moving) return;
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 0);
    if (!to || to === fromKey) return;
    moveEntry(entry, fromKey, to);
  }
  function moveEntry(entry, from, to) {
    const kind = entry.kind === 'hw' ? 'homework' : entry.kind;
    if (moveToDate(kind, entry.id.slice(2), to).ok) selected = to;
  }
  // Phone agenda: overdue work first, and homework ticks off with one tap.
  $: overdue = $openHomework.filter((h) => h.dueDate && h.dueDate < todayKey(new Date($clockNow)));
  function tick1(hw) {
    toggleHomework(hw.id);
    toast(`«${hw.title}» erledigt`, { action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) } });
  }
  function entryClick(event, entry) {
    event.stopPropagation();
    if (swallowClick) return;
    const id = entry.id.slice(2);
    if (entry.kind === 'session') {
      const session = ($appState.sessions || []).find((x) => x.id === id);
      if (session) openSession(session);
      return;
    }
    openPeek({ kind: entry.kind === 'hw' ? 'homework' : 'exam', id, x: event.clientX, y: event.clientY });
  }
  /** Links to a homework or test inside the calendar open the quick view instead. */
  function peekLink(event, kind, id) {
    event.preventDefault();
    const r = event.currentTarget.getBoundingClientRect();
    const keyboard = event.detail === 0;
    openPeek({ kind, id, x: keyboard ? r.left : event.clientX, y: keyboard ? r.top + 20 : event.clientY });
  }
  function dayClick(event, key) {
    if (swallowClick) return;
    monthQuick(event, key);
  }

  /** Month cell on larger screens: up to two titles, then "+ n". */
  $: colors = moduleColorMap($appState.modules || []);
  function entriesFor(day) {
    return [
      ...day.exams.map((e) => ({ kind: 'exam', id: `e-${e.id}`, title: e.title, time: e.time || '', color: colorOf(colors, e.moduleId, 'var(--ev-exam)') })),
      ...[...day.sessions]
        .sort((a, b) => String(a.start || '99').localeCompare(String(b.start || '99')))
        .map((s) => ({ kind: 'session', id: `s-${s.id}`, title: s.title || 'Lernzeit', time: s.start || '', color: colorOf(colors, s.moduleId, 'var(--ev-session)') })),
      ...day.homework.map((h) => ({ kind: 'hw', id: `h-${h.id}`, title: h.title, time: '', color: colorOf(colors, h.moduleId, 'var(--ev-homework)') })),
    ];
  }

  function moduleCode(id) {
    return ($appState.modules || []).find((m) => m.id === id)?.code || '';
  }

  function setView(value) {
    routeView = value;
    calendarPrefs.update((prefs) => ({ ...prefs, view: value }));
  }

  function setAgenda(value) {
    calendarPrefs.update((prefs) => ({ ...prefs, agenda: value }));
  }

  function shift(delta) {
    miniOffset = 0;
    if (view === 'day') {
      jumpTo(addDays(weekAnchor, delta));
      return;
    }
    if (view === 'week') {
      weekAnchor = addDays(weekAnchor, delta * 7);
      const d = parseDateKey(weekAnchor);
      year = d.getFullYear();
      month = d.getMonth();
      return;
    }
    const d = new Date(year, month + delta, 1);
    year = d.getFullYear();
    month = d.getMonth();
  }

  function openDay(key) {
    jumpTo(key);
    setView('day');
  }

  // Day view on touch: a horizontal swipe moves one day.
  let swipeStart = null;
  function swipeDown(event) {
    if (event.pointerType !== 'touch') return;
    swipeStart = { x: event.clientX, y: event.clientY };
  }
  function swipeUp(event) {
    if (!swipeStart) return;
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50) shift(dx < 0 ? 1 : -1);
  }

  function goToday() {
    miniOffset = 0;
    const d = new Date();
    year = d.getFullYear();
    month = d.getMonth();
    selected = todayKey();
    weekAnchor = todayKey();
  }

  /** Right-click on a day of the month: open it or add something on that day. */
  function dayMenu(key) {
    return {
      label: formatDate(key, 'long'),
      items: () => [
        { label: 'Tag öffnen', icon: 'calendar', run: () => openDay(key) },
        { separator: true },
        { label: 'Lernzeit planen', icon: 'plan', run: () => openAdd('session', key) },
        { label: 'Hausaufgabe hier', icon: 'homework', run: () => ((selected = key), openAdd('homework', key)) },
        { label: 'Prüfung hier', icon: 'exams', run: () => ((selected = key), openAdd('exam', key)) },
      ],
    };
  }

  // Notion-style keys on the desktop calendar. They stay quiet while typing,
  // while a dialog or menu is open, and right after G (G then M/A moves away).
  let lastKey = '';
  let lastKeyAt = 0;
  function calendarKey(event) {
    const prevKey = lastKey;
    const prevAt = lastKeyAt;
    lastKey = event.key;
    lastKeyAt = Date.now();
    if ($mobileMode || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const t = event.target;
    if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    if (addOpen || planOpen || quick || menuOpen) return;
    if (typeof document !== 'undefined' && document.querySelector('[role="dialog"], .focus-mode, [role="listbox"]')) return;
    if (prevKey.toLowerCase() === 'g' && Date.now() - prevAt < 1200) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const views = { d: 'day', w: 'week', m: 'month', a: 'agenda' };
    if (views[key]) {
      event.preventDefault();
      setView(views[key]);
    } else if (key === 't') {
      event.preventDefault();
      goToday();
    } else if (view !== 'agenda' && (key === 'j' || key === 'ArrowLeft')) {
      event.preventDefault();
      shift(-1);
    } else if (view !== 'agenda' && (key === 'k' || key === 'ArrowRight')) {
      event.preventDefault();
      shift(1);
    } else if (key === 'c') {
      event.preventDefault();
      keyQuick();
    } else if ((view === 'day' || view === 'week') && (key === '+' || key === '=' || key === '-')) {
      event.preventDefault();
      zoomBy(key === '-' ? -1 : 1);
    }
  }
  // Time density in day and week: 100 % fits the school day; more shows
  // fewer hours, taller, and the grid scrolls.
  const ZOOMS = [1, 1.25, 1.5, 2, 3];
  $: zoom = ZOOMS.includes(Number($calendarPrefs.zoom)) ? Number($calendarPrefs.zoom) : 1;
  function zoomBy(step) {
    const i = Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + step));
    calendarPrefs.update((prefs) => ({ ...prefs, zoom: ZOOMS[i] }));
  }
  function keyQuick() {
    const r = pageEl?.querySelector('.cal-layout')?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 - 190 : 200;
    const y = r ? r.top + 80 : 160;
    const date = view === 'day' ? weekAnchor : view === 'week' ? (weekDays.includes(today) ? today : weekDays[0]) : selected;
    quickDraft = null;
    quick = { x, y, date, start: '', minutes: 60, kind: view === 'month' || view === 'agenda' ? 'homework' : 'session' };
  }

  function openAdd(kind = 'homework', date = null) {
    menuOpen = false;
    if (kind === 'session') {
      planNew({ date: date || (view === 'day' ? weekAnchor : view === 'week' ? (weekDays.includes(todayKey()) ? todayKey() : weekDays[0]) : selected), start: '' });
      return;
    }
    addKind = kind;
    addDate = date || (view === 'day' ? weekAnchor : selected);
    addTitle = '';
    addModule = '';
    addTime = '';
    addOpen = true;
  }

  // Quick view of a homework or test, beside where it was clicked.
  let peek = null;
  let editHomework = null;
  let editExam = null;
  let planHomeworkId = null;
  let planExamId = null;
  function openPeek(detail) {
    quick = null;
    peek = detail;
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

  function openSession(session) {
    planHomeworkId = null;
    planExamId = null;
    planSession = session;
    planDate = '';
    planStart = '';
    planOpen = true;
  }

  function planNew({ date, start }) {
    planHomeworkId = null;
    planExamId = null;
    planTitle = '';
    planMinutes = 0;
    planModule = '';
    planSession = null;
    planDate = date;
    planStart = start || '';
    planOpen = true;
  }

  function isInMonth(key) {
    return key.slice(0, 7) === `${year}-${String(month + 1).padStart(2, '0')}`;
  }

  function exportWeek() {
    downloadIcs($appState, { from: weekDays[0], to: weekDays[6] });
  }
</script>

<svelte:window on:click={(e) => menuOpen && !e.target.closest?.('.add-menu') && (menuOpen = false)} on:keydown={calendarKey} on:pointermove={monthDragMove} on:pointerup={monthDragUp} on:pointercancel={() => ((monthDrag = null), (monthDropKey = ''))} />

{#if $mobileMode}
  <div class="page phone-cal">
    <header class="phone-cal-head">
      <div class="phone-cal-title-wrap">
        <h1>{phoneHeading}</h1>
      </div>
      <div class="phone-cal-actions">
        <button
          class="phone-today-btn"
          class:away={isAwayFromToday}
          type="button"
          on:click={goToday}
        >
          Heute
        </button>
        <div class="add-menu">
          <button
            class="phone-add-btn"
            type="button"
            aria-label="Eintrag erfassen"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            on:click={() => (menuOpen = !menuOpen)}
          >
            <Icon name="plus" size={19} stroke={2.2} />
          </button>
          {#if menuOpen}
            <div class="menu" role="menu">
              <button role="menuitem" type="button" on:click={() => openAdd('session')}><Icon name="plan" size={16} /> Lernzeit planen</button>
              <button role="menuitem" type="button" on:click={() => openAdd('homework')}><Icon name="homework" size={16} /> Hausaufgabe</button>
              <button role="menuitem" type="button" on:click={() => openAdd('exam')}><Icon name="exams" size={16} /> Prüfung</button>
            </div>
          {/if}
        </div>
      </div>
    </header>

    <div class="phone-views" role="group" aria-label="Ansicht">
      {#each VIEWS as v (v.id)}
        <button
          class="phone-view-seg"
          class:active={view === v.id}
          type="button"
          aria-pressed={view === v.id}
          on:click={() => setView(v.id)}
        >
          {v.label}
        </button>
      {/each}
    </div>

    {#if view === 'day'}
      <div class="phone-strip-card">
        <div class="phone-strip-bar">
          <button class="phone-nav-btn" type="button" aria-label="Vorherige Woche" on:click={() => shiftWeek(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <div class="phone-day-label" aria-live="polite">
            <span class="phone-day-text">{dayShortTitle}</span>
            {#if ['heute', 'morgen', 'gestern'].includes(dayRelative)}
              <span class="phone-day-badge" class:is-today={weekAnchor === today}>{dayRelative}</span>
            {/if}
          </div>
          <button class="phone-nav-btn" type="button" aria-label="Nächste Woche" on:click={() => shiftWeek(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>

        <div class="strip phone-strip" role="group" aria-label="Tag der Woche wählen">
          {#each strip as d (d.key)}
            <button
              class="strip-day"
              class:today={d.isToday}
              class:active={d.key === weekAnchor}
              type="button"
              aria-pressed={d.key === weekAnchor}
              on:click={() => jumpTo(d.key)}
            >
              <span class="sr-only">
                {`${formatDate(d.key, 'long')}${d.isToday ? ', heute' : ''}${d.exam ? ', Prüfung' : ''}${d.due ? ', Hausaufgabe fällig' : ''}${d.session ? ', Lernzeit' : ''}`}
              </span>
              <span class="s-wd" aria-hidden="true">{d.wd}</span>
              <span class="s-num mono" aria-hidden="true">{d.num}</span>
              <span class="s-marks" aria-hidden="true">
                {#if d.exam}<i class="exam"></i>{/if}
                {#if d.due}<i class="due"></i>{/if}
                {#if d.session}<i class="session"></i>{/if}
              </span>
            </button>
          {/each}
        </div>

        <div class="phone-day-meta">
          <span class="phone-cap">
            {#if activeDayFree}
              <span class="cap-ok">{activeDayFree.label || 'Freier Tag'}</span>
            {:else}
              {#if activeDayLoad.plannedMinutes}
                <span>{formatMinutes(activeDayLoad.plannedMinutes)} geplant</span>
                <span class="cap-sep" aria-hidden="true">·</span>
              {/if}
              <span>{activeDayLoad.freeMinutes ? `${formatMinutes(activeDayLoad.freeMinutes)} frei` : 'Keine freie Zeit'}</span>
            {/if}
          </span>
          <div class="day-layout-switch" role="group" aria-label="Tagesdarstellung">
            <button
              type="button"
              class:active={phoneDayLayout === 'timeline'}
              aria-pressed={phoneDayLayout === 'timeline'}
              aria-label="Als Ablauf anzeigen"
              title="Ablauf"
              on:click={() => (phoneDayLayout = 'timeline')}
            >
              <Icon name="menu" size={14} />
            </button>
            <button
              type="button"
              class:active={phoneDayLayout === 'grid'}
              aria-pressed={phoneDayLayout === 'grid'}
              aria-label="Als Zeitraster anzeigen"
              title="Zeitraster"
              on:click={() => (phoneDayLayout = 'grid')}
            >
              <Icon name="calendar" size={14} />
            </button>
          </div>
        </div>
      </div>

      <div class="day-body" on:pointerdown={swipeDown} on:pointerup={swipeUp} on:pointercancel={() => (swipeStart = null)} role="presentation">
        {#if phoneDayLayout === 'timeline'}
          <PhoneDaySchedule
            dateKey={weekAnchor}
            on:open={(e) => openSession(e.detail)}
            on:new={(e) => planNew(e.detail)}
            on:add={(e) => openAdd(e.detail.kind, e.detail.date)}
          />
        {:else}
          <div class="phone-cal-card">
            <WeekPlanner peekable on:peek={(e) => openPeek(e.detail)} mode="day" anchor={weekAnchor} on:open={(e) => openSession(e.detail)} on:new={(e) => planNew(e.detail)} />
          </div>
        {/if}
      </div>
    {:else if view === 'week'}
      <div class="phone-cal-card">
        <div class="phone-sub-bar">
          <button class="phone-nav-btn" type="button" aria-label="Vorherige Woche" on:click={() => shift(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span class="phone-sub-title" aria-live="polite">{weekTitle}</span>
          <button class="phone-nav-btn" type="button" aria-label="Nächste Woche" on:click={() => shift(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        <WeekPlanner peekable on:peek={(e) => openPeek(e.detail)} anchor={weekAnchor} on:open={(e) => openSession(e.detail)} on:new={(e) => planNew(e.detail)} on:day={(e) => openDay(e.detail)} />
      </div>
    {:else if view === 'month'}
      <div class="phone-cal-card">
        <div class="phone-sub-bar">
          <button class="phone-nav-btn" type="button" aria-label="Vorheriger Monat" on:click={() => shift(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span class="phone-sub-summary">
            {monthEntries.homework} Aufg. · {monthEntries.exams} Prüf.{#if monthEntries.sessions}{' · '}{monthEntries.sessions} Lernz.{/if}
          </span>
          <button class="phone-nav-btn" type="button" aria-label="Nächster Monat" on:click={() => shift(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        <div class="weekdays phone-weekdays" aria-hidden="true">
          {#each weekdayLabels as label}<span>{label}</span>{/each}
        </div>
        <div class="grid phone-month-grid">
          {#each weeks as week, wi (wi)}
            {#each week as day (day.key)}
              <button
                class="day phone-month-day"
                class:out={!isInMonth(day.key)}
                class:today={day.isToday}
                class:selected={selected === day.key}
                type="button"
                aria-pressed={selected === day.key}
                on:click={() => (selected = day.key)}
                on:dblclick={() => openDay(day.key)}
              >
                <span class="sr-only">
                  {`${formatDate(day.key, 'long')}${day.isToday ? ', heute' : ''}${day.homework.length ? `, ${day.homework.length} Hausaufgaben` : ''}${day.exams.length ? `, ${day.exams.length} Prüfungen` : ''}${day.sessions.length ? `, ${day.sessions.length} Lernzeiten` : ''}`}
                </span>
                <span class="num mono" aria-hidden="true">{Number(day.key.slice(8, 10))}</span>
                <span class="phone-dots" aria-hidden="true">
                  {#if day.exams.length}<i class="exam"></i>{/if}
                  {#if day.homework.length}<i class="hw"></i>{/if}
                  {#if day.sessions.length}<i class="session"></i>{/if}
                </span>
              </button>
            {/each}
          {/each}
        </div>
      </div>

      <section class="day-panel phone-cal-card phone-selected-day" aria-labelledby="day-title">
        <div class="phone-sel-head">
          <div>
            <h2 id="day-title">{formatDate(selected, 'long')}</h2>
            {#if relativeDayLabel(selected)}
              <span class="muted small">{relativeDayLabel(selected)}{selectedLessons.length ? ` · ${selectedLessons.length} Lektionen` : ''}</span>
            {:else if selectedLessons.length}
              <span class="muted small">{selectedLessons.length} Lektionen</span>
            {/if}
          </div>
          <button class="btn btn-sm" type="button" on:click={() => openDay(selected)}>Tag öffnen</button>
        </div>

        {#if selectedHomework.length || selectedExams.length || selectedSessions.length || selectedLessons.length}
          <div class="phone-sel-list">
            {#each selectedExams as exam (exam.id)}
              <a class="item" href={`#/exams?id=${exam.id}`} on:click={(e) => peekLink(e, 'exam', exam.id)}>
                <span class="kind exam" title="Prüfung"><Icon name="exams" size={16} /><span class="sr-only">Prüfung:</span></span>
                <span class="item-title">{exam.title}</span>
                {#if exam.time || moduleCode(exam.moduleId)}<span class="muted small mono">{exam.time || moduleCode(exam.moduleId)}</span>{/if}
              </a>
            {/each}
            {#each selectedSessions as se (se.id)}
              <button class="item as-btn" class:done={se.status !== 'planned'} type="button" on:click={() => openSession(se)}>
                <span class="kind session" title="Lernzeit"><Icon name="plan" size={16} /><span class="sr-only">Lernzeit:</span></span>
                <span class="item-title">{se.title || 'Lernzeit'}</span>
                <span class="muted small mono">{se.start || ''} {formatMinutes(se.minutes)}</span>
              </button>
            {/each}
            {#each selectedHomework as hw (hw.id)}
              <a class="item" href={`#/homework?id=${hw.id}`} on:click={(e) => peekLink(e, 'homework', hw.id)} class:done={hw.done}>
                <span class="kind hw" title="Hausaufgabe"><Icon name="homework" size={16} /><span class="sr-only">Hausaufgabe:</span></span>
                <span class="item-title">{hw.title}</span>
                {#if hw.done}<span class="muted small">erledigt</span>{/if}
              </a>
            {/each}
            {#if !selectedHomework.length && !selectedExams.length && !selectedSessions.length && selectedLessons.length}
              {#each selectedLessons.slice(0, 4) as l (l.id)}
                <div class="item lesson-preview">
                  <span class="muted small mono">{l.start}</span>
                  <span class="item-title">{lessonLabel($planningState, l)}</span>
                  {#if l.room}<span class="muted small">{l.room}</span>{/if}
                </div>
              {/each}
            {/if}
          </div>
        {:else}
          <p class="muted small phone-sel-empty">Nichts an diesem Tag.</p>
        {/if}

        <div class="phone-quick-adds">
          <button class="btn btn-sm" type="button" on:click={() => openAdd('session', selected)}><Icon name="plus" size={13} /> Lernzeit</button>
          <button class="btn btn-sm" type="button" on:click={() => openAdd('homework', selected)}><Icon name="plus" size={13} /> Hausaufgabe</button>
          <button class="btn btn-sm" type="button" on:click={() => openAdd('exam', selected)}><Icon name="plus" size={13} /> Prüfung</button>
        </div>
      </section>
    {:else}
      <div class="phone-cal-card">
        {#if overdue.length}
          <div class="phone-agenda-top overdue-top">
            <span>Überfällig · {overdue.length}</span>
          </div>
          <ul class="ag-items overdue-list">
            {#each overdue as hw (hw.id)}
              <li class="ag-check-row">
                <button class="ag-check" type="button" aria-label={`${hw.title} erledigt`} on:click={() => tick1(hw)}><Icon name="check" size={14} /></button>
                <a class="item" href={`#/homework?id=${hw.id}`} on:click={(e) => peekLink(e, 'homework', hw.id)}><span class="item-title">{hw.title}</span><span class="when small late">{relativeDayLabel(hw.dueDate)}</span></a>
              </li>
            {/each}
          </ul>
        {/if}
        <div class="phone-agenda-top">
          <span>Nächste 14 Tage</span>
        </div>
        <ol class="agenda phone-agenda">
          {#each agenda as day (day.key)}
            <li class="ag-day" class:today={day.isToday}>
              <div class="ag-date">
                <strong>{relativeDayLabel(day.key) || weekdayShort(parseDateKey(day.key))}</strong>
                <span class="mono muted small">{formatDate(day.key, 'short')}</span>
                {#if day.freeDay}<span class="free">{day.freeDay.label || 'Frei'}</span>{/if}
              </div>
              <ul class="ag-items">
                {#each day.exams as ex (ex.id)}
                  <li><a class="item" href={`#/exams?id=${ex.id}`} on:click={(e) => peekLink(e, 'exam', ex.id)}><span class="kind exam"><Icon name="exams" size={16} /></span><span class="item-title">{ex.title}</span><span class="when small mono">{ex.time || ''}</span></a></li>
                {/each}
                {#each day.sessions as se (se.id)}
                  <li>
                    <button class="item as-btn" class:done={se.status !== 'planned'} type="button" on:click={() => openSession(se)}>
                      <span class="kind session"><Icon name="plan" size={16} /></span>
                      <span class="item-title">{se.title || 'Lernzeit'}</span>
                      <span class="when small"><span class="mono">{se.start || 'ohne Zeit'}</span><span>{formatMinutes(se.minutes)}</span></span>
                    </button>
                  </li>
                {/each}
                {#each day.due as hw (hw.id)}
                  <li class="ag-check-row">
                    <button class="ag-check" type="button" aria-label={`${hw.title} erledigt`} on:click={() => tick1(hw)}><Icon name="check" size={14} /></button>
                    <a class="item" href={`#/homework?id=${hw.id}`} on:click={(e) => peekLink(e, 'homework', hw.id)}><span class="item-title">{hw.title}</span><span class="when small">fällig</span></a>
                  </li>
                {/each}
                {#if !day.exams.length && !day.sessions.length && !day.due.length}
                  <li class="muted small ag-empty">{day.lessons.length ? `${day.lessons.length} Lektionen, sonst nichts geplant.` : 'Nichts geplant.'}</li>
                {/if}
              </ul>
            </li>
          {/each}
        </ol>
      </div>
    {/if}

    <section class="phone-deadlines" aria-labelledby="deadlines-title">
      <div class="section-title">
        <h2 id="deadlines-title">Nächste Fristen</h2>
        <button class="btn btn-sm btn-ghost" type="button" on:click={exportWeek} title="Diese Woche als .ics-Datei für andere Kalender">
          <Icon name="download" size={14} /> Export (.ics)
        </button>
      </div>
      {#if deadlines.length}
        <div class="phone-cal-card list">
          {#each deadlines as d (d.kind + d.item.id)}
            <a class="item" href={`#/${d.kind === 'exam' ? 'exams' : 'homework'}?id=${d.item.id}`}>
              <span class="kind" class:exam={d.kind === 'exam'} class:hw={d.kind !== 'exam'} title={d.kind === 'exam' ? 'Prüfung' : 'Hausaufgabe'}>
                <Icon name={d.kind === 'exam' ? 'exams' : 'homework'} size={16} />
                <span class="sr-only">{d.kind === 'exam' ? 'Prüfung:' : 'Hausaufgabe:'}</span>
              </span>
              <span class="item-title">{d.item.title}</span>
              <span class="when small">
                <span class="mono">{formatDate(d.date, 'short')}</span>
                <span class="rel" class:overdue={d.days < 0}>{relativeDayLabel(d.date)}</span>
              </span>
            </a>
          {/each}
        </div>
      {:else}
        <p class="muted small">Keine offenen Fristen.</p>
      {/if}
    </section>
  </div>
{:else}
<div class="page cal-page" bind:this={pageEl} style={pageHeight ? `height:${pageHeight}px` : ''}>
  <h1 class="sr-only">Kalender</h1>
  <header class="cal-bar">
    <div class="bar-left">
      {#if view !== 'agenda'}
        <div class="nav-pair">
          <button class="nav-btn" type="button" aria-label={prevLabel} title={prevLabel} on:click={() => shift(-1)}><Icon name="chevronLeft" size={17} /></button>
          <button class="nav-btn" type="button" aria-label={nextLabel} title={nextLabel} on:click={() => shift(1)}><Icon name="chevronRight" size={17} /></button>
        </div>
      {/if}
      <button class="btn btn-sm today-btn" class:away={isAwayFromToday} type="button" on:click={goToday}>Heute</button>
      <h2 class="period" aria-live="polite">
        {#if view === 'day'}{dayTitle}{#if ['heute', 'morgen', 'gestern'].includes(dayRelative)} <span class="kw">{dayRelative}</span>{/if}
        {:else if view === 'week'}{weekTitle} <span class="kw">KW {weekNumber}</span>
        {:else if view === 'month'}{formatMonth(year, month)}
        {:else}Nächste 14 Tage{/if}
      </h2>
    </div>
    <div class="bar-right">
      <div class="segmented views" role="group" aria-label="Ansicht">
        {#each VIEWS as v (v.id)}
          <button class="seg" class:active={view === v.id} type="button" aria-pressed={view === v.id} on:click={() => setView(v.id)}>{v.label}</button>
        {/each}
      </div>
      {#if view === 'day' || view === 'week'}
        <div class="zoom" role="group" aria-label="Zeitachse zoomen">
          <button class="icon-btn" type="button" aria-label="Verkleinern" title="Verkleinern (−)" disabled={zoom === ZOOMS[0]} on:click={() => zoomBy(-1)}><Icon name="minus" size={15} /></button>
          <button class="zoom-val mono" type="button" title="Auf den Schultag einpassen" aria-label={`Zoom ${Math.round(zoom * 100)} %, zurücksetzen`} on:click={() => calendarPrefs.update((p) => ({ ...p, zoom: 1 }))}>{Math.round(zoom * 100)} %</button>
          <button class="icon-btn" type="button" aria-label="Vergrössern" title="Vergrössern (+)" disabled={zoom === ZOOMS[ZOOMS.length - 1]} on:click={() => zoomBy(1)}><Icon name="plus" size={15} /></button>
        </div>
      {/if}
      {#if !sideOpen}<CalendarSyncChip />{/if}
      {#if wideEnough}
        <button
          class="icon-btn side-toggle"
          class:active={sideOpen}
          type="button"
          aria-pressed={sideOpen}
          aria-label="Seitenleiste zeigen"
          title={sideOpen ? 'Seitenleiste ausblenden' : 'Seitenleiste zeigen'}
          on:click={toggleSide}
        >
          <Icon name="sidebar" size={17} />
        </button>
      {/if}
      <div class="add-menu">
        <button class="btn btn-primary btn-sm" type="button" aria-label="Eintrag erfassen" aria-haspopup="menu" aria-expanded={menuOpen} on:click={() => (menuOpen = !menuOpen)}>
          <Icon name="plus" size={15} /> Erfassen
        </button>
        {#if menuOpen}
          <div class="menu" role="menu">
            <button role="menuitem" type="button" on:click={() => openAdd('session')}><Icon name="plan" size={15} /> Lernzeit planen</button>
            <button role="menuitem" type="button" on:click={() => openAdd('homework')}><Icon name="homework" size={15} /> Hausaufgabe</button>
            <button role="menuitem" type="button" on:click={() => openAdd('exam')}><Icon name="exams" size={15} /> Prüfung</button>
          </div>
        {/if}
      </div>
    </div>
  </header>

  <div class="cal-layout" class:with-side={sideOpen} style:--side-w={`${sideWidth}px`}>
  <div class="calendar card" class:fill-view={view !== 'agenda'}>
    {#if view === 'day'}
      <div class="strip" style={`--strip-cols:${stripDays.length}`} role="group" aria-label="Tag der Woche wählen">
        {#each stripDays as d (d.key)}
          <button
            class="strip-day"
            class:today={d.isToday}
            class:active={d.key === weekAnchor}
            type="button"
            aria-pressed={d.key === weekAnchor}
            on:click={() => jumpTo(d.key)}
          >
            <span class="sr-only">
              {`${formatDate(d.key, 'long')}${d.isToday ? ', heute' : ''}${d.exam ? ', Prüfung' : ''}${d.due ? ', Hausaufgabe fällig' : ''}${d.session ? ', Lernzeit' : ''}`}
            </span>
            <span class="s-wd" aria-hidden="true">{d.wd}</span>
            <span class="s-num mono" aria-hidden="true">{d.num}</span>
            <span class="s-marks" aria-hidden="true">
              {#if d.exam}<i class="exam"></i>{/if}
              {#if d.due}<i class="due"></i>{/if}
              {#if d.session}<i class="session"></i>{/if}
            </span>
          </button>
        {/each}
      </div>
      <div class="day-body" on:pointerdown={swipeDown} on:pointerup={swipeUp} on:pointercancel={() => (swipeStart = null)} role="presentation">
        <WeekPlanner peekable on:peek={(e) => openPeek(e.detail)} mode="day" fill {ghost} anchor={weekAnchor} on:open={(e) => openSession(e.detail)} on:new={(e) => gridNew(e.detail)} />
      </div>
    {:else if view === 'week'}
      <WeekPlanner peekable on:peek={(e) => openPeek(e.detail)} fill {ghost} anchor={weekAnchor} on:open={(e) => openSession(e.detail)} on:new={(e) => gridNew(e.detail)} on:day={(e) => openDay(e.detail)} />
    {:else if view === 'month'}
      <div class="weekdays" aria-hidden="true">
        {#each weekdayLabels as label}<span>{label}</span>{/each}
      </div>
      <div class="grid" style={`--rows:${weeks.length}`}>
        {#each weeks as week, wi (wi)}
          {#each week as day (day.key)}
            <button
              class="day"
              class:out={!isInMonth(day.key)}
              class:today={day.isToday}
              class:selected={selected === day.key}
              class:drop={monthDrag?.moving && monthDropKey === day.key}
              class:dragging={monthDrag?.moving}
              data-key={day.key}
              type="button"
              aria-pressed={selected === day.key}
              on:click={(e) => dayClick(e, day.key)}
              on:dblclick={() => (closeQuick(), openDay(day.key))}
              use:rowMenu={dayMenu(day.key)}
            >
              <span class="sr-only">
                {`${formatDate(day.key, 'long')}${day.isToday ? ', heute' : ''}${day.homework.length ? `, ${day.homework.length} Hausaufgaben` : ''}${day.exams.length ? `, ${day.exams.length} Prüfungen` : ''}${day.sessions.length ? `, ${day.sessions.length} Lernzeiten` : ''}`}
              </span>
              <span class="num mono" aria-hidden="true">{Number(day.key.slice(8, 10))}</span>
              <span class="entries" aria-hidden="true">
                {#each entriesFor(day).slice(0, 3) as entry (entry.id)}
                  <span class="entry {entry.kind}" class:lifted={monthDrag?.moving && monthDrag.entry.id === entry.id} style={`--c:${entry.color}`} title="Ziehen, um den Tag zu ändern" role="button" tabindex="-1" on:click={(e) => entryClick(e, entry)} on:keydown={(e) => e.key === 'Enter' && entryClick(e, entry)} on:pointerdown={(e) => entryDown(e, entry, day.key)}>{#if entry.time}<b class="e-time mono">{entry.time}</b>{/if}{entry.title}</span>
                {/each}
                {#if entriesFor(day).length > 3}<span class="more">+ {entriesFor(day).length - 3} weitere</span>{/if}
              </span>
            </button>
          {/each}
        {/each}
      </div>
    {:else}
      <ol class="agenda">
        {#each agenda as day (day.key)}
          <li class="ag-day" class:today={day.isToday}>
            <div class="ag-date">
              <strong>{relativeDayLabel(day.key) || weekdayShort(parseDateKey(day.key))}</strong>
              <span class="mono muted small">{formatDate(day.key, 'short')}</span>
              {#if day.freeDay}<span class="free">{day.freeDay.label || 'Frei'}</span>{/if}
            </div>
            <ul class="ag-items">
              {#each day.exams as ex (ex.id)}
                <li><a class="item" href={`#/exams?id=${ex.id}`} on:click={(e) => peekLink(e, 'exam', ex.id)}><span class="kind exam"><Icon name="exams" size={15} /></span><span class="item-title">{ex.title}</span><span class="when small mono">{ex.time || ''}</span></a></li>
              {/each}
              {#each day.sessions as se (se.id)}
                <li>
                  <button class="item as-btn" class:done={se.status !== 'planned'} type="button" on:click={() => openSession(se)}>
                    <span class="kind session"><Icon name="plan" size={15} /></span>
                    <span class="item-title">{se.title || 'Lernzeit'}</span>
                    <span class="when small"><span class="mono">{se.start || 'ohne Zeit'}</span><span>{formatMinutes(se.minutes)}</span></span>
                  </button>
                </li>
              {/each}
              {#each day.due as hw (hw.id)}
                <li><a class="item" href={`#/homework?id=${hw.id}`} on:click={(e) => peekLink(e, 'homework', hw.id)}><span class="kind hw"><Icon name="homework" size={15} /></span><span class="item-title">{hw.title}</span><span class="when small">fällig</span></a></li>
              {/each}
              {#if !day.exams.length && !day.sessions.length && !day.due.length}
                <li class="muted small ag-empty">{day.lessons.length ? `${day.lessons.length} Lektionen, sonst nichts geplant.` : 'Nichts geplant.'}</li>
              {/if}
            </ul>
          </li>
        {/each}
      </ol>
    {/if}
  </div>

  {#if sideOpen}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions -->
      <div
        class="side-resize"
        class:active={sideResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Breite der Seitenleiste"
        aria-valuemin={SIDE_MIN}
        aria-valuemax={SIDE_MAX}
        aria-valuenow={sideWidth}
        tabindex="0"
        title="Ziehen, um die Breite zu ändern (Doppelklick: Standard)"
        on:pointerdown={sideResizeDown}
        on:dblclick={() => setSideWidth(SIDE_DEFAULT)}
        on:keydown={sideResizeKey}
      ></div>
    <aside class="cal-side" aria-label="Kalender-Seitenleiste">

      <section class="mini" aria-labelledby="mini-title">
        <div class="mini-head">
          <h2 id="mini-title">{formatMonth(miniYear, miniMonth)}</h2>
          <div class="mini-nav">
            <button class="icon-btn" type="button" aria-label="Vorheriger Monat in der Übersicht" on:click={() => (miniOffset -= 1)}><Icon name="chevronLeft" size={15} /></button>
            <button class="icon-btn" type="button" aria-label="Nächster Monat in der Übersicht" on:click={() => (miniOffset += 1)}><Icon name="chevronRight" size={15} /></button>
          </div>
        </div>
        <div class="mini-grid" role="group" aria-label="Datum wählen">
          {#each weekdayLabels as label}<span class="mini-wd" aria-hidden="true">{label.slice(0, 2)}</span>{/each}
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
                on:click={() => pickDate(day.key)}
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

      {#if view !== 'day'}
        <section class="day-panel side-sec" aria-labelledby="day-title">
          <div class="side-head">
            <h2 id="day-title">{formatDate(sideKey, 'long')}</h2>
            {#if relativeDayLabel(sideKey, todayNow)}<span class="muted small">{relativeDayLabel(sideKey, todayNow)}</span>{/if}
          </div>
          {#if sideExams.length || sideSessions.length || sideHomework.length}
            <div class="side-list">
              {#each sideExams as exam (exam.id)}
                <a class="item" href={`#/exams?id=${exam.id}`} on:click={(e) => peekLink(e, 'exam', exam.id)}>
                  <span class="kind exam" title="Prüfung"><Icon name="exams" size={15} /><span class="sr-only">Prüfung:</span></span>
                  <span class="item-title">{exam.title}</span>
                  <span class="muted small mono">{exam.time || moduleCode(exam.moduleId)}</span>
                </a>
              {/each}
              {#each sideSessions as se (se.id)}
                <button class="item as-btn" class:done={se.status !== 'planned'} type="button" on:click={() => openSession(se)}>
                  <span class="kind session" title="Lernzeit"><Icon name="plan" size={15} /><span class="sr-only">Lernzeit:</span></span>
                  <span class="item-title">{se.title || 'Lernzeit'}</span>
                  <span class="muted small mono">{se.start || formatMinutes(se.minutes)}</span>
                </button>
              {/each}
              {#each sideHomework as hw (hw.id)}
                <a class="item" href={`#/homework?id=${hw.id}`} on:click={(e) => peekLink(e, 'homework', hw.id)} class:done={hw.done}>
                  <span class="kind hw" title="Hausaufgabe"><Icon name="homework" size={15} /><span class="sr-only">Hausaufgabe:</span></span>
                  <span class="item-title">{hw.title}</span>
                  <span class="muted small">{hw.done ? 'erledigt' : 'fällig'}</span>
                </a>
              {/each}
            </div>
          {:else}
            <p class="muted small side-empty">{sideLessons.length ? `${sideLessons.length} ${sideLessons.length === 1 ? 'Lektion' : 'Lektionen'}, sonst nichts geplant.` : 'Nichts geplant.'}</p>
          {/if}
          <div class="side-actions">
            <button class="btn btn-sm" type="button" on:click={() => openDay(sideKey)}>Tag öffnen</button>
            <button class="btn btn-sm btn-ghost" type="button" on:click={() => openAdd('session', sideKey)}><Icon name="plus" size={13} /> Lernzeit</button>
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
                  <span class="kind" class:exam={d.kind === 'exam'} class:hw={d.kind !== 'exam'} title={d.kind === 'exam' ? 'Prüfung' : 'Hausaufgabe'}>
                    <Icon name={d.kind === 'exam' ? 'exams' : 'homework'} size={15} />
                    <span class="sr-only">{d.kind === 'exam' ? 'Prüfung:' : 'Hausaufgabe:'}</span>
                  </span>
                  <span class="item-title">{d.item.title}</span>
                  <span class="rel small" class:overdue={d.days < 0} title={formatDate(d.date, 'long')}>{relativeDayLabel(d.date, todayNow) || formatDate(d.date, 'short')}</span>
                </a>
              {/each}
            </div>
          {:else}
            <p class="muted small side-empty">Keine offenen Fristen.</p>
          {/if}
        </section>
      {/if}

      <section class="side-sec side-cals" aria-label="Kalender ein- und ausblenden">
        <CalendarToggles />
      </section>

      <div class="side-foot">
        <CalendarSyncChip />
        <button class="btn btn-sm btn-ghost" type="button" on:click={exportWeek} title="Diese Woche als .ics-Datei für andere Kalender">
          <Icon name="download" size={14} /> Woche exportieren
        </button>
      </div>
    </aside>
  {/if}
  </div>
</div>
{/if}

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
    <EventPeek kind={peek.kind} id={peek.id} x={peek.x} y={peek.y} on:close={() => (peek = null)} on:edit={(e) => peekEdit(e.detail)} on:plan={(e) => peekPlan(e.detail)} />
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

{#if planOpen}
  <PlanSessionDialog open session={planSession} homeworkId={planHomeworkId} examId={planExamId} date={planDate} start={planStart} initialTitle={planTitle} initialMinutes={planMinutes} moduleId={planModule} on:close={() => { planOpen = false; planSession = null; planHomeworkId = null; planExamId = null; }} />
{/if}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2vw, 20px);
  }

  /* ==================== PHONE CALENDAR REDESIGN ==================== */
  .phone-cal {
    gap: 12px;
  }
  .phone-cal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .phone-cal-title-wrap {
    min-width: 0;
  }
  .phone-cal-head h1 {
    font-family: var(--font-display);
    font-size: 1.5rem;
    line-height: 1.18;
    letter-spacing: -0.02em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .phone-cal-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }
  .phone-today-btn {
    min-height: 38px;
    padding: 0 13px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    box-shadow: var(--card-shadow);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .phone-today-btn.away {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--rule));
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .phone-today-btn:active {
    transform: scale(0.96);
  }
  .phone-add-btn {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--accent) 28%, transparent);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .phone-add-btn:active {
    transform: scale(0.94);
  }

  .phone-views {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--rule);
    border-radius: 13px;
    background: var(--surface-2);
  }
  .phone-view-seg {
    min-height: 36px;
    padding: 0 6px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .phone-view-seg.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--card-shadow);
  }

  .phone-strip-card,
  .phone-cal-card {
    border: 1px solid var(--rule);
    border-radius: 18px;
    background: var(--surface);
    box-shadow: var(--card-shadow);
    overflow: hidden;
  }
  .phone-strip-bar,
  .phone-sub-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 8px 4px;
  }
  .phone-sub-bar {
    padding: 8px;
    border-bottom: 1px solid var(--rule);
  }
  .phone-nav-btn {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .phone-nav-btn:active {
    background: var(--surface-2);
  }
  .phone-day-label {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 0;
    flex: 1;
  }
  .phone-day-text {
    font-size: var(--text-sm);
    font-weight: 650;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .phone-day-badge {
    padding: 2px 7px;
    border-radius: 7px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: 0.6875rem;
    font-weight: 600;
    flex: none;
  }
  .phone-day-badge.is-today {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .phone-sub-title {
    font-size: var(--text-sm);
    font-weight: 650;
    color: var(--ink);
    text-align: center;
  }
  .phone-sub-summary {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
    text-align: center;
  }

  .phone-strip {
    padding: 4px 6px 6px;
    border-bottom: 1px solid var(--rule);
  }
  .phone-strip .s-wd {
    text-transform: none;
    letter-spacing: 0;
    font-size: 0.72rem;
    color: var(--ink-2);
  }
  .phone-strip .s-num {
    width: 34px;
    height: 34px;
  }

  .phone-day-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    background: var(--surface-soft);
  }
  .phone-cap {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .cap-sep {
    color: var(--ink-3);
  }
  .cap-ok {
    color: var(--ok);
    font-weight: 650;
  }
  .day-layout-switch {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--rule);
    border-radius: 9px;
    background: var(--surface-2);
  }
  .day-layout-switch button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .day-layout-switch button.active {
    background: var(--surface);
    color: var(--accent-strong);
    box-shadow: var(--card-shadow);
  }

  /* Phone month grid */
  .phone-weekdays {
    padding: 8px 8px 2px;
  }
  .phone-month-grid {
    padding: 4px 6px 8px;
    gap: 2px;
  }
  .phone-month-day {
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 48px;
    padding: 5px 2px;
    border-radius: 12px;
  }
  .phone-month-day .num {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    margin-left: 0;
    border-radius: 50%;
    font-size: var(--text-sm);
  }
  .phone-month-day.today .num {
    width: 30px;
    height: 30px;
    margin-left: 0;
    background: transparent;
    color: var(--accent-strong);
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }
  .phone-month-grid .phone-month-day.selected {
    border-color: transparent;
    background: var(--accent-soft);
  }
  .phone-month-grid .phone-month-day.selected .num {
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: none;
  }
  .phone-dots {
    display: flex;
    justify-content: center;
    gap: 3px;
    height: 5px;
  }
  .phone-dots i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }
  .phone-dots .exam {
    background: var(--ev-exam);
  }
  .phone-dots .hw {
    background: var(--ev-homework);
  }
  .phone-dots .session {
    background: var(--ev-session);
  }

  /* Phone selected day card in month view */
  .phone-selected-day {
    padding: 14px;
    gap: 10px;
  }
  .phone-sel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .phone-sel-head h2 {
    font-size: 1rem;
    font-weight: 650;
  }
  .phone-sel-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .phone-sel-list .item {
    min-height: 46px;
    padding: 6px 8px;
    border-radius: 10px;
  }
  .lesson-preview {
    background: var(--surface-soft);
  }
  .phone-sel-empty {
    padding: 4px 0;
  }
  .phone-quick-adds {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 4px;
    border-top: 1px solid var(--rule);
  }
  .phone-quick-adds .btn {
    flex: 1 1 auto;
    min-height: 36px;
    border-radius: 10px;
  }

  /* Phone agenda */
  .phone-agenda-top {
    padding: 10px 14px;
    border-bottom: 1px solid var(--rule);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .phone-agenda .ag-day {
    grid-template-columns: 1fr;
    gap: 4px;
    padding: 10px 12px;
  }
  .phone-agenda .ag-date {
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
    padding-top: 0;
    padding-left: 4px;
  }
  .phone-agenda .item,
  .overdue-list .item {
    min-height: 46px;
    border-radius: 10px;
  }
  .ag-check-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .ag-check-row .item {
    flex: 1;
    min-width: 0;
    padding-left: 2px;
  }
  .ag-check {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: transparent;
    cursor: pointer;
  }
  .ag-check::before {
    content: '';
    position: absolute;
    width: 22px;
    height: 22px;
    border: 2px solid var(--ev-homework);
    border-radius: 50%;
  }
  .ag-check {
    position: relative;
  }
  .ag-check:active {
    color: var(--ev-homework);
  }
  .overdue-top {
    color: var(--warn);
  }
  .overdue-list {
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }
  .late {
    color: var(--warn);
  }

  .phone-deadlines {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 4px;
  }
  .phone-deadlines .section-title h2 {
    font-size: 1rem;
    font-weight: 650;
  }
  .phone-deadlines .item {
    min-height: 48px;
  }

  /* ==================== SHARED & DESKTOP STYLES ==================== */
  .head-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  .add-menu {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 200px;
    padding: 4px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-2);
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 42px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: var(--surface-2);
  }
  .kw {
    margin-left: 4px;
    font-weight: 500;
    font-size: var(--text-sm);
  }
  .segmented.views {
    flex: none;
  }
  .segmented.views .seg {
    min-height: 30px;
    padding: 0 10px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .as-btn {
    width: 100%;
    border: 0;
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .kind.session {
    color: var(--ev-session);
  }
  .kind.hw {
    color: var(--ev-homework);
  }
  .mark.session {
    background: var(--ev-session-bg);
    color: var(--ink);
  }
  .mark.session :global(svg) {
    color: var(--ev-session);
  }
  .agenda {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ag-day {
    display: grid;
    grid-template-columns: 140px 1fr;
    gap: var(--space-3);
    padding: 10px var(--space-3);
    border-bottom: 1px solid var(--rule);
  }
  .ag-day:last-child {
    border-bottom: 0;
  }
  .ag-day.today {
    background: color-mix(in srgb, var(--accent) 5%, transparent);
  }
  .ag-date {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: 10px;
  }
  .free {
    font-size: var(--text-xs);
    color: var(--ok);
    font-weight: 600;
  }
  .ag-items {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ag-empty {
    padding: 12px var(--space-3);
  }
  /* Header: arrows + title on the left, today + views on the right. On
     narrow screens the views take their own full-width row. */
  .cal-nav {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .cal-nav h2 {
    margin-left: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 640px) {
    .ag-day {
      grid-template-columns: 1fr;
      gap: 0;
    }
    .calendar .cal-head {
      flex-wrap: wrap;
      gap: 10px;
    }
    .cal-nav {
      flex: 1 1 100%;
    }
    .cal-nav h2 {
      order: -1;
      flex: 1;
      margin: 0;
    }
    .cal-head .cal-actions {
      flex: 1 1 100%;
      gap: 8px;
    }
    .segmented.views {
      flex: 1;
    }
    .today-btn {
      order: 2;
    }
    .marks .mark {
      padding: 0;
      min-height: 0;
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .marks .mark :global(svg),
    .marks .mark-count {
      display: none;
    }
    .marks .mark.hw {
      background: var(--ev-homework);
    }
    .marks .mark.exam {
      background: var(--ev-exam);
    }
    .marks .mark.session {
      background: var(--ev-session);
    }
    .grid .day {
      align-items: center;
      min-height: 52px;
      padding: 6px 2px;
    }
    .day .marks {
      justify-content: center;
    }
    .calendar .grid {
      padding: 4px;
    }
  }
  /* Day view: the week as a strip of seven days. */
  .strip {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
    padding: 6px;
    border-bottom: 1px solid var(--rule);
  }
  .strip-day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-height: 58px;
    padding: 6px 0 5px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    -webkit-tap-highlight-color: transparent;
  }
  .strip-day:hover {
    background: var(--surface-2);
  }
  .s-wd {
    color: var(--ink-3);
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .s-num {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    font-size: var(--text-base);
    font-weight: 650;
  }
  .strip-day.today .s-num {
    color: var(--accent-strong);
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }
  .strip-day.active .s-num {
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: none;
  }
  .s-marks {
    display: flex;
    gap: 3px;
    height: 5px;
  }
  .s-marks i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }
  .s-marks .exam {
    background: var(--ev-exam);
  }
  .s-marks .due {
    background: var(--ev-homework);
  }
  .s-marks .session {
    background: var(--ev-session);
  }
  .day-body {
    touch-action: pan-y;
  }
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4);
  }
  .calendar {
    overflow: hidden;
  }
  .cal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 10px var(--space-3);
    border-bottom: 1px solid var(--rule);
  }
  .cal-head h2 {
    font-size: var(--text-base);
    font-weight: 650;
  }
  .cal-actions {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .overview {
    padding: 8px var(--space-3);
    border-bottom: 1px solid var(--rule);
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .day-panel,
  .page > section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .day-tools {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  @media (max-width: 640px) {
    .day-panel .section-title {
      flex-wrap: wrap;
      gap: 6px 12px;
    }
    .day-panel .view-switch {
      display: none;
    }
  }
  .view-switch {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--surface-2);
  }
  .view-switch button {
    display: grid;
    place-items: center;
    width: 26px;
    height: 24px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-3);
  }
  .view-switch button:hover {
    color: var(--ink);
  }
  .view-switch button.active {
    background: var(--surface);
    box-shadow: var(--shadow-1);
    color: var(--accent-strong);
  }
  .nav-btn {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink-2);
  }
  .nav-btn:hover {
    background: var(--surface-2);
  }
  .weekdays,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
  }
  .weekdays {
    padding: var(--space-2) var(--space-2) 0;
  }
  .weekdays span {
    padding: var(--space-1);
    text-align: center;
    font-size: 0.6875rem;
    font-weight: 500;
    color: var(--ink-3);
  }
  .grid {
    padding: var(--space-2);
    gap: 2px;
  }
  .day {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    min-height: 76px;
    padding: var(--space-2);
    border: 1px solid transparent;
    border-radius: var(--radius-2);
    background: transparent;
    color: var(--ink);
    text-align: left;
  }
  .day:hover {
    background: var(--surface-2);
  }
  .day.out {
    color: var(--ink-3);
  }
  .day.today .num {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin-left: -3px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .day.selected {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .num {
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .marks {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    margin-top: auto;
  }
  .mark {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 20px;
    padding: 0 5px;
    border-radius: var(--radius-1);
    font-family: var(--font-mono);
    font-size: 10px;
    font-weight: 700;
  }
  .mark.hw {
    background: var(--ev-homework-bg);
    color: var(--ink);
  }
  .mark.hw :global(svg) {
    color: var(--ev-homework);
  }
  .mark.exam {
    background: var(--ev-exam-bg);
    color: var(--ink);
  }
  .mark.exam :global(svg) {
    color: var(--ev-exam);
  }
  .mark-count {
    font-variant-numeric: tabular-nums;
  }
  /* Larger screens: titles in the cell; phones: one dot per kind. */
  .entries {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    margin-top: 2px;
  }
  .entry {
    overflow: hidden;
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 0.7rem;
    line-height: 1.45;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .entry.exam {
    background: var(--ev-exam-bg);
    box-shadow: inset 2px 0 0 var(--ev-exam);
    font-weight: 600;
  }
  .entry.hw {
    background: var(--ev-homework-bg);
    box-shadow: inset 2px 0 0 var(--ev-homework);
  }
  .entry.session {
    background: var(--ev-session-bg);
    box-shadow: inset 2px 0 0 var(--ev-session);
  }
  .more {
    padding: 0 6px;
    color: var(--ink-3);
    font-size: 0.68rem;
  }
  .day .marks {
    display: none;
  }
  @media (max-width: 640px) {
    .day .entries {
      display: none;
    }
    .day .marks {
      display: flex;
    }
  }
  .list {
    padding: var(--space-1);
  }
  .list.grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: var(--space-2);
    padding: var(--space-2);
  }
  .list.grid .item {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-height: 78px;
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
  }
  .list.grid .item:hover {
    border-color: var(--rule-strong);
  }
  .item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-1);
    color: var(--ink);
    text-decoration: none;
  }
  .item:hover {
    background: var(--surface-2);
  }
  .item.done .item-title {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .item-title {
    flex: 1;
    min-width: 0;
    font-size: var(--text-sm);
  }
  .kind {
    display: inline-flex;
    color: var(--ink-3);
  }
  .kind.exam {
    color: var(--ev-exam);
  }
  .when {
    display: flex;
    gap: var(--space-2);
    color: var(--ink-3);
    white-space: nowrap;
  }
  @media (max-width: 560px) {
    .when {
      flex-direction: column;
      align-items: flex-end;
      gap: 0;
    }
  }
  .rel {
    color: var(--ink-3);
  }
  .rel.overdue {
    color: var(--warn);
    font-weight: 600;
  }
  .empty-day {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px dashed var(--rule-strong);
    border-radius: var(--radius-2);
  }
  .small {
    font-size: var(--text-xs);
  }
  .empty-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .segmented {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-2);
  }
  .seg {
    flex: 1;
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .seg.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-1);
  }
  @media (min-width: 700px) {
    .day {
      min-height: 76px;
    }
  }

  /* ==================== DESKTOP: one bar, calendar + side panel ==================== */
  /* The calendar uses the whole frame width, not the reading width of other pages. */
  :global(main:has(.cal-page)) {
    width: 100%;
    max-width: none;
  }
  @media (min-width: 900px) {
    :global(.main-wrap:has(.cal-page)) {
      padding-bottom: 0;
    }
    :global(main:has(.cal-page)) {
      padding-bottom: var(--space-5, 20px);
    }
  }
  .cal-page {
    gap: 12px;
    min-height: 0;
  }
  .cal-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .bar-left,
  .bar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .bar-left {
    flex: 1 1 auto;
  }
  .nav-pair {
    display: inline-flex;
    gap: 2px;
  }
  .cal-bar .nav-btn {
    width: 32px;
    height: 32px;
    border-color: transparent;
    background: transparent;
  }
  .cal-bar .nav-btn:hover {
    background: var(--surface-2);
  }
  .today-btn.away {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--rule));
    color: var(--accent-strong);
  }
  .period {
    margin: 0 0 0 4px;
    font-family: var(--font-display);
    font-size: 1.35rem;
    font-weight: 650;
    letter-spacing: -0.015em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .period .kw {
    margin-left: 4px;
    font-family: var(--font-body, inherit);
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--ink-3);
    letter-spacing: 0;
  }
  .side-toggle {
    color: var(--ink-3);
  }
  .side-toggle.active {
    color: var(--accent-strong);
    background: var(--accent-soft);
  }
  .cal-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    flex: 1;
    min-height: 0;
  }
  .cal-layout.with-side {
    grid-template-columns: minmax(0, 1fr) var(--side-w, 264px);
  }
  .cal-page .calendar {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .cal-page .calendar:not(.fill-view) {
    overflow-y: auto;
  }
  .cal-page .day-body {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .strip {
    grid-template-columns: repeat(var(--strip-cols, 7), minmax(0, 1fr));
  }
  /* Month: equal columns, rows share the height. */
  .cal-page .weekdays,
  .cal-page .grid {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  .cal-page .grid {
    flex: 1;
    min-height: 0;
    grid-template-rows: repeat(var(--rows, 6), minmax(64px, 1fr));
    overflow-y: auto;
  }
  .cal-page .day {
    min-height: 0;
    overflow: hidden;
  }
  .cal-page .entries {
    min-width: 0;
  }
  /* Side panel */
  .cal-side {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-height: 0;
    overflow-y: auto;
    padding: 2px 2px 8px;
  }
  .cal-layout.with-side {
    position: relative;
  }
  .zoom {
    display: inline-flex;
    align-items: center;
    gap: 0;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
  }
  .zoom .icon-btn {
    width: 30px;
    height: 30px;
  }
  .zoom-val {
    min-width: 48px;
    padding: 0 2px;
    border: 0;
    background: none;
    color: var(--ink-2);
    font-size: 12px;
    cursor: pointer;
  }
  .side-resize {
    position: absolute;
    top: 0;
    bottom: 0;
    right: calc(var(--side-w, 264px) + 4px);
    width: 8px;
    cursor: col-resize;
    border-radius: 4px;
    touch-action: none;
    z-index: 2;
  }
  .side-resize::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 3px;
    width: 2px;
    border-radius: 1px;
    background: transparent;
  }
  .side-resize:hover::after,
  .side-resize.active::after,
  .side-resize:focus-visible::after {
    background: var(--accent);
  }
  .side-resize:focus-visible {
    outline: none;
  }
  .mini-head,
  .side-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .mini-head {
    align-items: center;
  }
  .mini-head h2,
  .side-head h2 {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .mini-nav {
    display: inline-flex;
    gap: 2px;
  }
  .mini-nav .icon-btn {
    width: 28px;
    height: 28px;
  }
  .mini-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 1px;
  }
  .mini-wd {
    padding: 2px 0 4px;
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
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .mini-day:hover {
    background: var(--surface-2);
  }
  .mini-day.out {
    color: var(--ink-3);
  }
  .mini-day.in-range {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    border-radius: 0;
  }
  .mini-day.focus {
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 650;
    border-radius: 8px;
  }
  .mini-day.today {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 650;
    border-radius: 8px;
  }
  .mini-dot {
    position: absolute;
    bottom: 3px;
    left: 50%;
    width: 4px;
    height: 4px;
    margin-left: -2px;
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
  }
  .side-cals:empty {
    display: none;
  }
  .side-list {
    display: flex;
    flex-direction: column;
    margin: 0 -8px;
  }
  .side-list .item {
    min-height: 34px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: var(--text-sm);
  }
  .side-empty {
    margin: 2px 0 0;
  }
  .side-actions {
    display: flex;
    gap: 6px;
    margin-top: 8px;
  }
  .side-foot {
    margin-top: auto;
    padding-top: 4px;
  }
  .side-foot {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .side-foot .btn {
    margin-left: -8px;
  }

  /* Month (desktop): pills in the subject colour, with the time first. */
  .cal-page .entry {
    background: color-mix(in srgb, var(--c) 15%, var(--surface));
    box-shadow: inset 2px 0 0 var(--c);
  }
  .cal-page .entry.exam {
    background: color-mix(in srgb, var(--c) 26%, var(--surface));
    box-shadow: inset 0 0 0 1px var(--c);
  }
  .cal-page .entry.hw {
    background: transparent;
    box-shadow: inset 2px 0 0 var(--c);
    color: var(--ink-2);
  }
  .cal-page .grid .day.dragging {
    cursor: grabbing;
  }
  .cal-page .grid .day.drop {
    background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent, #2563eb) 55%, transparent);
  }
  .cal-page .entry {
    cursor: grab;
  }
  .cal-page .entry.lifted {
    opacity: 0.45;
  }
  .e-time {
    margin-right: 5px;
    font-weight: 600;
    color: var(--ink-2);
  }
</style>
