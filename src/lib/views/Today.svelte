<script>
  /**
   * Heute answers three questions, in this order:
   *   Jetzt      — what should I do next, and why?
   *   Heute      — how does my day look (lessons, sessions, free time)?
   *   Demnächst  — what needs a decision in the next days?
   * Lists that live elsewhere (all homework, notes) are not repeated here.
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
  import { dayContext } from '../data/today.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey } from '../data/dates.js';
  import { defaultLinkColor } from '../data/entities.js';
  import { mobileMode } from '../stores/mobile.js';
  import Checklist from '../components/Checklist.svelte';
  import NowCard from '../components/NowCard.svelte';
  import DayTimeline from '../components/DayTimeline.svelte';
  import LookAhead from '../components/LookAhead.svelte';
  import PlanSessionDialog from '../components/PlanSessionDialog.svelte';
  import QuickCapture from '../components/QuickCapture.svelte';
  import Icon from '../components/Icon.svelte';

  let captureOpen = false;
  let captureMode = 'homework';
  let plan = null; // { session, homeworkId, examId, date, start }

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
  const focusShortcutLabel = isMac ? '⌘⇧H' : 'Ctrl Shift H';
  const LINK_ICONS = { teams: 'teams', onenote: 'onenote', website: 'website', youtube: 'youtube', custom: 'links' };
  const dayMonth = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: focusOnly = !!$appState.settings.focusOnly;
  $: context = dayContext($planningState, dayNow);
  $: ownItems = checklistForDay($appState, dayNow).items.filter((item) => item.kind !== 'homework');
  $: ownRemaining = ownItems.filter((item) => !item.checked).length;
  $: pendingChanges = Number($appState.settings.changeCount) || 0;
  $: isFresh = !($appState.modules || []).length && !($appState.homework || []).length && !($appState.exams || []).length && !($appState.lessons || []).length && !($appState.timetablePeriods || []).length;
  $: programModules = ($appState.modules || []).filter((m) => m.programId === $appState.settings.currentProgramId);
  $: shortcuts = ($appState.links || [])
    .filter((link) => !link.moduleId || programModules.some((m) => m.id === link.moduleId))
    .slice(0, 5);

  function openCapture(mode) {
    captureMode = mode;
    captureOpen = true;
  }

  function planFromNow(candidate) {
    plan = candidate?.kind === 'exam' ? { examId: candidate.id, date: today } : { date: today };
  }

  function planFromTimeline(session, start) {
    plan = session ? { session } : { date: today, start };
  }

  function planFromAhead({ homeworkId = null, examId = null, date = null }) {
    plan = { homeworkId, examId, date: date || '' };
  }
</script>

<div class="today" class:focus-only={focusOnly} class:phone={$mobileMode}>
  <header class="page-head">
    <div class="head-copy">
      <h1>Heute</h1>
      <p class="date"><span class="nowrap">{dayMonth.format(dayNow)}</span><span class="sep" aria-hidden="true">·</span><span class="kind nowrap" class:warn={context.overloaded}>{context.overloaded ? 'Voller Tag' : context.title}</span></p>
      <p class="context">{context.line}</p>
    </div>
    <div class="head-actions">
      {#if !$mobileMode}
        <button class="quick-add" type="button" on:click={() => openCapture('homework')}>
          <Icon name="plus" size={15} stroke={2} />
          <span>Hausaufgabe</span>
        </button>
      {/if}
      <button
        class="focus-pill"
        class:active={focusOnly}
        type="button"
        aria-pressed={focusOnly}
        aria-label={focusOnly ? 'Alle Bereiche zeigen' : 'Nur das Wichtigste zeigen'}
        title={`${focusOnly ? 'Alle Bereiche zeigen' : 'Nur das Wichtigste'} (${focusShortcutLabel})`}
        on:click={() => updateSettings({ focusOnly: !focusOnly })}
      >
        <Icon name="essentials" size={16} />
      </button>
    </div>
  </header>

  {#if $cloudUpdateReminder}
    <a class="backup-note" href="#/settings/data">
      <span class="dot" aria-hidden="true"></span>
      <span class="backup-text">{pendingChanges} {pendingChanges === 1 ? 'Änderung ist' : 'Änderungen sind'} noch nicht in der Cloud.</span>
      <span class="backup-action">Jetzt sichern</span>
    </a>
  {/if}

  {#if isFresh}
    <section class="start" aria-labelledby="start-title">
      <h2 id="start-title">Los geht’s</h2>
      <p>Drei Schritte, dann sagt dir Heute jeden Tag, was als Nächstes dran ist.</p>
      <ol>
        <li><button class="text-btn" type="button" on:click={() => openCapture('module')}>Modul anlegen</button><span>Fächer oder Module, denen du alles zuordnest.</span></li>
        <li><a class="text-btn" href="#/settings/schedule">Stundenplan eintragen</a><span>Dann kennt Heute deine Lektionen und deine freie Zeit.</span></li>
        <li><button class="text-btn" type="button" on:click={() => openCapture('homework')}>Erste Hausaufgabe erfassen</button><span>Mit Datum und geschätzter Zeit, damit sie rechtzeitig vorgeschlagen wird.</span></li>
      </ol>
    </section>
  {:else}
    <NowCard onPlan={planFromNow} />

    <div class="columns">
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
          <LookAhead onPlan={planFromAhead} />
        </section>
      {/if}
    </div>
  {/if}

  {#if !focusOnly}
    <section class="section" aria-labelledby="checklist-title">
      <div class="section-head">
        <h2 id="checklist-title">Checkliste</h2>
        <span class="aside" aria-live="polite">{ownRemaining === 0 ? 'alles abgehakt' : `${ownRemaining} offen`}</span>
      </div>
      <Checklist
        items={ownItems}
        on:toggle={(e) => toggleChecklistItem(e.detail)}
        on:add={(e) => addChecklistItem(e.detail)}
        on:remove={(e) => deleteChecklistItem(e.detail.id)}
      />
    </section>

    {#if shortcuts.length}
      <nav class="links" aria-label="Links">
        {#each shortcuts as link (link.id)}
          <a class="link-item" href={link.url} target="_blank" rel="noopener noreferrer" style={`--link-color: ${link.color || defaultLinkColor(link.kind)}`}>
            <Icon name={LINK_ICONS[link.kind] || 'links'} size={15} />
            <span>{link.label}</span>
          </a>
        {/each}
      </nav>
    {/if}
  {/if}
</div>

<QuickCapture open={captureOpen} initialMode={captureMode} on:close={() => (captureOpen = false)} />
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
    gap: 36px;
    max-width: 1000px;
    margin: 8px auto 0;
  }
  /* Large monitors: a little more room, so the page does not sit as a narrow
     strip in the middle (lines stay short enough to read). */
  @media (min-width: 1800px) {
    .today {
      max-width: 1180px;
    }
  }

  /* ---------- header ---------- */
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
    margin-top: 6px;
    color: var(--ink);
    font-size: var(--text-base);
    font-weight: 550;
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
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 550;
    transition: background var(--motion-quick);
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
