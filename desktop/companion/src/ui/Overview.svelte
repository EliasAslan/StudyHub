<script>
  /**
   * Redesigned Desktop Companion Expanded View (400 × 500px):
   * Calm, uncluttered 4-tab workspace replacing the stacked vertical scroll:
   *   Jetzt     — single focal anchor (running timer, active lesson, or top priority) + quiet "Danach"
   *   Heute     — crisp 2-column chronological time rail (lessons, sessions, exams, reminders)
   *   Aufgaben  — scannable Things-3 style task rows + pinned Smart Command Bar
   *   Meldungen — active alerts + upcoming reminders + one-tap time presets + Test Bubble
   */
  import { fade } from 'svelte/transition';
  import {
    appState,
    activeReminders,
    toggleHomework,
    completeReminder,
    reopenReminder,
    snoozeReminder,
    deleteReminder,
    createReminder,
  } from '../../../../src/lib/stores/app.js';
  import { planningState } from '../../../../src/lib/stores/planning.js';
  import { now as clockNow } from '../../../../src/lib/stores/clock.js';
  import { todayKey } from '../../../../src/lib/data/dates.js';
  import { dayContext, recommendNext } from '../../../../src/lib/data/today.js';
  import { todayChoice, choiceFor } from '../../../../src/lib/stores/viewPrefs.js';
  import { lessonsOnDate, sessionsOnDate, toMinutes, fromMinutes } from '../../../../src/lib/data/planning.js';
  import { lessonLabel } from '../../../../src/lib/data/schedule.js';
  import {
    CATEGORY_META,
    SNOOZE_OPTIONS,
    nextReminderDue,
    formatClockTime,
    formatReminderWhen,
    quickTimePresets,
  } from '../../../../src/lib/data/reminders.js';
  import {
    startPomodoro,
    pausePomodoro,
    resumePomodoro,
    dismissPomodoro,
    chooseBreak,
    startNextRound,
    recommendedBreakType,
    getPomodoroPrefs,
    STATUS,
    PHASE,
  } from '../../../../src/lib/services/pomodoroEngine.js';
  import { formatClock, progressPct, remainingMs, normalizeCycle } from '../../../../src/lib/services/pomodoro.js';
  import { toast } from '../../../../src/lib/stores/toast.js';
  import PlanSessionDialog from '../../../../src/lib/components/PlanSessionDialog.svelte';
  import Icon from '../../../../src/lib/components/Icon.svelte';
  import { openWeb } from '../native.js';
  import TaskList from './TaskList.svelte';
  import QuickAdd from './QuickAdd.svelte';
  import SignIn from './SignIn.svelte';

  export let linked = false;
  export let cloud = null;
  export let cloudState = {};
  export let timer = null;
  export let nowDate = new Date();
  export let activeAlerts = [];
  export let initialTab = 'now';
  export let onCollapse = () => {};
  export let onPanel = () => {};
  export let onSignedIn = () => {};
  export let onAlertDone = () => {};
  export let onAlertSnooze = () => {};
  export let onTestAlert = () => {};

  const TABS = [
    { id: 'now', label: 'Jetzt' },
    { id: 'today', label: 'Heute' },
    { id: 'tasks', label: 'Aufgaben' },
    { id: 'alerts', label: 'Meldungen' },
  ];

  let tab = initialTab || 'now';
  let lastInitial = initialTab;
  let plan = null;
  let selectedPresetDue = null;
  let showDoneHistory = false;

  $: if (initialTab && initialTab !== lastInitial) {
    lastInitial = initialTab;
    tab = initialTab;
  }

  const dayFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'short' });

  $: liveNow = nowDate || new Date($clockNow);
  $: today = todayKey(liveNow);
  $: nowMs = liveNow.getTime();
  $: nowMin = liveNow.getHours() * 60 + liveNow.getMinutes();
  $: context = dayContext($planningState, liveNow);
  $: primary = linked ? recommendNext($planningState, liveNow, choiceFor($todayChoice, today)).primary : null;

  $: tabIndex = Math.max(0, TABS.findIndex((t) => t.id === tab));
  $: alertBadge = activeAlerts.length;

  // Current lesson or planned session for the "Jetzt" focal canvas
  $: todayLessons = lessonsOnDate($planningState, today);
  $: todaySessions = sessionsOnDate($planningState, today).filter((s) => s.status === 'planned' && s.start);
  $: currentLesson = todayLessons.find((l) => toMinutes(l.start) <= nowMin && nowMin < toMinutes(l.end)) || null;
  $: currentSession =
    todaySessions.find((s) => {
      const start = toMinutes(s.start);
      return start <= nowMin && nowMin < start + (Number(s.minutes) || 45);
    }) || null;

  $: timerActive = !!timer && (timer.status === STATUS.running || timer.status === STATUS.paused || timer.status === STATUS.workDone || timer.status === STATUS.breakDone);
  $: timerClock = timer ? formatClock(remainingMs(timer, nowMs)) : '';
  $: timerPct = timer ? Math.max(0, Math.min(100, progressPct(timer, nowMs))) : 0;

  $: activeBlockProgress = (() => {
    if (currentSession) {
      const start = toMinutes(currentSession.start);
      const mins = Number(currentSession.minutes) || 45;
      const elapsed = Math.max(0, Math.min(mins, nowMin - start));
      return {
        kicker: `Lernzeit · bis ${fromMinutes(start + mins)}`,
        title: currentSession.title || 'Geplante Lernzeit',
        leftLabel: `Noch ${Math.max(1, mins - elapsed)} Min`,
        pct: Math.round((elapsed / mins) * 100),
        link: { kind: 'session', id: currentSession.id },
      };
    }
    if (currentLesson) {
      const start = toMinutes(currentLesson.start);
      const end = toMinutes(currentLesson.end);
      const total = Math.max(1, end - start);
      const elapsed = Math.max(0, Math.min(total, nowMin - start));
      return {
        kicker: `Lektion${currentLesson.room ? ` · Zimmer ${currentLesson.room}` : ''} · bis ${currentLesson.end}`,
        title: lessonLabel($planningState, currentLesson),
        leftLabel: `Noch ${Math.max(1, end - nowMin)} Min`,
        pct: Math.round((elapsed / total) * 100),
        link: null,
      };
    }
    return null;
  })();

  // Unified chronological list for "Heute" tab (lessons + sessions + exams + today's reminders)
  $: dayTimeline = (() => {
    const items = [];
    for (const l of todayLessons) {
      const startMin = toMinutes(l.start);
      const endMin = toMinutes(l.end);
      items.push({
        id: `lesson-${l.id}`,
        time: l.start,
        sortMin: startMin,
        title: lessonLabel($planningState, l),
        meta: [l.room ? `Z. ${l.room}` : null, `bis ${l.end}`].filter(Boolean).join(' · '),
        kind: 'lesson',
        live: startMin <= nowMin && nowMin < endMin,
        past: endMin <= nowMin,
      });
    }
    for (const s of todaySessions) {
      const startMin = toMinutes(s.start);
      const endMin = startMin + (Number(s.minutes) || 45);
      items.push({
        id: `session-${s.id}`,
        time: s.start,
        sortMin: startMin,
        title: s.title || 'Lernzeit',
        meta: `${s.minutes || 45} Min`,
        kind: 'session',
        live: startMin <= nowMin && nowMin < endMin,
        past: endMin <= nowMin,
        rawSession: s,
      });
    }
    for (const e of ($appState.exams || []).filter((x) => x.date === today)) {
      const startMin = e.time ? toMinutes(e.time) : 8 * 60;
      items.push({
        id: `exam-${e.id}`,
        time: e.time || 'Heute',
        sortMin: startMin,
        title: e.title || 'Prüfung',
        meta: 'Prüfung',
        kind: 'exam',
        live: false,
        past: !!e.time && startMin + 45 < nowMin,
      });
    }
    for (const r of $activeReminders) {
      const ts = nextReminderDue(r);
      if (todayKey(new Date(ts)) !== today) continue;
      const d = new Date(ts);
      const sortMin = d.getHours() * 60 + d.getMinutes();
      items.push({
        id: `rem-${r.id}`,
        time: formatClockTime(ts),
        sortMin,
        title: r.title,
        meta: CATEGORY_META[r.category]?.label || 'Erinnerung',
        kind: 'reminder',
        live: ts <= nowMs,
        past: false,
        reminderId: r.id,
      });
    }
    return items.sort((a, b) => a.sortMin - b.sortMin);
  })();

  // Quiet "Danach" preview for the Jetzt tab
  $: nextUp = (() => {
    const nextRem = $activeReminders[0];
    if (nextRem) {
      return {
        label: formatReminderWhen(nextReminderDue(nextRem), liveNow),
        title: nextRem.title,
        tab: 'alerts',
        icon: CATEGORY_META[nextRem.category]?.icon || 'bell',
      };
    }
    const upcomingSlot = dayTimeline.find((item) => !item.past && !item.live && item.sortMin > nowMin);
    if (upcomingSlot) {
      return {
        label: upcomingSlot.time,
        title: upcomingSlot.title,
        tab: 'today',
        icon: upcomingSlot.kind === 'exam' ? 'exams' : 'calendar',
      };
    }
    return null;
  })();

  $: upcomingReminders = $activeReminders.filter((r) => nextReminderDue(r) > nowMs);
  $: completedReminders = ($appState.reminders || [])
    .filter((r) => r.done)
    .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))
    .slice(0, 6);
  $: presets = quickTimePresets(liveNow);
  $: openHwCount = ($appState.homework || []).filter((h) => !h.done).length;
  $: quietSummary = [
    todayLessons.length ? `${todayLessons.length} ${todayLessons.length === 1 ? 'Lektion' : 'Lektionen'}` : null,
    openHwCount ? `${openHwCount} offen` : 'Alles erledigt',
  ]
    .filter(Boolean)
    .join(' · ');

  function headClick(event) {
    if (event.target.closest('button, a, input, select, textarea')) return;
    onCollapse();
  }

  function onTabKey(event, idx) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      tab = TABS[(idx + 1) % TABS.length].id;
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      tab = TABS[(idx - 1 + TABS.length) % TABS.length].id;
    }
  }

  function timerPrimaryAction() {
    if (!timer) {
      startPomodoro({ link: activeBlockProgress?.link || (primary ? { kind: primary.kind, id: primary.id } : null) });
      return;
    }
    if (timer.status === STATUS.running) pausePomodoro();
    else if (timer.status === STATUS.paused) resumePomodoro();
    else if (timer.status === STATUS.workDone) chooseBreak(recommendedBreakType(timer, normalizeCycle(getPomodoroPrefs())));
    else if (timer.status === STATUS.breakDone) startNextRound();
  }

  function completePrimary() {
    if (!primary || primary.kind !== 'homework') return;
    toggleHomework(primary.id);
    toast('Erledigt', { action: { label: 'Rückgängig', fn: () => toggleHomework(primary.id) } });
  }

  function quickPresetReminder(preset) {
    selectedPresetDue = preset.dueAt;
    toast(`Zeit gewählt: ${preset.label} — jetzt Titel eingeben`);
  }

  function markReminderDone(r) {
    completeReminder(r.id);
    if (r.repeat === 'none') {
      toast('Erinnerung erledigt', { action: { label: 'Rückgängig', fn: () => reopenReminder(r.id) } });
    }
  }
</script>

<div class="surface">
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <header class="head" on:click={headClick}>
    <span class="grip" aria-hidden="true" title="Klicken zum Verkleinern"></span>
    <div class="titles">
      <h1 class="date">{dayFmt.format(liveNow)}</h1>
      <p class="summary" class:warn={context.overloaded}>{context.overloaded ? 'Voller Tag' : quietSummary}</p>
    </div>
    <button class="icon" type="button" on:click={onPanel} aria-label="Grosses Panel öffnen" title="Grosses Panel">
      <Icon name="expand" size={15} />
    </button>
    <button class="icon" type="button" on:click={onCollapse} aria-label="Verkleinern" title="Verkleinern (Esc)">
      <Icon name="minus" size={15} />
    </button>
  </header>

  {#if !linked}
    <div class="pane">
      <SignIn {cloud} {cloudState} {onSignedIn} />
    </div>
  {:else}
    <div class="tabs-wrap">
      <div class="tabs" role="tablist" aria-label="Bereiche">
        <span class="tab-thumb" style:transform={`translateX(${tabIndex * 100}%)`} aria-hidden="true"></span>
        {#each TABS as t, idx (t.id)}
          <button
            type="button"
            role="tab"
            class="tab"
            class:on={tab === t.id}
            aria-selected={tab === t.id}
            tabindex={tab === t.id ? 0 : -1}
            on:click={() => (tab = t.id)}
            on:keydown={(e) => onTabKey(e, idx)}
          >
            <span>{t.label}</span>
            {#if t.id === 'alerts' && alertBadge > 0}
              <span class="tab-count">{alertBadge}</span>
            {/if}
          </button>
        {/each}
      </div>
    </div>

    <div class="pane" role="tabpanel">
      {#if tab === 'now'}
        <div class="now-view" in:fade={{ duration: 110 }}>
          {#if timerActive}
            <section class="hero">
              <p class="kicker">
                {timer.status === STATUS.workDone
                  ? 'Fokusrunde geschafft'
                  : timer.status === STATUS.breakDone
                    ? 'Pause vorbei'
                    : timer.phase === PHASE.work
                      ? timer.status === STATUS.paused ? 'Fokus · Pausiert' : 'Fokus aktiv'
                      : 'Pause'}
              </p>
              <p class="hero-clock">{timerClock}</p>
              <div class="progress-rail" aria-hidden="true">
                <span style:transform={`scaleX(${timerPct / 100})`}></span>
              </div>
              <div class="hero-actions">
                <button class="cta primary" type="button" on:click={timerPrimaryAction}>
                  <Icon name={timer.status === STATUS.running ? 'pause' : 'play'} size={14} />
                  <span>
                    {timer.status === STATUS.running
                      ? 'Pausieren'
                      : timer.status === STATUS.paused
                        ? 'Weiter'
                        : timer.status === STATUS.workDone
                          ? 'Pause starten'
                          : 'Nächste Runde'}
                  </span>
                </button>
                <button class="cta quiet" type="button" on:click={dismissPomodoro}>Beenden</button>
              </div>
            </section>
          {:else if activeBlockProgress}
            <section class="hero">
              <p class="kicker">{activeBlockProgress.kicker}</p>
              <h2 class="hero-title">{activeBlockProgress.title}</h2>
              <div class="progress-rail" aria-hidden="true">
                <span style:transform={`scaleX(${activeBlockProgress.pct / 100})`}></span>
              </div>
              <p class="hero-meta">{activeBlockProgress.leftLabel}</p>
              <div class="hero-actions">
                <button class="cta primary" type="button" on:click={timerPrimaryAction}>
                  <Icon name="play" size={14} />
                  <span>Fokus starten</span>
                </button>
                <button class="cta quiet" type="button" on:click={() => (tab = 'today')}>Tagesplan</button>
              </div>
            </section>
          {:else if primary}
            <section class="hero">
              <p class="kicker">Als Nächstes{primary.reasons?.[0] ? ` · ${primary.reasons[0]}` : ''}</p>
              <h2 class="hero-title">{primary.title}</h2>
              <div class="hero-actions">
                <button class="cta primary" type="button" on:click={() => startPomodoro({ link: { kind: primary.kind, id: primary.id } })}>
                  <Icon name="play" size={14} />
                  <span>Fokus starten</span>
                </button>
                {#if primary.kind === 'homework'}
                  <button class="cta quiet" type="button" on:click={completePrimary}>
                    <Icon name="check" size={14} />
                    <span>Erledigt</span>
                  </button>
                {/if}
                <button
                  class="cta quiet"
                  type="button"
                  on:click={() => (plan = primary.kind === 'exam' ? { examId: primary.id } : primary.kind === 'homework' ? { homeworkId: primary.id } : {})}
                >
                  Planen
                </button>
              </div>
            </section>
          {:else}
            <section class="hero calm">
              <p class="kicker">Ruhiger Moment</p>
              <h2 class="hero-title">Gerade drängt nichts.</h2>
              <p class="hero-meta">Starte eine freie Fokusrunde oder setze eine kurze Erinnerung.</p>
              <div class="hero-actions">
                <button class="cta primary" type="button" on:click={() => startPomodoro({ link: null })}>
                  <Icon name="play" size={14} />
                  <span>Fokus starten</span>
                </button>
                <button class="cta quiet" type="button" on:click={() => (tab = 'alerts')}>
                  <Icon name="bell" size={14} />
                  <span>Erinnerung</span>
                </button>
              </div>
            </section>
          {/if}

          <hr class="hairline" />

          {#if activeAlerts.length > 0}
            <button class="next-row alert-row" type="button" on:click={() => (tab = 'alerts')}>
              <span class="next-icon accent"><Icon name={activeAlerts[0].icon || 'bell'} size={15} /></span>
              <span class="next-copy">
                <span class="next-kicker">Aktive Meldung · {activeAlerts[0].timeLabel}</span>
                <span class="next-title">{activeAlerts[0].title}</span>
              </span>
              <Icon name="chevronRight" size={14} />
            </button>
          {:else if nextUp}
            <button class="next-row" type="button" on:click={() => (tab = nextUp.tab)}>
              <span class="next-icon"><Icon name={nextUp.icon} size={15} /></span>
              <span class="next-copy">
                <span class="next-kicker">Danach · {nextUp.label}</span>
                <span class="next-title">{nextUp.title}</span>
              </span>
              <Icon name="chevronRight" size={14} />
            </button>
          {:else}
            <div class="quiet-foot">
              <span>Heute keine weiteren Termine.</span>
              <button class="text-link" type="button" on:click={() => (plan = {})}>Lernzeit planen</button>
            </div>
          {/if}
        </div>
      {:else if tab === 'today'}
        <div class="today-view" in:fade={{ duration: 110 }}>
          {#if dayTimeline.length}
            <ul class="rail">
              {#each dayTimeline as item (item.id)}
                <li class="rail-row kind-{item.kind}" class:live={item.live} class:past={item.past}>
                  <span class="rail-time">{item.time}</span>
                  <span class="rail-dot" aria-hidden="true"></span>
                  <span class="rail-body">
                    <span class="rail-title">{item.title}</span>
                    {#if item.meta}<span class="rail-meta">{item.meta}</span>{/if}
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            <div class="empty-block">
              <p class="empty-title">Freier Tag</p>
              <p class="empty-sub">Keine Lektionen, Lernzeiten oder Erinnerungen für heute eingetragen.</p>
            </div>
          {/if}
          <div class="today-actions">
            <button class="cta quiet" type="button" on:click={() => (plan = {})}>
              <Icon name="plus" size={14} />
              <span>Lernzeit planen</span>
            </button>
            <button class="text-link" type="button" on:click={() => openWeb('#/calendar')}>Kalender öffnen</button>
          </div>
        </div>
      {:else if tab === 'tasks'}
        <div class="tasks-view" in:fade={{ duration: 110 }}>
          <TaskList days={7} limit={12} onPlan={(p) => (plan = p)} />
        </div>
      {:else}
        <div class="alerts-view" in:fade={{ duration: 110 }}>
          <div class="section-bar">
            <span class="section-label">Schnellzeit</span>
            <button class="text-link" type="button" on:click={onTestAlert}>Bubble testen</button>
          </div>

          <div class="preset-row" role="group" aria-label="Schnellzeit wählen">
            {#each presets as p (p.id)}
              <button
                type="button"
                class="preset-chip"
                class:on={selectedPresetDue === p.dueAt}
                on:click={() => quickPresetReminder(p)}
              >
                {p.label}
              </button>
            {/each}
          </div>

          {#if activeAlerts.length}
            <div class="block">
              <p class="section-label">Jetzt fällig</p>
              <ul class="alert-list">
                {#each activeAlerts as a (a.key)}
                  <li class="alert-item">
                    <span class="item-icon tone-{a.tone || 'accent'}"><Icon name={a.icon || 'bell'} size={15} /></span>
                    <div class="item-copy">
                      <span class="item-title">{a.title}</span>
                      <span class="item-meta">{a.kicker}{a.body ? ` · ${a.body}` : ''}</span>
                    </div>
                    <div class="item-actions">
                      <button class="mini ok" type="button" on:click={() => onAlertDone(a)} title="Erledigt" aria-label={`${a.title} erledigt`}>
                        <Icon name="check" size={13} stroke={2.4} />
                      </button>
                      <button class="mini" type="button" on:click={() => onAlertSnooze(a, SNOOZE_OPTIONS[0].minutes)} title="+10 Min schlummern">
                        10m
                      </button>
                    </div>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          <div class="block">
            <p class="section-label">Geplante Erinnerungen</p>
            {#if upcomingReminders.length}
              <ul class="alert-list">
                {#each upcomingReminders as r (r.id)}
                  <li class="alert-item">
                    <span class="item-icon"><Icon name={CATEGORY_META[r.category]?.icon || 'bell'} size={15} /></span>
                    <div class="item-copy">
                      <span class="item-title">{r.title}</span>
                      <span class="item-meta">{formatReminderWhen(nextReminderDue(r), liveNow)}{r.note ? ` · ${r.note}` : ''}</span>
                    </div>
                    <div class="item-actions">
                      <button class="mini" type="button" on:click={() => markReminderDone(r)} title="Erledigt" aria-label={`${r.title} erledigt`}>
                        <Icon name="check" size={13} stroke={2.2} />
                      </button>
                      <button class="mini danger" type="button" on:click={() => deleteReminder(r.id)} title="Löschen" aria-label={`${r.title} löschen`}>
                        <Icon name="trash" size={12} />
                      </button>
                    </div>
                  </li>
                {/each}
              </ul>
            {:else if !activeAlerts.length}
              <p class="empty-inline">Alles ruhig — tippe unten z. B. «Kunde anrufen 19:30».</p>
            {/if}
          </div>

          {#if completedReminders.length}
            <div class="block">
              <button class="history-toggle" type="button" aria-expanded={showDoneHistory} on:click={() => (showDoneHistory = !showDoneHistory)}>
                <span>Erledigt ({completedReminders.length})</span>
                <Icon name={showDoneHistory ? 'chevronDown' : 'chevronRight'} size={13} />
              </button>
              {#if showDoneHistory}
                <ul class="alert-list done-list">
                  {#each completedReminders as r (r.id)}
                    <li class="alert-item done">
                      <div class="item-copy">
                        <span class="item-title">{r.title}</span>
                        <span class="item-meta">{CATEGORY_META[r.category]?.label || 'Erinnerung'}</span>
                      </div>
                      <button class="mini" type="button" on:click={() => reopenReminder(r.id)} title="Wieder öffnen" aria-label="Wieder öffnen">
                        <Icon name="refresh" size={12} />
                      </button>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>

    {#if tab === 'tasks' || tab === 'alerts'}
      <footer class="foot">
        <QuickAdd
          defaultKind={tab === 'alerts' ? 'reminder' : 'homework'}
          presetDueAt={selectedPresetDue}
          onSaved={() => (selectedPresetDue = null)}
        />
      </footer>
    {/if}
  {/if}
</div>

{#if plan}
  <PlanSessionDialog
    open
    session={plan.session || null}
    homeworkId={plan.homeworkId || null}
    examId={plan.examId || null}
    start={plan.start || ''}
    on:close={() => (plan = null)}
    on:saved={() => (plan = null)}
  />
{/if}

<style>
  .surface {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.06);
  }
  .head {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 16px 12px 10px 16px;
    cursor: default;
  }
  .grip {
    position: absolute;
    top: 6px;
    left: 50%;
    width: 32px;
    height: 3.5px;
    border-radius: 2px;
    background: var(--ink-3);
    opacity: 0.35;
    transform: translateX(-50%);
    transition: opacity 120ms ease;
  }
  .head:hover .grip {
    opacity: 0.7;
  }
  .titles {
    flex: 1;
    min-width: 0;
  }
  .date {
    margin: 0;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 650;
    letter-spacing: -0.015em;
    line-height: 1.25;
  }
  .summary {
    margin: 1px 0 0;
    color: var(--ink-3);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .summary.warn {
    color: var(--warn);
    font-weight: 600;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .icon:hover {
    background: var(--c-fill);
    color: var(--ink);
  }
  .icon:focus-visible,
  .tab:focus-visible,
  .cta:focus-visible,
  .next-row:focus-visible,
  .preset-chip:focus-visible,
  .mini:focus-visible,
  .text-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  /* Sliding 4-tab segmented rail */
  .tabs-wrap {
    padding: 0 16px 10px;
  }
  .tabs {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    padding: 3px;
    border-radius: 11px;
    background: var(--c-fill);
  }
  .tab-thumb {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc((100% - 6px) / 4);
    border-radius: 8px;
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.16);
    transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
    pointer-events: none;
  }
  .tab {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 28px;
    padding: 0 4px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: 12px;
    font-weight: 550;
    white-space: nowrap;
    cursor: pointer;
    transition: color 140ms ease;
  }
  .tab.on {
    color: var(--ink);
    font-weight: 650;
  }
  .tab-count {
    display: inline-grid;
    place-items: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 10px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .pane {
    flex: 1;
    min-height: 0;
    padding: 6px 16px 16px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  /* JETZT tab: single dominant focal canvas */
  .now-view {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-top: 6px;
  }
  .hero {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .kicker {
    margin: 0;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .hero-title {
    margin: 0;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 650;
    line-height: 1.25;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  .hero-clock {
    margin: 2px 0;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 46px;
    font-weight: 300;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .hero-meta {
    margin: 0;
    color: var(--ink-2);
    font-size: 13px;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
  }
  .progress-rail {
    height: 4px;
    border-radius: 999px;
    background: var(--c-track, var(--rule));
    overflow: hidden;
  }
  .progress-rail span {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    background: var(--accent);
    transform-origin: left center;
    transition: transform 500ms linear;
  }
  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }
  .cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 14px;
    border: 0;
    border-radius: 10px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: opacity 120ms ease, background-color 120ms ease, transform 100ms ease;
  }
  .cta:active {
    transform: scale(0.97);
  }
  .cta.primary {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .cta.primary:hover {
    opacity: 0.92;
  }
  .cta.quiet {
    background: var(--c-fill);
    color: var(--ink);
  }
  .cta.quiet:hover {
    background: var(--c-fill-hover);
  }
  .hairline {
    margin: 2px 0;
    border: 0;
    border-top: 1px solid var(--rule);
  }
  .next-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 10px 10px;
    border: 0;
    border-radius: 12px;
    background: var(--c-fill);
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color 120ms ease;
  }
  .next-row:hover {
    background: var(--c-fill-hover);
  }
  .next-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink-2);
  }
  .next-icon.accent {
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
    color: var(--accent-strong);
  }
  .next-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .next-kicker {
    color: var(--ink-3);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }
  .next-title {
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .quiet-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--ink-3);
    font-size: 12.5px;
  }

  /* HEUTE tab: crisp 2-column time rail */
  .today-view {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .rail {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rail-row {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 8px 4px;
    border-bottom: 1px solid var(--rule);
  }
  .rail-row:last-child {
    border-bottom: 0;
  }
  .rail-row.past {
    opacity: 0.48;
  }
  .rail-time {
    flex: none;
    width: 44px;
    color: var(--ink-3);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .rail-row.live .rail-time {
    color: var(--accent-strong);
  }
  .rail-dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--rule-strong);
    align-self: center;
  }
  .rail-row.live .rail-dot {
    background: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .rail-row.kind-exam .rail-dot {
    background: var(--warn);
  }
  .rail-row.kind-reminder .rail-dot {
    background: var(--ok);
  }
  .rail-body {
    display: flex;
    flex: 1;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .rail-title {
    font-size: 13.5px;
    font-weight: 550;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rail-meta {
    flex: none;
    color: var(--ink-3);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }
  .today-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 4px;
  }

  /* MELDUNGEN tab */
  .alerts-view {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .section-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .section-label {
    margin: 0;
    color: var(--ink-3);
    font-size: 11.5px;
    font-weight: 600;
  }
  .preset-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: -6px;
  }
  .preset-chip {
    min-height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: var(--c-fill);
    color: var(--ink-2);
    font: inherit;
    font-size: 12px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .preset-chip:hover {
    background: var(--c-fill-hover);
    color: var(--ink);
  }
  .preset-chip.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .alert-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .alert-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 4px;
    border-bottom: 1px solid var(--rule);
  }
  .alert-item:last-child {
    border-bottom: 0;
  }
  .alert-item.done {
    opacity: 0.55;
  }
  .item-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: var(--c-fill);
    color: var(--ink-2);
  }
  .item-icon.tone-call,
  .item-icon.tone-ok {
    background: color-mix(in srgb, var(--ok) 18%, var(--c-fill));
    color: var(--ok);
  }
  .item-icon.tone-warn {
    background: color-mix(in srgb, var(--warn) 18%, var(--c-fill));
    color: var(--warn);
  }
  .item-icon.tone-accent {
    background: color-mix(in srgb, var(--accent) 18%, var(--c-fill));
    color: var(--accent-strong);
  }
  .item-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .item-title {
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .item-meta {
    color: var(--ink-3);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .item-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
  }
  .mini {
    display: inline-grid;
    place-items: center;
    min-width: 28px;
    height: 28px;
    padding: 0 7px;
    border: 0;
    border-radius: 8px;
    background: var(--c-fill);
    color: var(--ink-2);
    font: inherit;
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .mini:hover {
    background: var(--c-fill-hover);
    color: var(--ink);
  }
  .mini.ok {
    background: color-mix(in srgb, var(--ok) 18%, var(--c-fill));
    color: var(--ok);
  }
  .mini.danger:hover {
    color: var(--danger);
  }
  .history-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    padding: 2px 0;
    border: 0;
    background: none;
    color: var(--ink-3);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .history-toggle:hover {
    color: var(--ink);
  }
  .empty-block {
    padding: 28px 8px;
    text-align: center;
  }
  .empty-title {
    margin: 0;
    font-size: 15px;
    font-weight: 650;
  }
  .empty-sub,
  .empty-inline {
    margin: 4px 0 0;
    color: var(--ink-3);
    font-size: 12.5px;
    line-height: 1.45;
  }
  .text-link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .text-link:hover {
    text-decoration: underline;
  }
  .foot {
    padding: 10px 12px 12px;
    border-top: 1px solid var(--rule);
  }
  @media (prefers-reduced-motion: reduce) {
    .tab-thumb,
    .progress-rail span {
      transition: none;
    }
  }
</style>
