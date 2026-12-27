<script>
  import { onMount } from 'svelte';
  import { appState, openHomework, toggleHomework } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { monthModel } from '../data/calendar.js';
  import { formatMonth, formatDate, todayKey, weekdayShort, relativeDayLabel, addDays, parseDateKey } from '../data/dates.js';
  import { upcomingDeadlines } from '../data/deadlines.js';
  import { weekKeys, agendaModel, formatMinutes, dayLoad, freeDayFor, lessonsOnDate, shouldShowWeekend } from '../data/planning.js';
  import { lessonLabel } from '../data/schedule.js';
  import { toast } from '../stores/toast.js';
  import { calendarPrefs } from '../stores/viewPrefs.js';
  import { calendarPlace } from '../stores/ui.js';
  import { route, replacePath } from '../router.js';
  import { downloadIcs } from '../services/calendarExport.js';
  import Icon from '../components/Icon.svelte';
  import WeekPlanner from '../components/WeekPlanner.svelte';
  import CalendarToolbar from '../components/calendar/CalendarToolbar.svelte';
  import CalendarSidebar from '../components/calendar/CalendarSidebar.svelte';
  import CalendarWorkspace from '../components/calendar/CalendarWorkspace.svelte';
  import MonthGrid from '../components/calendar/MonthGrid.svelte';
  import LessonPeek from '../components/calendar/LessonPeek.svelte';
  import PhoneWeekGrid from '../components/calendar/PhoneWeekGrid.svelte';
  import SessionPeek from '../components/calendar/SessionPeek.svelte';
  import { isCalendarWorkspaceMode } from '../stores/workspace.js';
  import PhoneDaySchedule from '../components/PhoneDaySchedule.svelte';
  import PlanSessionDialog from '../components/PlanSessionDialog.svelte';
  import QuickAdd from '../components/QuickAdd.svelte';
  import AppointmentDialog from '../components/AppointmentDialog.svelte';
  import { isAppointment, sessionColor, sessionIcon, sessionKind, sessionName } from '../data/appointments.js';
  import { createSwipeTracker, wheelPixels } from '../components/calendar/calendarZoom.js';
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
  /** A new appointment handed over from the quick add ('Mehr Optionen'). */
  let appointmentDraft = null;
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

  // A view from the address (?view=) wins once; Svelte orders this before "view".
  let routeView = null;
  // Phones start on the day, larger screens on the week.
  $: todayNow = new Date($clockNow);
  $: today = todayKey(todayNow);
  $: todayDate = parseDateKey(today);
  $: view = routeView || (VIEWS.some((v) => v.id === $calendarPrefs.view) ? $calendarPrefs.view : $mobileMode ? 'agenda' : 'week');
  $: weeks = view === 'month' ? monthModel(year, month, $appState, todayDate) : [];
  $: selectedHomework = ($appState.homework || []).filter((h) => h.dueDate === selected);
  $: selectedExams = ($appState.exams || []).filter((e) => e.date === selected);
  $: selectedSessions = ($appState.sessions || []).filter((s) => s.date === selected);
  $: selectedLessons = lessonsOnDate($planningState, selected);
  $: deadlines = upcomingDeadlines($appState, { limit: 6, now: todayDate });
  $: monthName = new Intl.DateTimeFormat('de-CH', { month: 'long' }).format(new Date(year, month, 1));
  $: weekdayLabels = weeks[0] ? weeks[0].map((d) => weekdayShort(new Date(d.key + 'T00:00:00'))) : ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  $: monthEntries = weeks.length
    ? weeks
        .flat()
        .filter((day) => isInMonth(day.key))
        .reduce(
          (acc, day) => ({ homework: acc.homework + day.homework.length, exams: acc.exams + day.exams.length, sessions: acc.sessions + day.sessions.length }),
          { homework: 0, exams: 0, sessions: 0 },
        )
    : { homework: 0, exams: 0, sessions: 0 };
  $: weekDays = weekKeys(weekAnchor);
  $: weekTitle = weekRangeLabel(weekDays);
  $: weekNumber = isoWeekNumber(weekDays[0]);
  $: agenda = view === 'agenda' ? agendaModel($appState, today, 14, todayDate) : [];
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
  // ?plan=today opens "Lernzeit planen", ?plan=event a new Termin; ?view=week|month|agenda switches.
  $: if (!$isCalendarWorkspaceMode && $route.name === 'calendar' && ($route.query?.session || $route.query?.date || $route.query?.plan || $route.query?.view)) {
    const q = $route.query;
    replacePath('/calendar');
    if (VIEWS.some((v) => v.id === q.view)) {
      routeView = q.view;
      setView(q.view);
    }
    if (q.plan === 'event') openAdd('event', todayKey());
    else if (q.plan) planNew({ date: todayKey(), start: '' });
    if (q.date && parseDateKey(q.date)) jumpTo(q.date);
    if (q.session) {
      const s = ($appState.sessions || []).find((x) => x.id === q.session);
      if (s) {
        if (s.date) jumpTo(s.date);
        openSession(s);
      }
    }
  }

  // Desktop viewport width tracking (no getComputedStyle height probing).
  let pageEl;
  let winWidth = typeof window === 'undefined' ? 1280 : window.innerWidth;
  let resizeRaf = 0;
  function onResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      winWidth = window.innerWidth;
    });
  }
  onMount(() => {
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
    };
  });

  // Right-hand inspector: 900–1279px defaults collapsed, 1280px+ defaults open.
  // Any explicit user choice stored in calendarPrefs.side always wins.
  $: sideAvailable = winWidth >= 900;
  $: sideDefaultOpen = winWidth >= 1280;
  $: sideOpen = sideAvailable && (typeof $calendarPrefs.side === 'boolean' ? $calendarPrefs.side : sideDefaultOpen);
  const SIDE_MIN = 220;
  const SIDE_MAX = 420;
  const SIDE_DEFAULT = 264;
  $: sideWidth = Math.min(SIDE_MAX, Math.max(SIDE_MIN, Number($calendarPrefs.sideWidth) || SIDE_DEFAULT));
  function setSideWidth(px) {
    const next = Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, px)));
    calendarPrefs.update((prefs) => ({ ...prefs, sideWidth: next }));
  }
  function toggleSide() {
    calendarPrefs.update((prefs) => ({ ...prefs, side: !sideOpen }));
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

  // Weekend: single shared rule across week grid and day strip.
  $: showWeekend = shouldShowWeekend(weekDays, $appState, $calendarPrefs.weekend, weekAnchor);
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
    if (day.sessions?.length) out.push({ kind: 'session', icon: 'plan', label: `${day.sessions.length} ${day.sessions.some(isAppointment) ? 'Termine und Lernzeiten' : 'Lernzeiten'}`, count: day.sessions.length });
    return out;
  }

  // Phone agenda: overdue work first, and homework ticks off with one tap.
  $: overdue = $openHomework.filter((h) => h.dueDate && h.dueDate < todayKey(new Date($clockNow)));
  function tick1(hw) {
    toggleHomework(hw.id);
    toast(`«${hw.title}» erledigt`, { action: { label: 'Rückgängig', fn: () => toggleHomework(hw.id) } });
  }
  function entryClick(event, entry) {
    event.stopPropagation();
    const id = entry.id.slice(2);
    if (entry.kind === 'session') {
      const session = ($appState.sessions || []).find((x) => x.id === id);
      if (session) openSessionPeek(session, event);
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
    monthQuick(event, key);
  }

  /** Month cell on larger screens: up to two titles, then "+ n". */
  $: colors = moduleColorMap($appState.modules || []);
  function entriesFor(day) {
    return [
      ...day.exams.map((e) => ({ kind: 'exam', id: `e-${e.id}`, title: e.title, time: e.time || '', color: colorOf(colors, e.moduleId, 'var(--ev-exam)') })),
      ...[...day.sessions]
        .sort((a, b) => String(a.start || '99').localeCompare(String(b.start || '99')))
        .map((s) => ({ kind: 'session', id: `s-${s.id}`, title: sessionName(s), time: s.start || '', color: colorOf(colors, s.moduleId, sessionColor(s)) })),
      ...day.homework.map((h) => ({ kind: 'hw', id: `h-${h.id}`, title: h.title, time: '', color: colorOf(colors, h.moduleId, 'var(--ev-homework)') })),
    ];
  }

  function moduleCode(id) {
    return ($appState.modules || []).find((m) => m.id === id)?.code || '';
  }

  $: phoneWeekLayout = $calendarPrefs.phoneWeek === 'list' ? 'list' : 'grid';
  function setPhoneWeek(value) {
    calendarPrefs.update((prefs) => ({ ...prefs, phoneWeek: value }));
  }

  // A tapped lesson: details, homework and tests of the subject.
  let lessonPeek = null; // {lesson, date, x, y}
  function openLessonPeek(detail) {
    closeQuick();
    peek = null;
    sessionPeek = null;
    lessonPeek = detail;
  }
  function addLessonHomework({ date, moduleId }) {
    openAdd('homework', date);
    addModule = moduleId;
  }

  function setView(value, { animate = false } = {}) {
    if (animate && value !== view) triggerViewMotion('fade');
    routeView = value;
    calendarPrefs.update((prefs) => ({ ...prefs, view: value }));
  }

  // Subtle compositor-only motion ONLY for pointer/wheel navigation (never keyboard).
  let viewMotion = ''; // '' | 'fade' | 'shift-left' | 'shift-right'
  let motionTimer = 0;
  function triggerViewMotion(kind) {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    viewMotion = '';
    clearTimeout(motionTimer);
    requestAnimationFrame(() => {
      viewMotion = kind;
      motionTimer = setTimeout(() => (viewMotion = ''), 220);
    });
  }

  function shift(delta, { animate = false } = {}) {
    if (animate && delta !== 0) triggerViewMotion(delta > 0 ? 'shift-right' : 'shift-left');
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
    // A second finger means pinching, not turning the page.
    if (!event.isPrimary) {
      swipeStart = null;
      return;
    }
    swipeStart = { x: event.clientX, y: event.clientY };
  }
  function swipeUp(event) {
    if (!swipeStart) return;
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.7) shift(dx < 0 ? 1 : -1);
  }

  // Trackpad or Shift + wheel: one swipe turns exactly one day, week or month,
  // like a page. Vertical scrolling and Ctrl + wheel stay untouched.
  function swipeSteps(node) {
    const track = createSwipeTracker();
    const onWheel = (event) => {
      if (event.ctrlKey || event.metaKey || view === 'agenda' || quick || peek || sessionPeek) return;
      const dx = wheelPixels(event.deltaX, event.deltaMode);
      const dy = wheelPixels(event.deltaY, event.deltaMode);
      const step = track(dx, dy, event.timeStamp);
      // Also keeps the browser from going back a page mid-swipe.
      if (Math.abs(dx) > Math.abs(dy)) event.preventDefault();
      if (step) shift(step, { animate: true });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', onWheel) };
  }

  $: calendarPlace.date = view === 'month' ? (isInMonth(selected) ? selected : `${year}-${String(month + 1).padStart(2, '0')}-01`) : weekAnchor;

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
        { label: 'Termin hier', icon: 'calendar', run: () => ((selected = key), openAdd('event', key)) },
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
    if ($isCalendarWorkspaceMode) return;
    const prevKey = lastKey;
    const prevAt = lastKeyAt;
    lastKey = event.key;
    lastKeyAt = Date.now();
    if ($mobileMode || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const t = event.target;
    if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    if (addOpen || planOpen || appointmentDraft || quick || menuOpen) return;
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
  // Time density in day and week: continuous zoom (0.75–3.0), buttons step through presets.
  const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 3];
  let liveZoom = null;
  $: zoom = Number.isFinite(Number($calendarPrefs.zoom)) ? Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], Number($calendarPrefs.zoom))) : 1;
  $: displayZoom = liveZoom ?? zoom;
  function zoomBy(step) {
    if (step > 0) {
      const next = ZOOMS.find((z) => z > zoom + 0.01) ?? ZOOMS[ZOOMS.length - 1];
      calendarPrefs.update((prefs) => ({ ...prefs, zoom: next }));
    } else {
      const next = [...ZOOMS].reverse().find((z) => z < zoom - 0.01) ?? ZOOMS[0];
      calendarPrefs.update((prefs) => ({ ...prefs, zoom: next }));
    }
  }
  function keyQuick(kind = '', on = '') {
    const r = pageEl?.querySelector('.cal-layout')?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 - 190 : 200;
    const y = r ? r.top + 80 : 160;
    const date = on || (view === 'day' ? weekAnchor : view === 'week' ? (weekDays.includes(today) ? today : weekDays[0]) : selected);
    quickDraft = null;
    quick = { x, y, date, start: '', minutes: 60, kind: kind || (view === 'month' || view === 'agenda' ? 'homework' : 'session') };
  }

  function openAdd(kind = 'homework', date = null) {
    menuOpen = false;
    if (kind === 'event') {
      peek = null;
      sessionPeek = null;
      keyQuick('event', date || '');
      return;
    }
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

  // Quick view of a homework, exam, or session beside where it was clicked.
  let peek = null;
  let sessionPeek = null;
  let editHomework = null;
  let editExam = null;
  let planHomeworkId = null;
  let planExamId = null;
  function openPeek(detail) {
    quick = null;
    sessionPeek = null;
    peek = detail;
  }
  function openSessionPeek(detail, fallbackEvent) {
    const session = detail?.session || detail;
    if (!session || !session.id) return;
    quick = null;
    peek = null;
    const x = detail?.x ?? fallbackEvent?.clientX ?? window.innerWidth / 2;
    const y = detail?.y ?? fallbackEvent?.clientY ?? window.innerHeight / 3;
    sessionPeek = { id: session.id, x, y };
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

<svelte:window on:click={(e) => menuOpen && !e.target.closest?.('.add-menu') && (menuOpen = false)} on:keydown={calendarKey} />

{#if $isCalendarWorkspaceMode}
  <CalendarWorkspace />
{:else if $mobileMode}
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
              <button role="menuitem" type="button" on:click={() => openAdd('event')}><Icon name="calendar" size={16} /> Termin</button>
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
            <WeekPlanner peekable on:lesson={(e) => openLessonPeek(e.detail)} on:peek={(e) => openPeek(e.detail)} mode="day" anchor={weekAnchor} {ghost} on:open={(e) => openSession(e.detail)} on:new={(e) => gridNew(e.detail)} />
          </div>
        {/if}
      </div>
    {:else if view === 'week'}
      <div class="phone-cal-card">
        <div class="phone-sub-bar">
          <button class="phone-nav-btn" type="button" aria-label="Vorherige Woche" on:click={() => shift(-1)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span class="phone-sub-title" aria-live="polite">{weekTitle.replace(/ \d{4}$/, '')}</span>
          <div class="day-layout-switch" role="group" aria-label="Wochendarstellung">
            <button type="button" class:active={phoneWeekLayout === 'grid'} aria-pressed={phoneWeekLayout === 'grid'} aria-label="Als Zeitraster anzeigen" title="Zeitraster" on:click={() => setPhoneWeek('grid')}>
              <Icon name="calendar" size={14} />
            </button>
            <button type="button" class:active={phoneWeekLayout === 'list'} aria-pressed={phoneWeekLayout === 'list'} aria-label="Als Liste anzeigen" title="Liste" on:click={() => setPhoneWeek('list')}>
              <Icon name="menu" size={14} />
            </button>
          </div>
          <button class="phone-nav-btn" type="button" aria-label="Nächste Woche" on:click={() => shift(1)}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        <div class="phone-week" on:pointerdown={swipeDown} on:pointerup={swipeUp} on:pointercancel={() => (swipeStart = null)} role="presentation">
          {#if phoneWeekLayout === 'grid'}
            <PhoneWeekGrid
              days={showWeekend ? weekDays : weekDays.slice(0, 5)}
              draft={ghost}
              on:day={(e) => openDay(e.detail)}
              on:lesson={(e) => openLessonPeek(e.detail)}
              on:session={(e) => openSessionPeek(e.detail)}
              on:peek={(e) => openPeek(e.detail)}
              on:new={(e) => gridNew(e.detail)}
            />
          {:else}
            <WeekPlanner peekable on:lesson={(e) => openLessonPeek(e.detail)} on:peek={(e) => openPeek(e.detail)} anchor={weekAnchor} on:open={(e) => openSession(e.detail)} on:new={(e) => planNew(e.detail)} on:day={(e) => openDay(e.detail)} />
          {/if}
        </div>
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
        <div class="phone-month" on:pointerdown={swipeDown} on:pointerup={swipeUp} on:pointercancel={() => (swipeStart = null)} role="presentation">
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
                <span class="kind session" class:appointment={isAppointment(se)} title={sessionKind(se)}><Icon name={sessionIcon(se)} size={16} /><span class="sr-only">{sessionKind(se)}:</span></span>
                <span class="item-title">{sessionName(se)}</span>
                <span class="muted small mono">{isAppointment(se) && !se.start ? 'ganztägig' : `${se.start || ''} ${formatMinutes(se.minutes)}`}</span>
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
          <button class="btn btn-sm" type="button" on:click={() => openAdd('event', selected)}><Icon name="plus" size={13} /> Termin</button>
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
                      <span class="kind session" class:appointment={isAppointment(se)}><Icon name={sessionIcon(se)} size={16} /></span>
                      <span class="item-title">{sessionName(se)}</span>
                      <span class="when small">{#if isAppointment(se) && !se.start}<span>ganztägig</span>{:else}<span class="mono">{se.start || 'ohne Zeit'}</span><span>{formatMinutes(se.minutes)}</span>{/if}</span>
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
<div class="page cal-page" bind:this={pageEl}>
  <h1 class="sr-only">Kalender</h1>
  <CalendarToolbar
    views={VIEWS}
    {view}
    periodLabel={view === 'day' ? dayTitle : view === 'week' ? weekTitle : view === 'month' ? formatMonth(year, month) : 'Nächste 14 Tage'}
    periodMeta={view === 'day' && ['heute', 'morgen', 'gestern'].includes(dayRelative) ? dayRelative : view === 'week' ? `KW ${weekNumber}` : ''}
    {prevLabel}
    {nextLabel}
    {isAwayFromToday}
    zoom={displayZoom}
    zoomMin={ZOOMS[0]}
    zoomMax={ZOOMS[ZOOMS.length - 1]}
    {sideAvailable}
    {sideOpen}
    {menuOpen}
    fullDay={$calendarPrefs.fullDay === true}
    on:fullDay={() => calendarPrefs.update((p) => ({ ...p, fullDay: !p.fullDay }))}
    on:shift={(e) => shift(e.detail, { animate: true })}
    on:today={goToday}
    on:view={(e) => setView(e.detail, { animate: true })}
    on:zoom={(e) => zoomBy(e.detail)}
    on:zoomReset={() => calendarPrefs.update((p) => ({ ...p, zoom: 1 }))}
    on:toggleSide={toggleSide}
    on:toggleMenu={() => (menuOpen = !menuOpen)}
    on:add={(e) => openAdd(e.detail)}
  />

  <div class="cal-layout" class:with-side={sideOpen}>
  <div class="calendar" use:swipeSteps class:fill-view={view !== 'agenda'} class:view-fade={viewMotion === 'fade'} class:shift-left={viewMotion === 'shift-left'} class:shift-right={viewMotion === 'shift-right'}>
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
        <WeekPlanner peekable on:lesson={(e) => openLessonPeek(e.detail)} on:peek={(e) => openPeek(e.detail)} mode="day" fill {ghost} anchor={weekAnchor} on:zoomLive={(e) => (liveZoom = e.detail)} on:open={(e) => openSessionPeek(e.detail)} on:new={(e) => gridNew(e.detail)} />
      </div>
    {:else if view === 'week'}
      <WeekPlanner peekable on:lesson={(e) => openLessonPeek(e.detail)} on:peek={(e) => openPeek(e.detail)} fill {ghost} anchor={weekAnchor} on:zoomLive={(e) => (liveZoom = e.detail)} on:open={(e) => openSessionPeek(e.detail)} on:new={(e) => gridNew(e.detail)} on:day={(e) => openDay(e.detail)} />
    {:else if view === 'month'}
      <MonthGrid
        {weeks}
        {weekdayLabels}
        {selected}
        {year}
        {month}
        entriesForFn={entriesFor}
        dayMenuFn={dayMenu}
        on:select={(e) => (selected = e.detail)}
        on:entryClick={(e) => entryClick(e.detail.event, e.detail.entry)}
        on:dayClick={(e) => dayClick(e.detail.event, e.detail.key)}
        on:openDay={(e) => (closeQuick(), openDay(e.detail))}
      />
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
                  <button class="item as-btn" class:done={se.status !== 'planned'} type="button" on:click={(e) => openSessionPeek(se, e)}>
                    <span class="kind session" class:appointment={isAppointment(se)}><Icon name={sessionIcon(se)} size={15} /></span>
                    <span class="item-title">{sessionName(se)}</span>
                    <span class="when small">{#if isAppointment(se) && !se.start}<span>ganztägig</span>{:else}<span class="mono">{se.start || 'ohne Zeit'}</span><span>{formatMinutes(se.minutes)}</span>{/if}</span>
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
    <CalendarSidebar
      {view}
      width={sideWidth}
      minWidth={SIDE_MIN}
      maxWidth={SIDE_MAX}
      defaultWidth={SIDE_DEFAULT}
      {miniYear}
      {miniMonth}
      {miniPrefix}
      {weekdayLabels}
      {miniWeeks}
      {weekDays}
      {sideKey}
      {sideHomework}
      {sideExams}
      {sideSessions}
      {sideLessons}
      {deadlines}
      {todayNow}
      moduleCodeFn={moduleCode}
      on:resize={(e) => setSideWidth(e.detail)}
      on:miniShift={(e) => (miniOffset += e.detail)}
      on:pickDate={(e) => pickDate(e.detail)}
      on:peekLink={(e) => peekLink(e.detail.event, e.detail.kind, e.detail.id)}
      on:openSession={(e) => openSessionPeek(e.detail)}
      on:openDay={(e) => openDay(e.detail)}
      on:addSession={(e) => openAdd('session', e.detail)}
      on:exportWeek={exportWeek}
    />
  {/if}
  </div>
</div>
{/if}

{#if !$isCalendarWorkspaceMode}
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
  {#key peek.kind + peek.id}
    <EventPeek kind={peek.kind} id={peek.id} x={peek.x} y={peek.y} on:close={() => (peek = null)} on:edit={(e) => peekEdit(e.detail)} on:plan={(e) => peekPlan(e.detail)} />
  {/key}
{/if}
{#if lessonPeek}
  {#key lessonPeek}
    <LessonPeek {...lessonPeek} on:close={() => (lessonPeek = null)} on:homework={(e) => addLessonHomework(e.detail)} on:peek={(e) => openPeek(e.detail)} />
  {/key}
{/if}
{#if sessionPeek}
  {#key sessionPeek.id}
    <SessionPeek id={sessionPeek.id} x={sessionPeek.x} y={sessionPeek.y} on:close={() => (sessionPeek = null)} on:edit={(e) => openSession(e.detail)} />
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
  <PlanSessionDialog open session={planSession} homeworkId={planHomeworkId} examId={planExamId} date={planDate} start={planStart} initialTitle={planTitle} initialMinutes={planMinutes} moduleId={planModule} on:close={() => { planOpen = false; planSession = null; planHomeworkId = null; planExamId = null; }} />
{/if}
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
    background: var(--seg-thumb);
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
    background: var(--seg-thumb);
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
  .kind.session.appointment {
    color: var(--ev-event);
  }
  .kind.hw {
    color: var(--ev-homework);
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
    padding: 10px var(--space-4);
    border-bottom: 1px solid var(--rule-soft);
  }
  .ag-day:last-child {
    border-bottom: 0;
  }
  .ag-day.today {
    background: color-mix(in srgb, var(--accent) 4%, transparent);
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
  @media (max-width: 640px) {
    .ag-day {
      grid-template-columns: 1fr;
      gap: 0;
    }
    .grid .day {
      align-items: center;
      min-height: 52px;
      padding: 6px 2px;
    }
  }
  /* Day view: the week as a strip of days. */
  .strip {
    display: grid;
    grid-template-columns: repeat(var(--strip-cols, 7), minmax(0, 1fr));
    gap: 2px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--rule);
  }
  .strip-day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-height: 54px;
    padding: 6px 0 5px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .strip-day:hover {
      background: var(--surface-2);
    }
  }
  .s-wd {
    color: var(--ink-3);
    font-size: 0.6875rem;
    font-weight: 500;
    letter-spacing: 0;
  }
  .s-num {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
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
  .day-body,
  .phone-week,
  .phone-month {
    touch-action: pan-y;
  }
  .day-panel,
  .page > section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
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
  .list {
    padding: var(--space-1);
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
  .small {
    font-size: var(--text-xs);
  }

  /* ==================== DESKTOP: edge-to-edge workspace ==================== */
  .cal-page {
    display: flex;
    flex-direction: column;
    flex: 1;
    gap: 0;
    min-height: 0;
    height: 100%;
    background: var(--frame);
  }
  .cal-layout {
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .cal-page .calendar {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    background: var(--frame);
  }
  .cal-page .calendar.view-fade {
    animation: cal-view-fade 160ms var(--ease-out);
  }
  .cal-page .calendar.shift-right {
    animation: cal-shift-right 180ms var(--ease-out);
  }
  .cal-page .calendar.shift-left {
    animation: cal-shift-left 180ms var(--ease-out);
  }
  @keyframes cal-view-fade {
    from { opacity: 0.78; transform: scale(0.993); }
  }
  @keyframes cal-shift-right {
    from { opacity: 0.8; transform: translate3d(28px, 0, 0); }
  }
  @keyframes cal-shift-left {
    from { opacity: 0.8; transform: translate3d(-28px, 0, 0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .cal-page .calendar.view-fade,
    .cal-page .calendar.shift-right,
    .cal-page .calendar.shift-left {
      animation: none;
    }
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
</style>
