<script>
  /**
   * Heute answers three questions, in this order:
   *   Jetzt      — what should I do next, and why?
   *   Heute      — how does my day look (lessons, sessions, free time)?
   *   Demnächst  — what needs a decision in the next days?
   * Next to it stands the homework of the next week (TodayHomework). Own
   * points and "studiert heute" stay in the checklist below it.
   *
   * In phone mode ($mobileMode), Heute adapts into a compact touch-first
   * layout: greeting header, 3-tile glance strip, NowCard, and a thumb-reach
   * segmented switcher for Aufgaben / Tagesablauf / Demnächst.
   */
  import { onMount, onDestroy, tick } from 'svelte';
  import {
    appState,
    updateSettings,
    toggleChecklistItem,
    addChecklistItem,
    deleteChecklistItem,
    cloudUpdateReminder,
  } from '../stores/app.js';
  import { animateEntrance, trayReveal } from '../services/motion.js';
  import { planningState } from '../stores/planning.js';
  import { todayChoice, choiceFor, mobilePref, normalizeMobilePref } from '../stores/viewPrefs.js';
  import { checklistForDay } from '../data/checklist.js';
  import { dayContext, lookAhead, recommendNext } from '../data/today.js';
  import { formatMinutes } from '../data/planning.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey } from '../data/dates.js';
  import { defaultLinkColor, safeExternalUrl } from '../data/entities.js';
  import { mobileMode } from '../stores/mobile.js';
  import Checklist from '../components/Checklist.svelte';
  import NowCard from '../components/NowCard.svelte';
  import DayTimeline from '../components/DayTimeline.svelte';
  import LookAhead from '../components/LookAhead.svelte';
  import TodayHomework from '../components/TodayHomework.svelte';
  import PlanSessionDialog from '../components/PlanSessionDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import { requestCapture } from '../stores/ui.js';
  import { hint } from '../actions/hint.js';

  let plan = null; // { session, homeworkId, examId, date, start }
  let aheadExpanded = false;
  let todayEl;
  let alertBodyEl;
  let cleanups = [];

  onMount(() => {
    if (todayEl) cleanups.push(animateEntrance(todayEl));
  });
  onDestroy(() => {
    for (const fn of cleanups) fn?.();
    cleanups = [];
  });

  async function toggleAhead() {
    aheadExpanded = !aheadExpanded;
    if (aheadExpanded) {
      await tick();
      if (alertBodyEl) cleanups.push(trayReveal(alertBodyEl));
    }
  }

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
  const focusShortcutLabel = isMac ? '⌘⇧H' : 'Ctrl Shift H';
  const LINK_ICONS = { teams: 'teams', onenote: 'onenote', website: 'website', youtube: 'youtube', custom: 'links' };
  const dayMonth = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: focusOnly = !!$appState.settings.focusOnly;
  $: calmToday = normalizeMobilePref($mobilePref).calmToday;
  $: context = dayContext($planningState, dayNow);
  $: spotlight = recommendNext($planningState, dayNow, choiceFor($todayChoice, today)).primary;
  $: spotlightHomeworkId = spotlight?.kind === 'homework' ? spotlight.id : null;
  $: ownItems = checklistForDay($appState, dayNow).items.filter((item) => item.kind !== 'homework');
  $: pendingChanges = Number($appState.settings.changeCount) || 0;
  $: isFresh = !($appState.modules || []).length && !($appState.homework || []).length && !($appState.exams || []).length && !($appState.lessons || []).length;
  $: programModules = ($appState.modules || []).filter((m) => m.programId === $appState.settings.currentProgramId);
  $: shortcuts = ($appState.links || [])
    .filter((link) => safeExternalUrl(link.url) && (!link.moduleId || programModules.some((m) => m.id === link.moduleId)))
    .slice(0, 5);

  // Phone glance metrics & ahead alert count
  $: openHomework = ($appState.homework || []).filter((h) => !h.done);
  $: overdueCount = openHomework.filter((h) => h.dueDate && h.dueDate < today).length;
  $: dueTodayCount = openHomework.filter((h) => h.dueDate === today).length;
  $: aheadSummary = $mobileMode ? lookAhead($planningState, dayNow) : null;
  $: aheadAlertCount = aheadSummary ? aheadSummary.attention.filter((r) => r.needsAction).length : 0;

  // Calm daily momentum: only shown once the user has actually completed something today.
  $: todayStartMs = new Date(dayNow.getFullYear(), dayNow.getMonth(), dayNow.getDate()).getTime();
  $: doneHomeworkToday = ($appState.homework || []).filter((h) => h.done && (h.doneAt || 0) >= todayStartMs).length;
  $: doneSessionsToday = ($appState.sessions || []).filter((s) => s.date === today && s.status === 'done').length;
  $: doneChecklistToday = ownItems.filter((i) => i.checked).length;
  $: doneTodayTotal = doneHomeworkToday + doneSessionsToday + doneChecklistToday;
  $: focusedTodayMin = Number($appState.focusLog?.[today]) || 0;
  $: allDueCleared = overdueCount === 0 && dueTodayCount === 0 && doneTodayTotal > 0;

  function openCapture(mode) {
    requestCapture(mode);
  }

  function planFromNow(candidate) {
    plan =
      candidate?.kind === 'homework'
        ? { homeworkId: candidate.id, date: today }
        : candidate?.kind === 'exam'
          ? { examId: candidate.id, date: today }
          : { date: today };
  }

  function planFromTimeline(session, start) {
    plan = session ? { session } : { date: today, start };
  }

  function planFromAhead({ homeworkId = null, examId = null, date = null }) {
    plan = { homeworkId, examId, date: date || '' };
  }
</script>

<div class="today" bind:this={todayEl} class:focus-only={focusOnly} class:phone={$mobileMode}>
  {#if $mobileMode}
    <header class="phone-head">
      <h1>Heute</h1>
      <p class="phone-date">
        <span>{dayMonth.format(dayNow)}</span><span class="sep" aria-hidden="true">·</span>{#if context.overloaded}<span class="phone-warn">Voller Tag</span>{:else if context.freeMinutes}<span>{formatMinutes(context.freeMinutes)} frei</span>{:else}<span>{context.title}</span>{/if}
      </p>
      {#if doneTodayTotal > 0 || focusedTodayMin > 0}
        <p class="momentum-line" class:cleared={allDueCleared} aria-live="polite">
          <Icon name="check" size={13} stroke={2.4} />
          <span>
            {#if allDueCleared}Heute alles erledigt{:else}{doneTodayTotal > 0 ? `${doneTodayTotal} erledigt` : ''}{/if}{#if focusedTodayMin > 0}{doneTodayTotal > 0 || allDueCleared ? ' · ' : ''}{formatMinutes(focusedTodayMin)} fokussiert{/if}
          </span>
        </p>
      {/if}
    </header>
  {:else}
    <header class="page-head">
      <div class="head-copy">
        <h1>Heute</h1>
        <p class="date"><span class="nowrap">{dayMonth.format(dayNow)}</span><span class="sep" aria-hidden="true">·</span><span class="kind nowrap" class:warn={context.overloaded}>{context.overloaded ? 'Voller Tag' : context.title}</span></p>
        <p class="context">{context.line}</p>
      </div>
      <div class="head-actions">
        <button class="quick-add" type="button" on:click={() => openCapture('homework')}>
          <Icon name="plus" size={15} stroke={2} />
          <span>Hausaufgabe</span>
        </button>
        <button
          class="focus-pill"
          class:active={focusOnly}
          type="button"
          aria-pressed={focusOnly}
          aria-label={focusOnly ? 'Alle Bereiche zeigen' : 'Nur das Wichtigste zeigen'}
          use:hint={{ text: focusOnly ? 'Alle Bereiche zeigen' : 'Nur das Wichtigste', shortcut: focusShortcutLabel }}
          on:click={() => updateSettings({ focusOnly: !focusOnly })}
        >
          <Icon name="essentials" size={16} />
        </button>
      </div>
    </header>
  {/if}

  {#if $cloudUpdateReminder}
    <a class="backup-note" href="#/settings/data">
      <span class="dot" aria-hidden="true"></span>
      <span class="backup-text">{pendingChanges} {pendingChanges === 1 ? 'Änderung ist' : 'Änderungen sind'} noch nicht in der Cloud.</span>
      <span class="backup-action">Jetzt sichern</span>
    </a>
  {/if}

  {#if isFresh}
    <section class="start" class:phone-card={$mobileMode} aria-labelledby="start-title">
      <div class="start-lead">
        <h2 id="start-title">Los geht’s</h2>
        <p>Erfasse zuerst eine anstehende Aufgabe — Heute zeigt dir dann direkt, was als Nächstes dran ist.</p>
        <div class="start-cta">
          <button class="btn btn-primary" type="button" on:click={() => openCapture('homework')}>
            <Icon name="plus" size={16} /> Erste Hausaufgabe erfassen
          </button>
        </div>
        <div class="start-optional">
          <span class="start-opt-label">Optional danach:</span>
          <button class="text-btn" type="button" on:click={() => openCapture('module')}>Modul anlegen</button>
          <span class="start-sep" aria-hidden="true">·</span>
          <a class="text-btn" href="#/settings/schedule">Stundenplan eintragen</a>
        </div>
      </div>
      {#if !$mobileMode}
        <aside class="start-preview" aria-label="Beispiel einer Empfehlung">
          <div class="preview-head">
            <span class="preview-tag">Beispiel</span>
            <span class="preview-eyebrow">Als Nächstes · MAT</span>
          </div>
          <p class="preview-title">Übungsblatt 4 fertig rechnen</p>
          <p class="preview-meta">Morgen fällig · 30 Min · passt in deine freie Zeit</p>
          <div class="preview-actions" aria-hidden="true">
            <span class="preview-btn primary">Fokus starten</span>
            <span class="preview-btn">Erledigt</span>
          </div>
        </aside>
      {/if}
    </section>
  {:else if $mobileMode}
    <NowCard onPlan={planFromNow} />

    {#if !focusOnly && aheadAlertCount > 0}
      <section class="brief-alert" aria-label="Demnächst">
        <button
          class="brief-alert-toggle"
          type="button"
          aria-expanded={aheadExpanded}
          on:click={toggleAhead}
        >
          <span class="brief-alert-dot" aria-hidden="true"></span>
          <span class="brief-alert-text">
            <strong>{aheadAlertCount} {aheadAlertCount === 1 ? 'Termin braucht' : 'Termine brauchen'} Planung</strong>
            <span>Demnächst</span>
          </span>
          <span class="brief-alert-chev" class:open={aheadExpanded} aria-hidden="true">
            <Icon name="chevronDown" size={16} />
          </span>
        </button>
        {#if aheadExpanded}
          <div class="brief-alert-body" bind:this={alertBodyEl}>
            <LookAhead onPlan={planFromAhead} limit={4} />
            <a href="#/calendar?view=agenda" class="phone-more-link">Agenda öffnen</a>
          </div>
        {/if}
      </section>
    {/if}

    {#if !focusOnly}
      <section class="brief-section" aria-labelledby="homework-title">
        <div class="brief-head">
          <h2 id="homework-title">Aufgaben</h2>
          <a href="#/homework" class="brief-link">{openHomework.length > 0 ? `Alle ${openHomework.length}` : 'Alle'}</a>
        </div>
        <TodayHomework onPlan={planFromAhead} excludeId={spotlightHomeworkId} limit={3} />
        <div class="own-points">
          <h3 id="checklist-title">Checkliste</h3>
          <Checklist
            items={ownItems}
            on:toggle={(e) => toggleChecklistItem(e.detail)}
            on:add={(e) => addChecklistItem(e.detail)}
            on:remove={(e) => deleteChecklistItem(e.detail.id)}
          />
        </div>
      </section>
    {/if}

    <section class="brief-section" aria-labelledby="day-title">
      <div class="brief-head">
        <h2 id="day-title">Tagesablauf</h2>
        <a href="#/calendar?view=day" class="brief-link">Plan öffnen</a>
      </div>
      <DayTimeline onPlan={planFromTimeline} compact />
    </section>

    {#if !focusOnly && shortcuts.length && !calmToday}
      <nav class="phone-links" aria-label="Links">
        {#each shortcuts as link (link.id)}
          <a class="phone-link-chip" href={safeExternalUrl(link.url)} target="_blank" rel="noopener noreferrer" style={`--link-color: ${link.color || defaultLinkColor(link.kind)}`}>
            <Icon name={LINK_ICONS[link.kind] || 'links'} size={15} />
            <span>{link.label}</span>
          </a>
        {/each}
      </nav>
    {/if}
  {:else}
    <NowCard onPlan={planFromNow} />

    <div class="columns">
      {#if !focusOnly}
        <section class="section" aria-labelledby="homework-title">
          <div class="section-head">
            <h2 id="homework-title">Hausaufgaben</h2>
            <a href="#/homework" class="aside link">{openHomework.length > 0 ? `Alle ${openHomework.length}` : 'Alle'}</a>
          </div>
          <TodayHomework onPlan={planFromAhead} excludeId={spotlightHomeworkId} />
          <div class="own-points">
            <h3 id="checklist-title">Checkliste</h3>
            <Checklist
              items={ownItems}
              on:toggle={(e) => toggleChecklistItem(e.detail)}
              on:add={(e) => addChecklistItem(e.detail)}
              on:remove={(e) => deleteChecklistItem(e.detail.id)}
            />
          </div>
        </section>
      {/if}

      <div class="column">
        <section class="section" aria-labelledby="day-title">
          <div class="section-head">
            <h2 id="day-title">Tagesablauf</h2>
            <a href="#/calendar" class="aside link">Woche</a>
          </div>
          <DayTimeline onPlan={planFromTimeline} />
        </section>

        {#if !focusOnly}
          <section class="section" aria-labelledby="ahead-title">
            <div class="section-head">
              <h2 id="ahead-title">Demnächst</h2>
              <a href="#/calendar?view=agenda" class="aside link">Agenda</a>
            </div>
            <LookAhead onPlan={planFromAhead} homework={false} />
          </section>
        {/if}
      </div>
    </div>

    {#if !focusOnly}
      {#if shortcuts.length}
        <nav class="links" aria-label="Links">
          {#each shortcuts as link (link.id)}
            <a class="link-item" href={safeExternalUrl(link.url)} target="_blank" rel="noopener noreferrer" style={`--link-color: ${link.color || defaultLinkColor(link.kind)}`}>
              <Icon name={LINK_ICONS[link.kind] || 'links'} size={15} />
              <span>{link.label}</span>
            </a>
          {/each}
        </nav>
      {/if}
    {/if}
  {/if}
</div>

{#if plan}
  <PlanSessionDialog
    open
    session={plan.session || null}
    homeworkId={plan.homeworkId || null}
    examId={plan.examId || null}
    date={plan.date || ''}
    start={plan.start || ''}
    on:close={() => (plan = null)}
    on:saved={(e) => { if (!e.detail?.keepOpen) plan = null; }}
  />
{/if}

<style>
  /* One calm column; on wide frames the day and the days ahead sit side by side. */
  .today {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 32px;
    max-width: var(--page-width);
    margin: 0 auto;
  }
  .today.phone {
    gap: 16px;
    margin-top: 0;
  }

  /* ---------- phone mode: calm editorial hierarchy ---------- */
  .phone-head {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: 2px;
  }
  .phone-head h1 {
    font-family: var(--font-display);
    font-size: 1.625rem;
    font-weight: 650;
    line-height: 1.15;
    letter-spacing: -0.025em;
  }
  .phone-date {
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 450;
    font-variant-numeric: tabular-nums;
  }
  .phone-warn {
    color: var(--warn);
    font-weight: 600;
  }
  .momentum-line {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 6px;
    margin-top: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--surface-sunken);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .momentum-line.cleared {
    background: var(--ok-soft);
    color: var(--ok);
  }
  /* H1: Editorial Daily Brief — single-stream calm vertical sections */
  .brief-alert {
    padding: 2px 12px;
    border-radius: var(--radius-card);
    background: var(--warn-soft);
    box-shadow: var(--glass-highlight);
  }
  .brief-alert-toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 46px;
    padding: 6px 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .brief-alert-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--warn);
    flex: none;
  }
  .brief-alert-text {
    display: flex;
    flex: 1;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
    font-size: var(--text-sm);
  }
  .brief-alert-text strong {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .brief-alert-text span {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .brief-alert-chev {
    display: grid;
    place-items: center;
    color: var(--ink-3);
    flex: none;
    transition: transform 180ms var(--ease-out);
  }
  .brief-alert-chev.open {
    transform: rotate(180deg);
  }
  .brief-alert-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 0 12px;
  }
  .brief-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 14px;
    border-top: 1px solid var(--rule);
  }
  .brief-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .brief-head h2 {
    font-size: 1rem;
    font-weight: 650;
    letter-spacing: -0.015em;
    color: var(--ink);
  }
  .brief-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -10px -6px -10px 0;
    padding: 0 6px;
    border-radius: var(--radius-chip);
    color: var(--accent-strong);
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out), opacity 140ms var(--ease-out);
  }
  .brief-link:active {
    transform: scale(0.97);
    opacity: 0.75;
  }
  .phone-more-link {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 4px;
    margin-left: -4px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 550;
    text-decoration: none;
    transition: color 140ms var(--ease-out), transform 140ms var(--ease-out);
  }
  .phone-more-link:active {
    transform: scale(0.97);
    color: var(--ink);
  }

  /* Quiet compact quick links row */
  .phone-links {
    display: flex;
    align-items: center;
    gap: 4px;
    overflow-x: auto;
    padding: 2px 0;
    border-top: 1px solid var(--rule-soft);
    scrollbar-width: none;
  }
  .phone-links::-webkit-scrollbar {
    display: none;
  }
  .phone-link-chip {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-chip);
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
    text-decoration: none;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out), color 140ms var(--ease-out);
  }
  .phone-link-chip:active {
    transform: scale(0.97);
    background: var(--surface-sunken);
    color: var(--ink);
  }
  .phone-link-chip :global(svg) {
    color: var(--link-color, var(--ink-3));
  }

  /* ---------- desktop header ---------- */
  .page-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
  }
  .head-copy {
    min-width: 0;
    max-width: 640px;
  }
  h1 {
    font-family: var(--font-display);
  }
  .date {
    margin-top: 8px;
    color: var(--ink);
    font-size: var(--text-base);
    font-weight: 500;
  }
  .nowrap {
    white-space: nowrap;
  }
  .sep {
    margin: 0 6px;
    color: var(--ink-3);
  }
  .kind {
    color: var(--ink-2);
    font-weight: 500;
  }
  .kind.warn {
    color: var(--warn);
    font-weight: 600;
  }
  .context {
    margin-top: 2px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  .head-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: none;
    padding-top: 6px;
  }
  .quick-add,
  .focus-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-chip);
    background: var(--surface);
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 550;
    box-shadow: var(--glass-highlight), var(--card-shadow);
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .quick-add:active,
  .focus-pill:active {
    transform: scale(0.97);
  }
  .focus-pill {
    width: 34px;
    padding: 0;
    color: var(--ink-2);
  }
  .focus-pill.active {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }

  /* ---------- cloud reminder ---------- */
  .backup-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    margin-top: -16px;
    padding: 12px 16px;
    border-radius: var(--radius-control);
    background: var(--warn-soft);
    box-shadow: var(--glass-highlight);
    color: var(--ink);
    font-size: var(--text-sm);
    text-decoration: none;
  }
  .today.phone .backup-note {
    margin-top: 0;
    border-radius: var(--radius-card);
  }
  .backup-note .dot {
    flex: none;
    background: var(--warn);
  }
  .backup-text {
    flex: 1 1 240px;
    min-width: 0;
  }
  .backup-action {
    margin-left: auto;
    color: var(--warn);
    font-weight: 600;
  }

  /* ---------- sections ---------- */
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 36px;
  }
  @container (min-width: 820px) {
    .columns {
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      gap: 48px;
    }
    .focus-only .columns {
      grid-template-columns: minmax(0, 1fr);
      max-width: 640px;
    }
  }
  .column {
    display: flex;
    flex-direction: column;
    gap: 36px;
    min-width: 0;
  }
  .own-points {
    margin-top: 4px;
    padding-top: 12px;
    border-top: 1px solid var(--rule-soft);
  }
  .own-points h3 {
    margin: 0 0 2px;
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--ink-2);
  }
  .section {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }
  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .section-head h2 {
    font-size: 1.0625rem;
    font-weight: 650;
    letter-spacing: -0.005em;
  }
  .aside {
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .link {
    color: var(--accent-strong);
    font-weight: 550;
    text-decoration: none;
  }

  /* ---------- first start ---------- */
  .start {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(260px, 0.9fr);
    gap: var(--space-6);
    align-items: start;
    padding: var(--space-5);
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
  }
  .start.phone-card {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }
  .start-lead {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .start-lead h2 {
    font-size: 1.25rem;
    letter-spacing: -0.02em;
  }
  .start-lead > p {
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
    max-width: 44ch;
  }
  .start-cta {
    margin-top: 4px;
  }
  .start-optional {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    margin-top: 4px;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .start-opt-label {
    color: var(--ink-3);
  }
  .start-sep {
    color: var(--rule-strong);
  }
  .text-btn {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
  }
  @media (hover: hover) and (pointer: fine) {
    .text-btn:hover {
      text-decoration: underline;
    }
  }
  .start-preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px 18px;
    border: 1px dashed var(--rule-strong);
    border-radius: var(--radius-medium);
    background: var(--surface-2);
    opacity: 0.86;
  }
  .preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .preview-tag {
    font-size: 0.6875rem;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--ink-3);
    border: 1px solid var(--rule);
  }
  .preview-eyebrow {
    font-size: var(--text-xs);
    font-weight: 500;
    color: var(--accent-strong);
  }
  .preview-title {
    margin: 2px 0 0;
    font-size: var(--text-base);
    font-weight: 600;
    color: var(--ink);
  }
  .preview-meta {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--ink-2);
  }
  .preview-actions {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }
  .preview-btn {
    font-size: var(--text-xs);
    font-weight: 500;
    padding: 5px 10px;
    border-radius: 8px;
    border: 1px solid var(--rule-strong);
    background: var(--surface);
    color: var(--ink-2);
  }
  .preview-btn.primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-ink);
  }
  @media (max-width: 780px) {
    .start {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* ---------- links ---------- */
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    padding-top: 4px;
  }
  .link-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 0;
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 550;
    text-decoration: none;
  }
  .link-item :global(svg) {
    color: var(--link-color, var(--ink-2));
  }

  @media (hover: hover) and (pointer: fine) {
    .quick-add:hover,
    .focus-pill:hover {
      background: var(--surface-2);
    }
    .link:hover,
    .brief-link:hover,
    .text-btn:hover {
      color: var(--accent-strong);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .link-item:hover {
      color: var(--accent-strong);
    }
  }

  /* ---------- small screens ---------- */
  @media (max-width: 600px) {
    .today {
      gap: 28px;
      margin-top: 0;
    }
    .today.phone {
      gap: 16px;
    }
    .quick-add {
      display: none;
    }
    .focus-pill {
      width: 40px;
      min-height: 40px;
    }
    .head-actions {
      padding-top: 2px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .brief-alert-chev,
    .brief-link,
    .phone-more-link,
    .phone-link-chip,
    .quick-add,
    .focus-pill {
      transition: none;
    }
    .brief-link:active,
    .phone-more-link:active,
    .phone-link-chip:active,
    .quick-add:active,
    .focus-pill:active {
      transform: none;
    }
  }
</style>
