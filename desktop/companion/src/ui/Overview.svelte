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
    <button class="icon" type="button" on:click={onPanel} aria-label="Panel öffnen" title="Grosse Ansicht"><Icon name="expand" size={17} /></button>
    <button class="icon" type="button" on:click={onCollapse} aria-label="Verkleinern" title="Verkleinern (Esc)"><Icon name="minus" size={17} /></button>
  </header>

  <div class="body">
    {#if !linked}
      <SignIn {cloud} {cloudState} {onSignedIn} />
    {:else}
      <p class="context">{context.line}</p>
      {#if show.expandedNext !== false}<NowCard onOpenFocus={onPanel} openFocusLabel="Panel" onPlan={(c) => (plan = c?.kind === 'exam' ? { examId: c.id } : c?.kind === 'homework' ? { homeworkId: c.id } : {})} />{/if}
      {#if show.expandedDay !== false}<section>
        <h2>Tagesablauf</h2>
        <div class="group"><DayTimeline compact onStarted={() => {}} onOpenItem={(item) => openWeb(item?.kind === 'exam' ? '#/exams' : item?.kind === 'homework' ? '#/homework' : '#/calendar')} onPlan={(session, start) => (plan = session ? { session } : { start })} /></div>
      </section>{/if}
      {#if show.expandedDue !== false}<section>
        <h2>Fällig in drei Tagen</h2>
        <div class="group list"><TaskList days={3} limit={6} onPlan={(p) => (plan = p)} /></div>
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
    gap: 6px;
    padding: 22px 14px 4px 20px;
    cursor: default;
  }
  /* Marks the header as the place to click to fold the view. */
  .grip {
    position: absolute;
    top: 7px;
    left: 50%;
    width: 36px;
    height: 5px;
    border-radius: 3px;
    background: var(--ink-3);
    opacity: 0.45;
    transform: translateX(-50%);
    transition: opacity 120ms ease;
  }
  .head:hover .grip {
    opacity: 0.8;
  }
  .titles {
    flex: 1;
    min-width: 0;
  }
  .date {
    font-family: var(--font-display);
    font-size: 1.375rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .kind {
    margin-top: 2px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 500;
  }
  .kind.warn {
    color: var(--warn);
    font-weight: 600;
  }
  /* Round buttons, like Apple's controls. */
  .icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--c-fill);
    color: var(--ink);
    cursor: pointer;
    transition: background-color 120ms ease, transform 120ms ease;
  }
  .icon:hover {
    background: var(--c-fill-hover);
  }
  .icon:active {
    transform: scale(0.94);
  }
  .icon:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 22px;
    min-height: 0;
    padding: 0 18px 20px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .context {
    margin: -2px 2px 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  /* Section label above its group, as in Apple's grouped lists. */
  h2 {
    padding: 0 4px;
    color: var(--ink);
    font-size: var(--text-base);
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .group {
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--c-group);
    box-shadow: inset 0 0 0 1px var(--c-group-edge);
  }
  .group.list {
    padding: 4px 6px;
  }
  .foot {
    padding: 12px 16px 16px;
  }
  .foot > :global(.quick) {
    min-height: 46px;
    border-radius: 23px;
    padding: 0 8px 0 14px;
    background: var(--c-group);
    border-color: var(--c-group-edge);
  }
  /* The shared "Jetzt" card as one grouped block. */
  .body :global(.now) {
    padding: 18px 18px 16px;
    border-radius: 18px;
    border-color: var(--c-group-edge);
    background: var(--c-group);
    box-shadow: none;
  }
  .body :global(.now .title) {
    font-size: 1.25rem;
    letter-spacing: -0.015em;
  }
</style>
