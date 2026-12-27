<script>
  /**
   * "Jetzt": the one next action, with the plain reasons it was picked.
   * While a focus round runs it shows the round instead. Used on Heute and
   * in the phone's command centre (compact).
   */
  import { onMount } from 'svelte';
  import { appState, moduleColors, toggleHomework, updateSession } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayChoice, choiceFor } from '../stores/viewPrefs.js';
  import { recommendNext } from '../data/today.js';
  import { formatMinutes } from '../data/planning.js';
  import { formatDate } from '../data/dates.js';
  import { navigate } from '../router.js';
  import { toast } from '../stores/toast.js';
  import { startFocusOn } from '../services/focusStart.js';
  import {
    subscribePomodoro,
    pausePomodoro,
    resumePomodoro,
    startNextRound,
    chooseBreak,
    dismissPomodoro,
    recommendedBreakType,
    getPomodoroPrefs,
    STATUS,
    PHASE,
    remainingMs,
  } from '../services/pomodoroEngine.js';
  import { formatClock, focusedMinutes, normalizeCycle } from '../services/pomodoro.js';
  import Icon from './Icon.svelte';

  /** Compact: smaller type, no alternatives panel (command centre). */
  export let compact = false;
  /** Called after an action that should close a surrounding sheet. */
  export let onDone = () => {};
  export let onPlan = () => {};
  /** False where the timer has its own place (the companion's panel): hide while a round runs. */
  export let showTimer = true;
  /** Where "start" leads: the Focus page in the app; the companion stays put. */
  export let onOpenFocus = () => navigate('/focus');
  /** Text of the button that leads there. */
  export let openFocusLabel = 'Fokus öffnen';

  let timer = null;
  let tick = Date.now();
  let choosing = false;

  onMount(() =>
    subscribePomodoro(({ state }) => {
      timer = state;
      tick = Date.now();
    }),
  );

  $: nowDate = new Date($clockNow);
  $: today = formatKey(nowDate);
  $: choice = choiceFor($todayChoice, today);
  $: rec = recommendNext($planningState, nowDate, choice);
  $: primary = rec.primary;
  $: module = primary?.moduleId ? ($appState.modules || []).find((m) => m.id === primary.moduleId) : null;
  $: timerActive = !!timer;
  $: timerTitle = timer ? linkTitle(timer.link, $appState) : '';
  $: clock = timer ? formatClock(remainingMs(timer, tick)) : '';

  function formatKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function linkTitle(link, s) {
    if (!link) return '';
    const list = link.kind === 'homework' ? s.homework : link.kind === 'exam' ? s.exams : s.sessions;
    const item = (list || []).find((x) => x.id === link.id);
    return item ? item.title || (link.kind === 'session' ? 'Lernzeit' : '') : '';
  }

  function setChoice(patch) {
    todayChoice.set({ ...choice, ...patch, date: today });
  }

  function openPrimary() {
    if (!primary) return;
    if (primary.kind === 'homework') navigate(`/homework?id=${primary.id}`);
    else if (primary.kind === 'exam') navigate(`/exams?id=${primary.id}`);
    else if (primary.kind === 'session') navigate(`/calendar?session=${primary.id}`);
  }

  function altModule(alt) {
    return alt?.moduleId ? ($appState.modules || []).find((m) => m.id === alt.moduleId) : null;
  }

  function start() {
    if (!primary) return;
    const result = startFocusOn(primary, { minutes: primary.kind === 'session' ? Math.min(primary.minutes || 25, 90) : undefined });
    if (result === 'busy') toast('Es läuft schon eine Runde.');
    onDone();
    onOpenFocus();
  }

  function complete() {
    if (!primary) return;
    if (primary.kind === 'homework') {
      const id = primary.id;
      toggleHomework(id);
      toast('Erledigt', { action: { label: 'Rückgängig', fn: () => toggleHomework(id) } });
    } else if (primary.kind === 'session') {
      const id = primary.id;
      updateSession(id, { status: 'done' });
      toast('Lernzeit erledigt', { action: { label: 'Rückgängig', fn: () => updateSession(id, { status: 'planned' }) } });
    }
  }

  function dismiss() {
    if (!primary) return;
    const key = primary.key;
    setChoice({ dismissed: [...choice.dismissed, key], pinned: choice.pinned === key ? null : choice.pinned });
    choosing = false;
    toast('Für heute ausgeblendet', {
      action: { label: 'Rückgängig', fn: () => setChoice({ dismissed: choice.dismissed.filter((k) => k !== key) }) },
    });
  }

  function pick(candidate) {
    setChoice({ pinned: candidate.key, dismissed: choice.dismissed.filter((k) => k !== candidate.key) });
    choosing = false;
  }

  function restoreHidden() {
    setChoice({ dismissed: [], pinned: null });
  }

  function timerMain() {
    if (!timer) return;
    if (timer.status === STATUS.running) pausePomodoro();
    else if (timer.status === STATUS.paused) resumePomodoro();
    else if (timer.status === STATUS.workDone) chooseBreak(recommendedBreakType(timer, normalizeCycle(getPomodoroPrefs())));
    else if (timer.status === STATUS.breakDone) startNextRound();
  }

  /** End the round or break; focus minutes so far still count. */
  function stopTimer() {
    if (!timer) return;
    const minutes = timer.phase === PHASE.work && (timer.status === STATUS.running || timer.status === STATUS.paused)
      ? focusedMinutes(timer, Date.now())
      : 0;
    dismissPomodoro();
    toast(minutes ? `Fokus beendet · ${minutes} Min gezählt` : 'Timer beendet');
  }

  $: timerHeadline = !timer
    ? ''
    : timer.status === STATUS.paused
      ? 'Pausiert'
      : timer.status === STATUS.workDone
        ? 'Runde geschafft'
        : timer.status === STATUS.breakDone
          ? 'Pause vorbei'
          : timer.phase === PHASE.work
            ? 'Fokus läuft'
            : 'Pause';
  $: timerAction = !timer
    ? ''
    : timer.status === STATUS.running
      ? 'Pausieren'
      : timer.status === STATUS.paused
        ? 'Fortsetzen'
        : timer.status === STATUS.workDone
          ? 'Pause starten'
          : 'Nächste Runde';

  function metaParts(c) {
    const parts = [];
    if (c.kind === 'exam') parts.push(`Prüfung, ${formatDate(c.item.date, 'short')}`);
    else if (c.kind === 'homework' && c.item.dueDate) parts.push(`fällig ${formatDate(c.item.dueDate, 'short')}`);
    else if (c.kind === 'session') parts.push(c.item.start ? `Lernzeit um ${c.item.start}` : 'Lernzeit heute');
    if (c.minutes) parts.push(formatMinutes(c.minutes));
    return parts;
  }
</script>

{#if timerActive && !showTimer}
  <!-- The round is shown elsewhere on this screen. -->
{:else if compact}
  <!-- One row for the command centre: the play button does the main thing. -->
  <section class="row-now" aria-label={timerActive ? 'Laufende Runde' : 'Als Nächstes'}>
    {#if timerActive}
      <button class="play" type="button" on:click={timerMain} aria-label={timerAction}>
        <Icon name={timer.status === STATUS.running ? 'pause' : 'play'} size={18} />
      </button>
      <a class="row-copy" href="#/focus" on:click|preventDefault={() => { onDone(); onOpenFocus(); }}>
        <span class="row-title"><span class="row-clock">{clock}</span> {timerTitle || timerHeadline}</span>
        <span class="row-why">{timerHeadline} · {openFocusLabel}</span>
      </a>
      <button class="row-done" type="button" on:click={stopTimer} aria-label="Timer beenden" title="Timer beenden">
        <Icon name="stop" size={16} />
      </button>
    {:else if primary}
      <button class="play" type="button" on:click={start} aria-label={`${primary.title}: Fokus starten`}>
        <Icon name="play" size={18} />
      </button>
      <span class="row-copy">
        <span class="row-title">{primary.title}</span>
        <span class="row-why">{primary.reasons[0]}{module ? ` · ${module.code || module.title}` : ''}</span>
      </span>
      {#if primary.kind === 'homework' || primary.kind === 'session'}
        <button class="row-done" type="button" on:click={complete} aria-label={`${primary.title}: erledigt`}>
          <Icon name="check" size={18} stroke={2.2} />
        </button>
      {/if}
    {:else}
      <span class="row-copy">
        <span class="row-title quiet-title">Nichts drängt.</span>
        <span class="row-why">Keine Fälligkeit in den nächsten Tagen.</span>
      </span>
    {/if}
  </section>
{:else}
<section class="now" class:quiet={!timerActive && !primary} aria-labelledby="now-title">
  {#if timerActive}
    <div class="timer" class:running={timer.status === STATUS.running}>
      <p class="eyebrow" id="now-title">{timerHeadline}</p>
      <div class="timer-row">
        <span class="clock" aria-live="off">{clock}</span>
        <span class="timer-copy">
          <strong>{timerTitle || (timer.phase === PHASE.work ? 'Freie Fokusrunde' : 'Kurz durchatmen')}</strong>
          {#if primary && timer.phase !== PHASE.work}<span>Danach: {primary.title}</span>{/if}
        </span>
      </div>
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={timerMain}>
          <Icon name={timer.status === STATUS.running ? 'pause' : 'play'} size={15} /> {timerAction}
        </button>
        <button class="btn" type="button" on:click={stopTimer} title="Runde beenden; die Fokuszeit bis jetzt zählt">
          <Icon name="stop" size={15} /> Beenden
        </button>
        <a class="btn btn-ghost" href="#/focus" on:click|preventDefault={() => { onDone(); onOpenFocus(); }}>{openFocusLabel}</a>
      </div>
    </div>
  {:else if primary}
    <p class="eyebrow" id="now-title">{primary.pinned ? 'Deine Wahl' : 'Als Nächstes'}</p>
    <h2 class="title"><button class="title-link" type="button" on:click={openPrimary}>{primary.title}</button></h2>
    <p class="meta">
      {#if module}<span class="mod"><i style:background={$moduleColors.get(module.id)} aria-hidden="true"></i>{module.code || module.title}</span>{/if}
      {#each metaParts(primary) as part}<span>{part}</span>{/each}
    </p>
    <p class="why"><span class="why-label">Warum jetzt</span> {primary.reasons.join(' · ')}</p>
    <div class="actions">
      <button class="btn btn-primary" type="button" on:click={start}>
        <Icon name="play" size={15} /> {primary.kind === 'session' ? 'Lernzeit starten' : 'Fokus starten'}
      </button>
      {#if primary.kind === 'homework' || primary.kind === 'session'}
        <button class="btn" type="button" on:click={complete}><Icon name="check" size={15} stroke={2.2} /> Erledigt</button>
      {:else if primary.kind === 'exam'}
        <button class="btn" type="button" on:click={() => onPlan(primary)}><Icon name="plan" size={15} /> Lernzeit planen</button>
      {/if}
      <span class="spacer"></span>
      {#if !compact && rec.hiddenCount > 0}
        <button class="text-btn" type="button" on:click={restoreHidden}>{rec.hiddenCount} ausgeblendet</button>
      {/if}
      {#if !compact && rec.alternatives.length}
        <button class="text-btn" type="button" aria-expanded={choosing} on:click={() => (choosing = !choosing)}>Andere wählen</button>
      {/if}
      <button class="text-btn" type="button" on:click={dismiss}>Nicht jetzt</button>
    </div>
    {#if choosing && !compact}
      <ul class="alternatives" aria-label="Andere Aufgaben">
        {#each rec.alternatives as alt (alt.key)}
          {@const am = altModule(alt)}
          <li>
            <button type="button" class="alt" on:click={() => pick(alt)}>
              <span class="alt-title">
                <Icon name={alt.kind === 'exam' ? 'exams' : alt.kind === 'session' ? 'plan' : 'homework'} size={13} />
                {#if am}<i class="alt-dot" style:background={$moduleColors.get(am.id)} aria-hidden="true"></i>{/if}
                <span>{alt.title}</span>
              </span>
              <span class="alt-why">{alt.reasons[0] || ''}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <p class="eyebrow" id="now-title">Als Nächstes</p>
    <h2 class="title quiet-title">Nichts drängt.</h2>
    <p class="why">
      {#if rec.hiddenCount}
        {rec.hiddenCount === 1 ? 'Eine Aufgabe ist' : `${rec.hiddenCount} Aufgaben sind`} für heute ausgeblendet.
        <button class="text-btn" type="button" on:click={restoreHidden}>Wieder zeigen</button>
      {:else}
        Keine Fälligkeit in den nächsten Tagen und keine geplante Lernzeit.
      {/if}
    </p>
    {#if !compact}
      <div class="actions">
        <button class="btn" type="button" on:click={() => onPlan(null)}><Icon name="plan" size={15} /> Lernzeit planen</button>
      </div>
    {/if}
  {/if}
</section>
{/if}

<style>
  .row-now {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    padding: 12px;
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: 0 0 0 1px var(--rule);
  }
  .play,
  .row-done {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-medium);
    -webkit-tap-highlight-color: transparent;
  }
  .play {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .row-done {
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .play:active,
  .row-done:active {
    transform: scale(0.94);
  }
  .row-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    color: var(--ink);
    text-decoration: none;
  }
  .row-title {
    overflow: hidden;
    font-size: var(--text-base);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-clock {
    color: var(--accent-strong);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .row-why {
    overflow: hidden;
    color: var(--ink-2);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .title-link {
    border: 0;
    background: none;
    padding: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .title-link:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }
  .alt-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .alt-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
  }
  .now {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 24px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-elevated);
  }
  .now.quiet {
    background: var(--surface-soft);
    box-shadow: var(--card-shadow);
  }
  .eyebrow {
    color: var(--accent-strong);
    font-size: var(--text-xs);
    font-weight: 500;
    letter-spacing: 0.01em;
  }
  .now.quiet .eyebrow {
    color: var(--ink-3);
  }
  .title {
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 500;
    line-height: 1.2;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }
  .quiet-title {
    color: var(--ink-2);
    font-weight: 500;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 8px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .meta > * + *::before {
    content: '·';
    margin-right: 8px;
    color: var(--ink-3);
  }
  .mod {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .mod i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .why {
    margin-top: 4px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.5;
  }
  .why-label {
    color: var(--ink);
    font-weight: 500;
  }
  .why-label::after {
    content: ' · ';
    color: var(--ink-3);
    font-weight: 400;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
    margin-top: 12px;
  }
  .spacer {
    flex: 1 1 8px;
  }
  .text-btn {
    min-height: 32px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--radius-medium);
    background: none;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color var(--motion-quick), color var(--motion-quick);
  }
  .text-btn:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .text-btn[aria-expanded='true'] {
    color: var(--accent-strong);
  }
  .alternatives {
    display: flex;
    flex-direction: column;
    margin: 12px -12px -8px;
    padding: 6px 0 0;
    border-top: 1px solid var(--rule);
  }
  .alt {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    min-height: 40px;
    padding: 8px 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .alt:hover,
  .alt:focus-visible {
    background: var(--surface-2);
  }
  .alt-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: var(--text-sm);
    font-weight: 550;
  }
  .alt-title > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .alt-why {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }

  /* ---- running timer ---- */
  .timer-row {
    display: flex;
    align-items: center;
    gap: 18px;
    margin-top: 4px;
  }
  .clock {
    flex: none;
    font-family: var(--font-mono);
    font-size: 2.25rem;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .timer.running .clock {
    color: var(--accent-strong);
  }
  .timer-copy {
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: var(--text-sm);
  }
  .timer-copy strong {
    overflow: hidden;
    font-size: var(--text-base);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timer-copy span {
    color: var(--ink-2);
  }

  @media (max-width: 600px) {
    .now {
      padding: 18px 18px 16px;
    }
    .actions .btn {
      flex: 1 1 auto;
    }
    /* The quiet choices get their own row under a hairline. */
    .spacer {
      flex-basis: 100%;
      height: 1px;
      margin: 4px 0 0;
      background: var(--rule);
    }
    .text-btn {
      flex: 1;
      min-height: 40px;
    }
  }
  :global(:root[data-phone]) .now {
    padding: 16px 16px 12px;
    border-radius: 18px;
    gap: 5px;
  }
  :global(:root[data-phone]) .title {
    font-size: 1.25rem;
  }
  :global(:root[data-phone]) .actions {
    gap: 8px;
    margin-top: 10px;
  }
  :global(:root[data-phone]) .actions .btn {
    flex: 1 1 0;
    min-height: 46px;
    border-radius: 12px;
    font-size: var(--text-sm);
    font-weight: 600;
  }
  :global(:root[data-phone]) .spacer {
    flex-basis: 100%;
    height: 1px;
    margin: 4px 0 0;
    background: var(--rule);
  }
  :global(:root[data-phone]) .text-btn {
    flex: 1;
    min-height: 40px;
    border-radius: 10px;
  }
  :global(:root[data-phone]) .alt {
    min-height: 46px;
    padding: 10px 12px;
    border-radius: 10px;
  }
</style>
