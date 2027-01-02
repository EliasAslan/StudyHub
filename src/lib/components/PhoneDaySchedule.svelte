<script>
  /**
   * Visual chronological day schedule tailored for Phone Mode's Calendar "Tag" view.
   * Works for any selected date: renders due homework / untimed exams / unplaced
   * sessions at the top, followed by lessons, timed exams, study sessions (with
   * one-tap Focus start), external busy times, and tappable free-time slots.
   */
  import { isAppointment, sessionColor, sessionIcon, sessionName } from '../data/appointments.js';
  import { openExternalEvent } from '../stores/externalEvent.js';
  import { createEventDispatcher, onMount, onDestroy, tick } from 'svelte';
  import { animateEntrance } from '../services/motion.js';
  import { appState, moduleColors } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, parseDateKey } from '../data/dates.js';
  import {
    dayLoad,
    formatMinutes,
    freeDayFor,
    fromMinutes,
    lessonsOnDate,
    sessionConflicts,
    sessionsOnDate,
    toMinutes,
  } from '../data/planning.js';
  import { lessonLabel } from '../data/schedule.js';
  import { startFocusOn } from '../services/focusStart.js';
  import { navigate } from '../router.js';
  import Icon from './Icon.svelte';

  export let dateKey = todayKey();

  const dispatch = createEventDispatcher();
  let schedListEl;
  let entranceCleanup = null;
  let lastAnimatedDate = null;

  function runEntrance() {
    if (!schedListEl) return;
    entranceCleanup?.();
    entranceCleanup = animateEntrance(schedListEl, '.slot, .slot-gap', {
      leadY: 8,
      supportY: 5,
      maxAnimated: 6,
    });
  }

  onMount(() => {
    lastAnimatedDate = dateKey;
    runEntrance();
  });

  onDestroy(() => {
    entranceCleanup?.();
  });

  function syncDateEntrance(key) {
    if (!key || lastAnimatedDate === null || key === lastAnimatedDate) return;
    lastAnimatedDate = key;
    tick().then(runEntrance);
  }

  $: syncDateEntrance(dateKey);

  $: nowDate = new Date($clockNow);
  $: today = todayKey(nowDate);
  $: isToday = dateKey === today;
  $: isPast = dateKey < today;
  $: minute = nowDate.getHours() * 60 + nowDate.getMinutes();

  $: freeDay = freeDayFor($planningState.settings, dateKey);
  $: dueHomework = ($appState.homework || []).filter((h) => h.dueDate === dateKey && !h.done);
  $: untimedExams = ($appState.exams || []).filter((e) => e.date === dateKey && !e.time);
  $: allSessions = sessionsOnDate($planningState, dateKey).filter((s) => s.status !== 'skipped');
  $: unplacedSessions = allSessions.filter((s) => !s.start);
  $: hasAllDay = untimedExams.length > 0 || dueHomework.length > 0 || unplacedSessions.length > 0;

  function moduleOf(id) {
    return id ? ($appState.modules || []).find((m) => m.id === id) || null : null;
  }

  $: schedule = buildDayItems($planningState, dateKey, isToday, isPast, minute);
  $: nowIndex = isToday ? schedule.findIndex((i) => !i.past && !i.now && i.start > minute) : -1;
  $: hasNowItem = isToday && schedule.some((i) => i.now);
  $: hasTimedEvents = schedule.some((i) => i.kind !== 'free');

  function buildDayItems(state, key, todayFlag, pastFlag, nowMin) {
    const items = [];
    for (const l of lessonsOnDate(state, key)) {
      const start = toMinutes(l.start);
      const end = toMinutes(l.end);
      if (start == null || end == null || end <= start) continue;
      const mod = moduleOf(l.moduleId);
      items.push({
        kind: 'lesson',
        id: `l-${l.id}`,
        start,
        end,
        title: lessonLabel(state, l),
        detail: [l.room, mod?.code && mod.code !== lessonLabel(state, l) ? mod.code : ''].filter(Boolean).join(' · '),
        bar: $moduleColors.get(l.moduleId) || 'var(--ink-3)',
        ref: l,
      });
    }
    for (const e of state?.exams || []) {
      if (e.date !== key || !e.time) continue;
      const start = toMinutes(e.time);
      if (start == null) continue;
      const dur = Number(e.durationMinutes) || 60;
      const mod = moduleOf(e.moduleId);
      items.push({
        kind: 'exam',
        id: `e-${e.id}`,
        examId: e.id,
        start,
        end: start + dur,
        title: e.title || 'Prüfung',
        detail: ['Prüfung', mod?.code || mod?.title || '', formatMinutes(dur)].filter(Boolean).join(' · '),
        bar: 'var(--ev-exam)',
        ref: e,
      });
    }
    for (const s of sessionsOnDate(state, key)) {
      if (s.status === 'skipped' || !s.start) continue;
      const start = toMinutes(s.start);
      if (start == null) continue;
      const dur = Number(s.minutes) || 25;
      const mod = moduleOf(s.moduleId);
      const conflicts = sessionConflicts(state, s);
      items.push({
        kind: 'session',
        id: `s-${s.id}`,
        sessionId: s.id,
        start,
        end: start + dur,
        title: sessionName(s),
        detail: [isAppointment(s) ? s.external.location || 'Termin' : s.status === 'done' ? 'Erledigt' : 'Lernzeit', mod?.code || '', formatMinutes(dur)].filter(Boolean).join(' · '),
        done: s.status === 'done',
        conflict: conflicts.length > 0,
        bar: sessionColor(s),
        ref: s,
      });
    }
    for (const [i, b] of (state?.externalBusy?.[key] || []).entries()) {
      if (b && b.end > b.start) {
        items.push({
          kind: 'external',
          id: `ext-${i}`,
          start: b.start,
          end: b.end,
          title: b.title || 'Belegt',
          detail: [`${fromMinutes(b.start)}–${fromMinutes(b.end)}`, b.calendarName || b.source || 'Anderer Kalender'].join(' · '),
          bar: b.color || 'var(--ink-3)',
          ref: b,
        });
      }
    }

    if (!pastFlag) {
      const refDate = parseDateKey(key) || new Date();
      refDate.setHours(0, 0, 0, 0);
      const { gaps } = dayLoad(state, key, refDate);
      for (const g of gaps) {
        if (todayFlag && g.end <= nowMin) continue;
        const start = todayFlag && g.start < nowMin ? nowMin : g.start;
        if (g.end - start < 30) continue;
        items.push({
          kind: 'free',
          id: `free-${g.start}`,
          start,
          end: g.end,
          title: 'Freie Zeit',
          detail: formatMinutes(g.end - start),
          bar: 'transparent',
        });
      }
    }

    items.sort((a, b) => a.start - b.start || (a.kind === 'free' ? 1 : -1));
    return items.map((item) => ({
      ...item,
      from: fromMinutes(item.start),
      to: fromMinutes(item.end),
      past: pastFlag || (todayFlag && item.end <= nowMin),
      now: todayFlag && item.start <= nowMin && nowMin < item.end,
    }));
  }

  function startSession(session) {
    startFocusOn({ kind: 'session', id: session.id }, { minutes: Math.min(Number(session.minutes) || 25, 90) });
    navigate('/focus');
  }

  function planInGap(startMin) {
    const rounded = Math.ceil(startMin / 15) * 15;
    dispatch('new', { date: dateKey, start: fromMinutes(rounded) });
  }
</script>

<div class="pday">
  {#if freeDay}
    <div class="free-banner">
      <span class="free-dot" aria-hidden="true"></span>
      <span>Kein Unterricht · <strong>{freeDay.label || 'Freier Tag'}</strong></span>
    </div>
  {/if}

  {#if hasAllDay}
    <section class="allday-card" aria-label="An diesem Tag fällig oder ohne feste Zeit">
      <p class="eyebrow">Fällig & ohne Zeit</p>
      <ul class="allday-list">
        {#each untimedExams as ex (ex.id)}
          {@const mod = moduleOf(ex.moduleId)}
          <li>
            <a class="allday-row exam" href={`#/exams?id=${ex.id}`}>
              <span class="row-icon exam"><Icon name="exams" size={16} /></span>
              <span class="row-copy">
                <span class="row-title">{ex.title}</span>
                <span class="row-sub">Prüfung{mod ? ` · ${mod.code || mod.title}` : ''}</span>
              </span>
              <Icon name="chevronRight" size={15} />
            </a>
          </li>
        {/each}
        {#each dueHomework as hw (hw.id)}
          {@const mod = moduleOf(hw.moduleId)}
          <li>
            <a class="allday-row hw" href={`#/homework?id=${hw.id}`}>
              <span class="row-icon hw"><Icon name="homework" size={16} /></span>
              <span class="row-copy">
                <span class="row-title">{hw.title}</span>
                <span class="row-sub">
                  Fällig{mod ? ` · ${mod.code || mod.title}` : ''}{hw.estimateMinutes ? ` · ${formatMinutes(hw.estimateMinutes)}` : ''}
                </span>
              </span>
              <Icon name="chevronRight" size={15} />
            </a>
          </li>
        {/each}
        {#each unplacedSessions as se (se.id)}
          <li class="allday-session">
            <button class="allday-row session" class:done={se.status === 'done'} type="button" on:click={() => dispatch('open', se)}>
              <span class="row-icon session"><Icon name={sessionIcon(se)} size={16} /></span>
              <span class="row-copy">
                <span class="row-title">{sessionName(se)}</span>
                <span class="row-sub">{isAppointment(se) ? 'Termin · ganztägig' : `Ohne Uhrzeit · ${formatMinutes(se.minutes)}`}</span>
              </span>
            </button>
            {#if se.status === 'planned' && !isAppointment(se)}
              <button
                class="play-btn"
                type="button"
                aria-label={`${se.title || 'Lernzeit'} starten`}
                on:click={() => startSession(se)}
              >
                <Icon name="play" size={15} />
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="sched-card" aria-label="Tagesplan">
    {#if schedule.length}
      <ol class="sched-list" bind:this={schedListEl}>
        {#each schedule as item, i (item.id)}
          {#if i === nowIndex && !hasNowItem}
            <li class="now-bar" aria-label={`Jetzt, ${fromMinutes(minute)}`}>
              <span class="now-time">{fromMinutes(minute)}</span>
              <span class="now-line" aria-hidden="true"></span>
            </li>
          {/if}

          {#if item.kind === 'free'}
            <li class="slot-gap" class:current={item.now}>
              <button
                class="gap-divider"
                type="button"
                aria-label={`${item.now ? `Noch ${item.detail} frei` : `${item.detail} frei`} (${item.from} bis ${item.to}), Lernzeit planen`}
                on:click={() => planInGap(item.start)}
              >
                <span class="gap-line" aria-hidden="true"></span>
                <span class="gap-label">
                  {#if item.now}<span class="live-tag">Jetzt</span>{/if}
                  {item.now ? `Noch ${item.detail} frei` : `${item.detail} frei`}
                </span>
                <span class="gap-plus" aria-hidden="true"><Icon name="plus" size={11} stroke={2.2} /></span>
                <span class="gap-line" aria-hidden="true"></span>
              </button>
            </li>
          {:else}
          <li class="slot {item.kind}" class:past={item.past} class:current={item.now} class:done={item.done}>
            <div class="time-col">
              <span class="t-from">{item.from}</span>
              <span class="t-to">{item.to}</span>
            </div>

            {#if item.kind === 'session'}
              <div class="session-wrap">
                <button
                  class="block session-block"
                  class:appointment={isAppointment(item.ref)}
                  class:conflict={item.conflict}
                  type="button"
                  style:--bar={item.bar}
                  on:click={() => dispatch('open', item.ref)}
                >
                  <span class="block-title">{item.title}</span>
                  <span class="block-sub">
                    {#if item.now}<span class="live-tag">Jetzt</span>{/if}
                    {item.conflict ? 'Überschneidung · ' : ''}{item.detail}
                  </span>
                </button>
                {#if !item.done && !item.past && !isAppointment(item.ref)}
                  <button
                    class="play-btn"
                    type="button"
                    aria-label={`${item.title} starten`}
                    on:click={() => startSession(item.ref)}
                  >
                    <Icon name="play" size={15} />
                  </button>
                {/if}
              </div>
            {:else if item.kind === 'exam'}
              <a class="block exam-block" href={`#/exams?id=${item.examId}`} style:--bar={item.bar}>
                <span class="block-title">{item.title}</span>
                <span class="block-sub">
                  {#if item.now}<span class="live-tag">Jetzt</span>{/if}
                  {item.detail}
                </span>
              </a>
            {:else if item.kind === 'external' && item.ref?.eventId}
              <button class="block external-block clickable" type="button" style:--bar={item.bar} on:click={() => openExternalEvent(item.ref)}>
                <span class="block-title">{item.title}</span>
                <span class="block-sub">
                  {#if item.now}<span class="live-tag">Jetzt</span>{/if}
                  {item.detail}
                </span>
              </button>
            {:else}
              <button
                class="block {item.kind}-block clickable"
                type="button"
                style:--bar={item.bar}
                on:click={(e) => item.kind === 'lesson' && dispatch('lesson', { lesson: item.ref, date: dateKey, x: e.clientX, y: e.clientY })}
              >
                <span class="block-title">{item.title}</span>
                {#if item.detail || item.now}
                  <span class="block-sub">
                    {#if item.now}<span class="live-tag">Jetzt</span>{/if}
                    {item.detail || 'Unterricht'}
                  </span>
                {/if}
              </button>
            {/if}
          </li>
          {/if}
        {/each}

        {#if isToday && nowIndex === -1 && !hasNowItem && schedule.length}
          <li class="now-bar" aria-label={`Jetzt, ${fromMinutes(minute)}`}>
            <span class="now-time">{fromMinutes(minute)}</span>
            <span class="now-line" aria-hidden="true"></span>
          </li>
        {/if}
      </ol>

      {#if !hasTimedEvents}
        <p class="quiet-hint">Keine Lektionen oder festen Termine an diesem Tag.</p>
      {/if}
    {:else}
      <div class="empty-day">
        <p class="empty-title">{isPast ? 'Kein Eintrag an diesem Tag.' : 'Dieser Tag ist noch ganz frei.'}</p>
        <div class="empty-actions">
          <button class="btn btn-sm btn-primary" type="button" on:click={() => dispatch('new', { date: dateKey, start: '' })}>
            <Icon name="plan" size={14} /> Lernzeit planen
          </button>
          <div class="empty-secondary">
            <button class="empty-text-btn" type="button" on:click={() => dispatch('add', { kind: 'homework', date: dateKey })}>
              + Hausaufgabe
            </button>
            <button class="empty-text-btn" type="button" on:click={() => dispatch('add', { kind: 'exam', date: dateKey })}>
              + Prüfung
            </button>
          </div>
        </div>
      </div>
    {/if}
  </section>
</div>

<style>
  .pday {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .free-banner {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border: 1px solid color-mix(in srgb, var(--ok) 28%, var(--rule));
    border-radius: var(--radius-card);
    background: color-mix(in srgb, var(--ok) 9%, var(--surface));
    box-shadow: var(--glass-highlight);
    color: var(--ink);
    font-size: var(--text-sm);
  }
  .free-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
    flex: none;
  }

  /* ---- All-day / due card ---- */
  .allday-card {
    padding: 10px 12px;
    border: 1px solid var(--rule-soft);
    border-radius: var(--radius-card);
    background: var(--surface-soft);
    box-shadow: var(--glass-highlight);
  }
  .sched-card {
    background: transparent;
    padding: 4px 0;
  }
  .eyebrow {
    margin-bottom: 8px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .allday-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .allday-session {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .allday-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 7px 10px;
    border: 0;
    border-radius: var(--radius-control);
    color: var(--ink);
    font: inherit;
    text-align: left;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }
  .allday-row.exam {
    background: var(--ev-exam-bg);
  }
  .allday-row.hw {
    background: var(--ev-homework-bg);
  }
  .allday-row.session {
    flex: 1;
    background: var(--ev-session-bg);
    cursor: pointer;
  }
  .allday-row.done .row-title {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .row-icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--surface) 75%, transparent);
    flex: none;
  }
  .row-icon.exam {
    color: var(--ev-exam);
  }
  .row-icon.hw {
    color: var(--ev-homework);
  }
  .row-icon.session {
    color: var(--ev-session);
  }
  .row-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .row-title {
    overflow: hidden;
    font-size: var(--text-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-sub {
    overflow: hidden;
    color: var(--ink-2);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ---- Chronological schedule ---- */
  .sched-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .slot {
    display: grid;
    grid-template-columns: 46px minmax(0, 1fr);
    align-items: stretch;
    gap: 10px;
  }
  .time-col {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    padding-top: 9px;
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
  }
  .t-from {
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .t-to {
    color: var(--ink-3);
    font-size: 0.6875rem;
  }
  .slot.past .t-from,
  .slot.past .block-title {
    color: var(--ink-3);
  }

  .block {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    min-height: 50px;
    padding: 8px 12px 8px 15px;
    border: 0;
    border-radius: var(--radius-control);
    box-shadow: var(--glass-highlight);
    color: var(--ink);
    font: inherit;
    text-align: left;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out);
  }
  .block:active {
    transform: scale(0.97);
  }
  .block.clickable {
    width: 100%;
    cursor: pointer;
  }
  .block:not(.free-block)::before {
    content: '';
    position: absolute;
    top: 9px;
    bottom: 9px;
    left: 6px;
    width: 3px;
    border-radius: 2px;
    background: var(--bar, var(--ink-3));
  }
  .slot.past .block:not(.free-block)::before {
    opacity: 0.45;
  }
  .lesson-block {
    background: var(--ev-lesson-bg);
  }
  .external-block {
    background: var(--surface-2);
  }
  .external-block.clickable {
    border: 0;
    width: 100%;
    font: inherit;
    text-align: left;
    color: inherit;
    cursor: pointer;
  }
  .exam-block {
    background: var(--ev-exam-bg);
  }
  .session-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .session-block {
    flex: 1;
    background: var(--ev-session-bg);
    cursor: pointer;
  }
  .session-block.appointment {
    background: color-mix(in srgb, var(--ev-event) 12%, var(--surface));
  }
  .session-block.conflict {
    box-shadow: inset 0 0 0 1px var(--warn);
  }
  .slot.done .session-block {
    background: var(--surface-2);
  }
  .slot.done .block-title {
    color: var(--ink-3);
    text-decoration: line-through;
  }
  .slot.current .block:not(.free-block) {
    box-shadow: 0 0 0 1.5px var(--accent);
  }

  .block-title {
    overflow: hidden;
    font-size: var(--text-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .block-sub {
    overflow: hidden;
    color: var(--ink-2);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .live-tag {
    display: inline-block;
    margin-right: 6px;
    color: var(--ok);
    font-weight: 700;
  }

  /* Quiet 1-line inline gap divider */
  .slot-gap {
    display: flex;
    align-items: center;
    padding-left: 56px;
  }
  .gap-divider {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 44px;
    padding: 0 2px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out), opacity 140ms var(--ease-out);
  }
  .gap-divider:active {
    transform: scale(0.97);
    opacity: 0.75;
  }
  .gap-line {
    flex: 1;
    height: 1px;
    background: var(--rule-soft);
  }
  .slot-gap.current .gap-line {
    background: color-mix(in srgb, var(--accent) 32%, var(--rule-soft));
  }
  .gap-label {
    flex: none;
    font-weight: 500;
    white-space: nowrap;
  }
  .slot-gap.current .gap-label {
    color: var(--ink-2);
  }
  .gap-plus {
    display: inline-grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--ink-2);
    flex: none;
  }

  .play-btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: var(--accent);
    box-shadow: var(--glass-highlight);
    color: var(--accent-ink);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out);
  }
  .play-btn:active {
    transform: scale(0.97);
  }
  @media (prefers-reduced-motion: reduce) {
    .block,
    .gap-divider,
    .play-btn {
      transition: none;
    }
    .block:active,
    .gap-divider:active,
    .play-btn:active {
      transform: none;
    }
  }

  .now-bar {
    display: grid;
    grid-template-columns: 46px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    height: 16px;
  }
  .now-time {
    text-align: right;
    color: var(--accent-strong);
    font-size: 0.6875rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .now-line {
    position: relative;
    height: 2px;
    border-radius: 1px;
    background: var(--accent);
  }
  .now-line::before {
    content: '';
    position: absolute;
    left: -3px;
    top: -3px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }

  .quiet-hint {
    margin: 10px 0 2px 56px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }

  .empty-day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 20px 10px;
    text-align: center;
  }
  .empty-title {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .empty-actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .empty-actions :global(.btn) {
    min-height: 44px;
    padding: 0 18px;
    border-radius: 12px;
  }
  .empty-secondary {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .empty-text-btn {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 8px;
    border: 0;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
</style>
