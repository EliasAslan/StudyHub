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
    <button class="icon" type="button" on:click={onOverview} aria-label="Übersicht" title="Übersicht"><Icon name="compress" size={16} /></button>
    <button class="icon" type="button" on:click={onCollapse} aria-label="Verkleinern" title="Verkleinern (Esc)"><Icon name="minus" size={16} /></button>
  </header>

  {#if view === 'settings'}
    <div class="settings-wrap">
      <CompanionSettings bind:category={settingsCategory} {prefs} {updatePrefs} {info} {cloudState} {linked} {syncNow} {onSignOut} {onQuit} />
    </div>
  {:else if !linked}
    <div class="sign-in-wrap"><SignIn {cloud} {cloudState} {onSignedIn} /></div>
  {:else}
    <div class="grid">
      <section class="col">
        <TimerPanel />
        <div class="sub">
          <h2>Checkliste</h2>
          <Checklist
            items={ownItems}
            on:toggle={(e) => toggleChecklistItem(e.detail)}
            on:add={(e) => addChecklistItem(e.detail)}
            on:remove={(e) => deleteChecklistItem(e.detail.id)}
          />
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
          <DayTimeline compact onStarted={() => {}} onOpenItem={() => openWeb('#/calendar')} onPlan={(session, start) => (plan = session ? { session } : { start })} />
        </div>
        <div class="sub">
          <h2>Demnächst</h2>
          <LookAhead limit={4} onOpen={(path) => openWeb(`#${path}`)} onPlan={(p) => (plan = p)} />
        </div>
      </section>
      <section class="col tasks">
        <h2>Aufgaben</h2>
        <div class="task-scroll"><TaskList days={7} limit={14} onPlan={(p) => (plan = p)} /></div>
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
  .surface {
    position: absolute;
    inset: 8px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 8px;
    background: var(--c-surface);
    /* A hairline edge so it reads against any window, then the shadow. */
    box-shadow: 0 0 0 1px var(--rule), var(--c-shadow);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 0 10px 0 16px;
    border-bottom: 1px solid var(--rule);
    background: var(--chrome);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 11px;
    font-weight: 800;
  }
  .sync {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 6px;
    color: var(--ink-3);
    font-size: var(--text-xs);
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
    gap: 6px;
    min-height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .upd-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
  }
  .tool:hover,
  .tool.on {
    background: var(--chrome-hover);
    color: var(--ink);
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
  }
  .icon:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }
  .tool:focus-visible,
  .icon:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .grid {
    display: grid;
    flex: 1;
    grid-template-columns: 250px minmax(0, 1fr) 270px;
    min-height: 0;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    min-height: 0;
    padding: 18px;
    overflow-y: auto;
  }
  .col + .col {
    border-left: 1px solid var(--rule);
  }
  h2 {
    font-size: var(--text-sm);
    font-weight: 650;
  }
  .sub {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .day-head h1 {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 650;
  }
  .day-head p {
    margin-top: 2px;
    color: var(--ink-2);
    font-size: var(--text-xs);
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
  .settings-wrap,
  .sign-in-wrap {
    flex: 1;
    min-height: 0;
    padding: 20px 24px;
    overflow-y: auto;
  }
  .sign-in-wrap {
    max-width: 420px;
    margin: 0 auto;
  }
  .col :global(.now) {
    padding: 16px 18px 14px;
  }
  .col :global(.now .title) {
    font-size: 1.1875rem;
  }
</style>
