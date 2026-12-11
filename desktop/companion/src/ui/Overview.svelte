<script>
  /**
   * The expanded view: today at a glance — the next action, the day line,
   * what is due, capture. Fills the shape it is drawn in (Companion.svelte).
   */
  import { planningState } from '../../../../src/lib/stores/planning.js';
  import { now as clockNow } from '../../../../src/lib/stores/clock.js';
  import { dayContext } from '../../../../src/lib/data/today.js';
  import NowCard from '../../../../src/lib/components/NowCard.svelte';
  import DayTimeline from '../../../../src/lib/components/DayTimeline.svelte';
  import PlanSessionDialog from '../../../../src/lib/components/PlanSessionDialog.svelte';
  import Icon from '../../../../src/lib/components/Icon.svelte';
  import { openWeb } from '../native.js';
  import TaskList from './TaskList.svelte';
  import QuickAdd from './QuickAdd.svelte';
  import SignIn from './SignIn.svelte';

  export let linked = false;
  export let cloud = null;
  export let cloudState = {};
  export let onCollapse = () => {};
  export let onPanel = () => {};
  export let onSignedIn = () => {};
  /** Which sections show (prefs.content). */
  export let show = {};

  /**
   * The header is the designated collapse area: a click on it (not on its
   * buttons) folds the view back into the pill. The small bar at the top
   * marks it.
   */
  function headClick(event) {
    if (event.target.closest('button, a, input, select, textarea')) return;
    onCollapse();
  }

  let plan = null;
  const dayFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  $: nowDate = new Date($clockNow);
  $: context = dayContext($planningState, nowDate);
</script>

<div class="surface">
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (Esc and the Verkleinern button do the same by keyboard) -->
  <header class="head" on:click={headClick}>
    <span class="grip" aria-hidden="true" title="Klicken zum Verkleinern"></span>
    <div class="titles">
      <h1 class="date">{dayFmt.format(nowDate)}</h1>
      <p class="kind" class:warn={context.overloaded}>{context.overloaded ? 'Voller Tag' : context.title}</p>
    </div>
    <button class="icon" type="button" on:click={onPanel} aria-label="Panel öffnen" title="Grosse Ansicht"><Icon name="expand" size={16} /></button>
    <button class="icon" type="button" on:click={onCollapse} aria-label="Verkleinern" title="Verkleinern (Esc)"><Icon name="minus" size={16} /></button>
  </header>

  <div class="body">
    {#if !linked}
      <SignIn {cloud} {cloudState} {onSignedIn} />
    {:else}
      <p class="context">{context.line}</p>
      {#if show.expandedNext !== false}<NowCard onOpenFocus={onPanel} openFocusLabel="Panel" onPlan={(c) => (plan = c?.kind === 'exam' ? { examId: c.id } : c?.kind === 'homework' ? { homeworkId: c.id } : {})} />{/if}
      {#if show.expandedDay !== false}<section>
        <h2>Tagesablauf</h2>
        <DayTimeline compact onStarted={() => {}} onOpenItem={(item) => openWeb(item?.kind === 'exam' ? '#/exams' : item?.kind === 'homework' ? '#/homework' : '#/calendar')} onPlan={(session, start) => (plan = session ? { session } : { start })} />
      </section>{/if}
      {#if show.expandedDue !== false}<section>
        <h2>Fällig in drei Tagen</h2>
        <TaskList days={3} limit={6} onPlan={(p) => (plan = p)} />
      </section>{/if}
    {/if}
  </div>

  {#if linked && show.expandedCapture !== false}
    <footer class="foot">
      <QuickAdd />
    </footer>
  {/if}
</div>

{#if plan}
  <PlanSessionDialog open session={plan.session || null} homeworkId={plan.homeworkId || null} examId={plan.examId || null} start={plan.start || ''} on:close={() => (plan = null)} on:saved={() => (plan = null)} />
{/if}

<style>
  .surface {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .head {
    display: flex;
    align-items: center;
    position: relative;
    gap: 2px;
    padding: 16px 8px 8px 16px;
    cursor: default;
  }
  /* Marks the header as the place to click to fold the view. */
  .grip {
    position: absolute;
    top: 6px;
    left: 50%;
    width: 32px;
    height: 4px;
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
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 650;
    letter-spacing: -0.01em;
  }
  .kind {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  .kind.warn {
    color: var(--warn);
    font-weight: 600;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ink-2);
  }
  .icon:hover {
    background: var(--c-fill);
    color: var(--ink);
  }
  .icon:active {
    background: var(--c-fill-hover);
  }
  .icon:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 18px;
    min-height: 0;
    padding: 0 16px 16px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .context {
    margin-top: -4px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    line-height: 1.5;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  h2 {
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .foot {
    padding: 10px 12px 12px;
    border-top: 1px solid var(--rule);
  }
  /* The shared "Jetzt" card, a little tighter in a narrow window. */
  .body :global(.now) {
    padding: 16px 16px 14px;
  }
  .body :global(.now .title) {
    font-size: 1.125rem;
  }
</style>
