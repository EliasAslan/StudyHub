<script>
  /** The full panel: timer, today and tasks side by side; settings. */
  import { planningState } from '../../../../src/lib/stores/planning.js';
  import { now as clockNow } from '../../../../src/lib/stores/clock.js';
  import { dayContext } from '../../../../src/lib/data/today.js';
  import { openWeb } from '../native.js';
  import { update } from '../updates.js';
  import NowCard from '../../../../src/lib/components/NowCard.svelte';
  import DayTimeline from '../../../../src/lib/components/DayTimeline.svelte';
  import LookAhead from '../../../../src/lib/components/LookAhead.svelte';
  import PlanSessionDialog from '../../../../src/lib/components/PlanSessionDialog.svelte';
  import Icon from '../../../../src/lib/components/Icon.svelte';
  import TimerPanel from './TimerPanel.svelte';
  import TaskList from './TaskList.svelte';
  import QuickAdd from './QuickAdd.svelte';
  import SignIn from './SignIn.svelte';
  import CompanionSettings from './CompanionSettings.svelte';
  import Checklist from '../../../../src/lib/components/Checklist.svelte';
  import { appState, toggleChecklistItem, addChecklistItem, deleteChecklistItem } from '../../../../src/lib/stores/app.js';
  import { checklistForDay } from '../../../../src/lib/data/checklist.js';

  export let view = 'main';
  /** Which settings page opens (the tray's update entry asks for 'updates'). */
  export let settingsCategory = 'behaviour';
  export let linked = false;
  export let cloud = null;
  export let cloudState = {};
  export let prefs;
  export let info = {};
  export let updatePrefs;
  export let syncNow = () => {};
  export let onSignedIn = () => {};
  export let onSignOut = () => {};
  export let onOverview = () => {};
  export let onCollapse = () => {};
  export let onQuit = undefined;

  let plan = null;
  const dayFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' });

  $: nowDate = new Date($clockNow);
  $: context = dayContext($planningState, nowDate);
  $: ownItems = checklistForDay($appState, nowDate).items.filter((item) => item.kind !== 'homework');
  $: syncLabel = !linked
    ? 'Nicht verbunden'
    : cloudState.syncing
      ? 'Synchronisiert …'
      : cloudState.lastError
        ? 'Sync-Fehler'
        : cloudState.online === false || !cloudState.session
          ? 'Offline'
          : 'Synchronisiert';
  $: syncTone = !linked || cloudState.lastError ? 'warn' : cloudState.online === false || !cloudState.session ? 'quiet' : 'ok';
</script>

<div class="surface" data-menu-bounds>
  <header class="head" data-tauri-drag-region>
    <span class="brand" data-tauri-drag-region><span class="mark" aria-hidden="true">S</span>Study Hub</span>
    <span class="sync {syncTone}" title={cloudState.lastError?.title || ''}><i aria-hidden="true"></i>{syncLabel}</span>
    <span class="spacer" data-tauri-drag-region></span>
    <button class="tool" class:on={view === 'settings'} type="button" aria-pressed={view === 'settings'} on:click={() => (view = view === 'settings' ? 'main' : 'settings')}>
      <Icon name="settings" size={15} /> Einstellungen{#if $update.state === 'available' || $update.state === 'manual'}<i class="upd-dot" aria-label="Update verfügbar"></i>{/if}
    </button>
    <button class="tool" type="button" on:click={() => openWeb()}><Icon name="website" size={15} /> Im Browser</button>
    <button class="icon" type="button" on:click={onOverview} aria-label="Übersicht" title="Übersicht"><Icon name="compress" size={17} /></button>
    <button class="icon" type="button" on:click={onCollapse} aria-label="Verkleinern" title="Verkleinern (Esc)"><Icon name="minus" size={17} /></button>
  </header>

  {#if view === 'settings'}
    <div class="settings-wrap">
      <CompanionSettings bind:category={settingsCategory} {prefs} {updatePrefs} {info} {cloudState} {linked} {syncNow} {onSignOut} {onQuit} />
    </div>
  {:else if !linked}
    <div class="sign-in-wrap"><SignIn {cloud} {cloudState} {onSignedIn} /></div>
  {:else}
    <div class="grid">
      <section class="col side">
        <div class="group timer-group"><TimerPanel /></div>
        <div class="sub">
          <h2>Checkliste</h2>
          <div class="group"><Checklist
            items={ownItems}
            on:toggle={(e) => toggleChecklistItem(e.detail)}
            on:add={(e) => addChecklistItem(e.detail)}
            on:remove={(e) => deleteChecklistItem(e.detail.id)}
          /></div>
        </div>
      </section>
      <section class="col">
        <div class="day-head">
          <h1>{dayFmt.format(nowDate)}</h1>
          <p>{context.line}</p>
        </div>
        <NowCard showTimer={false} onOpenFocus={() => {}} onPlan={(c) => (plan = c?.kind === 'exam' ? { examId: c.id } : c?.kind === 'homework' ? { homeworkId: c.id } : {})} />
        <div class="sub">
          <h2>Tagesablauf</h2>
          <div class="group"><DayTimeline compact onStarted={() => {}} onOpenItem={() => openWeb('#/calendar')} onPlan={(session, start) => (plan = session ? { session } : { start })} /></div>
        </div>
        <div class="sub">
          <h2>Demnächst</h2>
          <div class="group"><LookAhead limit={4} onOpen={(path) => openWeb(`#${path}`)} onPlan={(p) => (plan = p)} /></div>
        </div>
      </section>
      <section class="col tasks">
        <h2>Aufgaben</h2>
        <div class="task-scroll group list"><TaskList days={7} limit={14} onPlan={(p) => (plan = p)} /></div>
        <QuickAdd />
      </section>
    </div>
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
  /* A macOS-like window: toolbar, a sidebar for the timer, grouped blocks. */
  .surface {
    position: absolute;
    inset: 8px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 14px;
    background: var(--c-surface);
    /* A hairline edge so it reads against any window, then the shadow. */
    box-shadow: 0 0 0 1px var(--rule), var(--c-shadow);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 56px;
    padding: 0 12px 0 20px;
    border-bottom: 1px solid var(--rule);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 8px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 13px;
    font-weight: 800;
  }
  .sync {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 4px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--c-fill);
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .sync i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .sync.ok i {
    background: var(--ok);
  }
  .sync.warn {
    background: color-mix(in srgb, var(--warn) 16%, transparent);
    color: var(--warn);
  }
  .sync.warn i {
    background: var(--warn);
  }
  .spacer {
    flex: 1;
    align-self: stretch;
  }
  .tool {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 34px;
    padding: 0 14px;
    border: 0;
    border-radius: 999px;
    background: var(--c-fill);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 550;
    cursor: pointer;
    transition: background-color 120ms ease;
  }
  .upd-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
  }
  .tool:hover {
    background: var(--c-fill-hover);
  }
  .tool.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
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
    transition: background-color 120ms ease;
  }
  .icon:hover {
    background: var(--c-fill-hover);
  }
  .tool:focus-visible,
  .icon:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .grid {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(250px, 290px) minmax(0, 1fr) minmax(270px, 330px);
    min-height: 0;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 22px;
    min-width: 0;
    min-height: 0;
    padding: 22px;
    overflow-y: auto;
  }
  .col + .col {
    border-left: 1px solid var(--rule);
  }
  /* The timer column reads as a sidebar. */
  .side {
    background: var(--c-fill);
  }
  h2 {
    padding: 0 4px;
    font-size: var(--text-base);
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .sub {
    display: flex;
    flex-direction: column;
    gap: 8px;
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
  .timer-group {
    padding: 18px;
  }
  .day-head h1 {
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .day-head p {
    margin-top: 4px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  .tasks {
    gap: 10px;
    overflow: hidden;
  }
  .task-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  .tasks > :global(.quick) {
    min-height: 44px;
    border-radius: 22px;
    background: var(--c-group);
    border-color: var(--c-group-edge);
  }
  .settings-wrap,
  .sign-in-wrap {
    flex: 1;
    min-height: 0;
    padding: 24px 28px;
    overflow-y: auto;
  }
  .sign-in-wrap {
    max-width: 440px;
    margin: 0 auto;
  }
  .col :global(.now) {
    padding: 20px 22px 18px;
    border-radius: 18px;
    border-color: var(--c-group-edge);
    background: var(--c-group);
    box-shadow: none;
  }
  .col :global(.now .title) {
    font-size: 1.375rem;
    letter-spacing: -0.015em;
  }
</style>
