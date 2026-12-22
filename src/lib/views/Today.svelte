<script>
  /**
   * Heute answers three questions, in this order:
   *   Jetzt      — what should I do next, and why?
   *   Heute      — how does my day look (lessons, sessions, free time)?
   *   Demnächst  — what needs a decision in the next days?
   * Next to it stands the homework of the next week (TodayHomework). Own
   * points of the old checklist stay reachable as long as someone uses them.
   *
   * In phone mode ($mobileMode), Heute adapts into a compact touch-first
   * layout: greeting header, 3-tile glance strip, NowCard, and a thumb-reach
   * segmented switcher for Aufgaben / Tagesablauf / Demnächst.
   */
  import {
    appState,
    updateSettings,
    toggleChecklistItem,
    addChecklistItem,
    deleteChecklistItem,
    cloudUpdateReminder,
  } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { checklistForDay } from '../data/checklist.js';
  import { dayContext, lookAhead } from '../data/today.js';
  import { formatMinutes } from '../data/planning.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, daysBetween } from '../data/dates.js';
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
  let phoneTab = 'homework'; // 'homework' | 'day' | 'ahead'

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
  const focusShortcutLabel = isMac ? '⌘⇧H' : 'Ctrl Shift H';
  const LINK_ICONS = { teams: 'teams', onenote: 'onenote', website: 'website', youtube: 'youtube', custom: 'links' };
  const dayMonth = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: focusOnly = !!$appState.settings.focusOnly;
  $: context = dayContext($planningState, dayNow);
  $: ownItems = checklistForDay($appState, dayNow).items.filter((item) => item.kind === 'custom');
  $: pendingChanges = Number($appState.settings.changeCount) || 0;
  $: isFresh = !($appState.modules || []).length && !($appState.homework || []).length && !($appState.exams || []).length && !($appState.lessons || []).length;
  $: programModules = ($appState.modules || []).filter((m) => m.programId === $appState.settings.currentProgramId);
  $: shortcuts = ($appState.links || [])
    .filter((link) => safeExternalUrl(link.url) && (!link.moduleId || programModules.some((m) => m.id === link.moduleId)))
    .slice(0, 5);

  // Phone glance strip metrics & segmented badges (only computed cleanly from live state)
  $: openHomework = ($appState.homework || []).filter((h) => !h.done);
  $: overdueCount = openHomework.filter((h) => h.dueDate && h.dueDate < today).length;
  $: dueTodayCount = openHomework.filter((h) => h.dueDate === today).length;
  $: nextExam = ($appState.exams || [])
    .filter((e) => e.date && e.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0] || null;
  $: nextExamDays = nextExam ? daysBetween(today, nextExam.date) : null;
  $: nextExamModule = nextExam?.moduleId ? ($appState.modules || []).find((m) => m.id === nextExam.moduleId) : null;
  $: aheadSummary = $mobileMode ? lookAhead($planningState, dayNow) : null;
  $: aheadAlertCount = aheadSummary ? aheadSummary.attention.filter((r) => r.needsAction).length : 0;

  function formatExamCountdown(days) {
    if (days === null) return 'Keine';
    if (days === 0) return 'Heute';
    if (days === 1) return 'Morgen';
    return `in ${days} T.`;
  }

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

<div class="today" class:focus-only={focusOnly} class:phone={$mobileMode}>
  {#if $mobileMode}
    <header class="phone-head">
      <div class="phone-head-top">
        <div class="phone-head-copy">
          <p class="phone-date">{dayMonth.format(dayNow)}</p>
          <div class="phone-title-row">
            <h1>Heute</h1>
            <span class="phone-status" class:warn={context.overloaded}>
              {context.overloaded ? 'Voller Tag' : context.title}
            </span>
          </div>
        </div>
        <button
          class="focus-pill phone-focus-btn"
          class:active={focusOnly}
          type="button"
          aria-pressed={focusOnly}
          aria-label={focusOnly ? 'Alle Bereiche zeigen' : 'Nur das Wichtigste zeigen'}
          use:hint={{ text: focusOnly ? 'Alle Bereiche zeigen' : 'Nur das Wichtigste' }}
          on:click={() => updateSettings({ focusOnly: !focusOnly })}
        >
          <Icon name="essentials" size={17} />
        </button>
      </div>
      <p class="phone-context">{context.line}</p>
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
      <h2 id="start-title">Los geht’s</h2>
      <p>Drei Schritte, dann sagt dir Heute jeden Tag, was als Nächstes dran ist.</p>
      <ol>
        <li><button class="text-btn" type="button" on:click={() => openCapture('module')}>Modul anlegen</button><span>Fächer oder Module, denen du alles zuordnest.</span></li>
        <li><a class="text-btn" href="#/settings/schedule">Stundenplan eintragen</a><span>Dann kennt Heute deine Lektionen und deine freie Zeit.</span></li>
        <li><button class="text-btn" type="button" on:click={() => openCapture('homework')}>Erste Hausaufgabe erfassen</button><span>Mit Datum und geschätzter Zeit, damit sie rechtzeitig vorgeschlagen wird.</span></li>
      </ol>
    </section>
  {:else if $mobileMode}
    {#if !focusOnly}
      <div class="glance-grid" aria-label="Überblick heute">
        <a class="glance-tile" href="#/calendar?view=day">
          <span class="glance-k">Frei heute</span>
          <strong class="glance-v">{context.freeMinutes ? formatMinutes(context.freeMinutes) : '0 Min'}</strong>
          <span class="glance-s">
            {#if context.plannedMinutes}
              {formatMinutes(context.plannedMinutes)} geplant
            {:else if context.lessonsLeft}
              noch {context.lessonsLeft} {context.lessonsLeft === 1 ? 'Lekt.' : 'Lekt.'}
            {:else}
              Tagesplan
            {/if}
          </span>
        </a>
        <a class="glance-tile" class:warn={overdueCount > 0} href="#/homework">
          <span class="glance-k">Aufgaben</span>
          <strong class="glance-v">{openHomework.length}</strong>
          <span class="glance-s">
            {#if overdueCount}
              {overdueCount} überfällig
            {:else if dueTodayCount}
              {dueTodayCount} heute fällig
            {:else}
              offen
            {/if}
          </span>
        </a>
        <a class="glance-tile" class:exam-soon={nextExamDays !== null && nextExamDays <= 2} href="#/exams">
          <span class="glance-k">Prüfung</span>
          <strong class="glance-v">{formatExamCountdown(nextExamDays)}</strong>
          <span class="glance-s">
            {#if nextExam}
              {nextExamModule?.code || nextExam.title}
            {:else}
              alles ruhig
            {/if}
          </span>
        </a>
      </div>
    {/if}

    <NowCard onPlan={planFromNow} />

    {#if focusOnly}
      <section class="phone-card" aria-labelledby="day-title">
        <div class="phone-card-head">
          <h2 id="day-title">Tagesablauf</h2>
          <a href="#/calendar?view=day" class="aside link">Tag öffnen</a>
        </div>
        <DayTimeline onPlan={planFromTimeline} />
      </section>
    {:else}
      <div class="phone-switcher" role="tablist" aria-label="Bereiche für heute">
        <button
          class="phone-tab"
          class:active={phoneTab === 'homework'}
          type="button"
          role="tab"
          aria-selected={phoneTab === 'homework'}
          on:click={() => (phoneTab = 'homework')}
        >
          <span>Aufgaben</span>
          {#if overdueCount + dueTodayCount > 0}
            <span class="tab-count" class:warn={overdueCount > 0}>{overdueCount + dueTodayCount}</span>
          {/if}
        </button>
        <button
          class="phone-tab"
          class:active={phoneTab === 'day'}
          type="button"
          role="tab"
          aria-selected={phoneTab === 'day'}
          on:click={() => (phoneTab = 'day')}
        >
          <span>Ablauf</span>
        </button>
        <button
          class="phone-tab"
          class:active={phoneTab === 'ahead'}
          type="button"
          role="tab"
          aria-selected={phoneTab === 'ahead'}
          on:click={() => (phoneTab = 'ahead')}
        >
          <span>Demnächst</span>
          {#if aheadAlertCount > 0}
            <span class="tab-count warn">{aheadAlertCount}</span>
          {/if}
        </button>
      </div>

      {#if phoneTab === 'homework'}
        <section class="phone-card" role="tabpanel" aria-labelledby="homework-title">
          <div class="phone-card-head">
            <h2 id="homework-title">Hausaufgaben</h2>
            <a href="#/homework" class="aside link">Alle</a>
          </div>
          <TodayHomework onPlan={planFromAhead} />
          <div class="own-points">
            {#if ownItems.length}<h3>Eigene Punkte</h3>{/if}
            <Checklist
              items={ownItems}
              on:toggle={(e) => toggleChecklistItem(e.detail)}
              on:add={(e) => addChecklistItem(e.detail)}
              on:remove={(e) => deleteChecklistItem(e.detail.id)}
            />
          </div>
        </section>
      {:else if phoneTab === 'day'}
        <section class="phone-card" role="tabpanel" aria-labelledby="day-title">
          <div class="phone-card-head">
            <h2 id="day-title">Tagesablauf</h2>
            <a href="#/calendar?view=day" class="aside link">Kalender</a>
          </div>
          <DayTimeline onPlan={planFromTimeline} />
        </section>
      {:else}
        <section class="phone-card" role="tabpanel" aria-labelledby="ahead-title">
          <div class="phone-card-head">
            <h2 id="ahead-title">Demnächst</h2>
            <a href="#/calendar?view=agenda" class="aside link">Agenda</a>
          </div>
          <LookAhead onPlan={planFromAhead} />
        </section>
      {/if}

      {#if shortcuts.length}
        <nav class="phone-links" aria-label="Links">
          {#each shortcuts as link (link.id)}
            <a class="phone-link-chip" href={safeExternalUrl(link.url)} target="_blank" rel="noopener noreferrer" style={`--link-color: ${link.color || defaultLinkColor(link.kind)}`}>
              <Icon name={LINK_ICONS[link.kind] || 'links'} size={15} />
              <span>{link.label}</span>
            </a>
          {/each}
        </nav>
      {/if}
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
          <TodayHomework onPlan={planFromAhead} />
          <div class="own-points">
            {#if ownItems.length}<h3>Eigene Punkte</h3>{/if}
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
    on:saved={() => (plan = null)}
  />
{/if}

<style>
  /* One calm column; on wide frames the day and the days ahead sit side by side. */
  .today {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 32px;
    max-width: 1000px;
    margin: 8px auto 0;
  }
  .today.phone {
    gap: 16px;
    margin-top: 0;
  }
  /* Large monitors: a little more room, so the page does not sit as a narrow
     strip in the middle (lines stay short enough to read). */
  @media (min-width: 1800px) {
    .today {
      max-width: 1180px;
    }
  }

  /* ---------- phone mode redesign ---------- */
  .phone-head {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .phone-head-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .phone-head-copy {
    min-width: 0;
    flex: 1;
  }
  .phone-date {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 550;
  }
  .phone-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-top: 1px;
  }
  .phone-title-row h1 {
    font-family: var(--font-display);
    font-size: 1.75rem;
    line-height: 1.15;
    letter-spacing: -0.02em;
  }
  .phone-status {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 7px;
    background: var(--surface-2);
  }
  .phone-status.warn {
    color: var(--warn);
    background: var(--warn-soft);
  }
  .phone-focus-btn {
    width: 40px;
    min-height: 40px;
    border-radius: 12px;
    margin-top: 2px;
  }
  .phone-context {
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.4;
  }

  /* 3-tile glance strip */
  .glance-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .glance-tile {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 2px;
    min-height: 68px;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-shadow);
    color: var(--ink);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  .glance-tile:active {
    background: var(--surface-2);
    transform: scale(0.98);
  }
  .glance-k {
    color: var(--ink-2);
    font-size: 0.75rem;
    font-weight: 500;
  }
  .glance-v {
    font-family: var(--font-mono);
    font-size: 1rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    letter-spacing: -0.01em;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .glance-s {
    color: var(--ink-3);
    font-size: 0.6875rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .glance-tile.warn {
    border-color: color-mix(in srgb, var(--warn) 32%, var(--rule));
    background: color-mix(in srgb, var(--warn-soft) 55%, var(--surface));
  }
  .glance-tile.warn .glance-v,
  .glance-tile.warn .glance-s {
    color: var(--warn);
  }
  .glance-tile.exam-soon {
    border-color: color-mix(in srgb, var(--ev-exam) 30%, var(--rule));
    background: color-mix(in srgb, var(--ev-exam-bg) 75%, var(--surface));
  }
  .glance-tile.exam-soon .glance-v {
    color: var(--ev-exam);
  }

  /* Segmented tab switcher for Tagesablauf / Demnächst / Checkliste */
  .phone-switcher {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface-2);
  }
  .phone-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--radius-medium);
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .phone-tab.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--card-shadow);
  }
  .tab-count {
    display: inline-grid;
    place-items: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 5px;
    background: var(--surface-2);
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .phone-tab.active .tab-count {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .tab-count.warn {
    background: var(--warn-soft);
    color: var(--warn);
  }

  /* Cohesive mobile card surface */
  .phone-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-shadow);
  }
  .phone-card-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .phone-card-head h2 {
    font-size: 1rem;
    font-weight: 500;
    letter-spacing: -0.01em;
  }

  /* Horizontal quick links rail */
  .phone-links {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding: 2px 0 4px;
    scrollbar-width: none;
  }
  .phone-links::-webkit-scrollbar {
    display: none;
  }
  .phone-link-chip {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 7px;
    min-height: 40px;
    padding: 0 13px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--card-shadow);
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 550;
    text-decoration: none;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
  }
  .phone-link-chip:active {
    background: var(--surface-2);
  }
  .phone-link-chip :global(svg) {
    color: var(--link-color, var(--ink-2));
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
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 550;
    box-shadow: var(--card-shadow);
    transition: background var(--motion-quick), border-color var(--motion-quick);
  }
  .quick-add:hover,
  .focus-pill:hover {
    background: var(--surface-2);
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
    border-radius: 10px;
    background: var(--warn-soft);
    color: var(--ink);
    font-size: var(--text-sm);
    text-decoration: none;
  }
  .today.phone .backup-note {
    margin-top: 0;
    border-radius: 14px;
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
  .own-points h3 {
    margin: 10px 0 2px;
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
  .link:hover {
    color: var(--accent-strong);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* ---------- first start ---------- */
  .start {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .start h2 {
    font-size: 1.25rem;
  }
  .start > p {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .start ol {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin: 8px 0 0;
    padding-left: 1.4em;
  }
  .start li {
    padding-left: 4px;
  }
  .start li::marker {
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .start li span {
    display: block;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .text-btn {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    font: inherit;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }
  .text-btn:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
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
  .link-item:hover {
    color: var(--accent-strong);
  }

  /* ---------- small screens ---------- */
  @media (max-width: 600px) {
    .today {
      gap: 28px;
      margin-top: 0;
    }
    .today.phone {
      gap: 14px;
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
</style>
