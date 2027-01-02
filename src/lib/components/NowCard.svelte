<script>
  /**
   * "Jetzt": the one next action, with the plain reasons it was picked.
   * While a focus round runs it shows the round instead. Used on Heute and
   * in the phone's command centre (compact).
   */
  import { onMount, onDestroy, tick } from 'svelte';
  import { appState, moduleColors, toggleHomework, updateSession } from '../stores/app.js';
  import { morphSwap, trayReveal, stampPop } from '../services/motion.js';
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
  import { hapticSuccess, spawnCompletionBurst } from '../services/vfx.js';
  import { mobileMode } from '../stores/mobile.js';
  import Sheet from './Sheet.svelte';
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
  let tickNow = Date.now();
  let choosing = false;
  let moreSheetOpen = false;
  let maxMinutes = 0; // 0 = all, or 15 / 30 / 60 time-available filter
  let heroInnerEl;
  let altPanelEl;
  let lastHeroKey = null;
  let morphCleanup = null;
  let trayCleanup = null;
  let stampCleanup = null;

  const TIME_FILTERS = [
    { value: 0, label: 'Alle' },
    { value: 15, label: '≤ 15′' },
    { value: 30, label: '≤ 30′' },
    { value: 60, label: '≤ 60′' },
  ];

  onMount(() =>
    subscribePomodoro(({ state }) => {
      timer = state;
      tickNow = Date.now();
    }),
  );

  onDestroy(() => {
    morphCleanup?.();
    trayCleanup?.();
    stampCleanup?.();
  });

  $: nowDate = new Date($clockNow);
  $: today = formatKey(nowDate);
  $: choice = choiceFor($todayChoice, today);
  $: rec = recommendNext($planningState, nowDate, choice);
  $: primary = rec.primary;
  $: filteredAlternatives = maxMinutes
    ? rec.alternatives.filter((a) => !a.minutes || a.minutes <= maxMinutes)
    : rec.alternatives;
  $: module = primary?.moduleId ? ($appState.modules || []).find((m) => m.id === primary.moduleId) : null;
  $: timerActive = !!timer;
  $: timerTitle = timer ? linkTitle(timer.link, $appState) : '';
  $: clock = timer ? formatClock(remainingMs(timer, tickNow)) : '';
  $: heroKey = timerActive ? `timer:${timer.phase}` : primary ? `item:${primary.key}` : 'quiet';
  function syncHeroMorph(key, el) {
    if (!el || key === lastHeroKey) return;
    const shouldAnimate = lastHeroKey !== null;
    lastHeroKey = key;
    if (shouldAnimate) {
      tick().then(() => {
        if (!heroInnerEl) return;
        morphCleanup?.();
        morphCleanup = morphSwap(heroInnerEl, 0, { blur: 3, duration: 0.22 });
      });
    }
  }

  function syncAltTray(open, isCompact) {
    if (!open || isCompact) return;
    tick().then(() => {
      if (!altPanelEl) return;
      trayCleanup?.();
      trayCleanup = trayReveal(altPanelEl);
    });
  }

  $: syncHeroMorph(heroKey, heroInnerEl);
  $: syncAltTray(choosing, compact);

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

  function complete(event) {
    if (!primary) return;
    hapticSuccess();
    const targetEl = event?.currentTarget;
    if (targetEl) {
      stampCleanup?.();
      stampCleanup = stampPop(targetEl);
    }
    const rect = targetEl?.getBoundingClientRect?.();
    if (rect) spawnCompletionBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 'var(--ok)');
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

  function displayTitle(text) {
    const s = String(text || '').trim();
    if (!s) return '';
    return /^[a-zäöü]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function metaLine(c) {
    const parts = [];
    if (c.pinned) {
      parts.push(...c.reasons.slice(0, 2));
    } else if (c.reasons.length) {
      parts.push(c.reasons[0]);
    }
    if (c.kind === 'exam' && c.item.date && !parts.some((p) => p.includes('heute') || p.includes('morgen'))) {
      parts.push(formatDate(c.item.date, 'short'));
    }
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
  <div class="now-inner" bind:this={heroInnerEl}>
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
    <div class="now-top">
      <p class="eyebrow" id="now-title">{primary.pinned ? 'Deine Wahl' : 'Als Nächstes'}</p>
      {#if module}
        <span class="mod"><i style:background={$moduleColors.get(module.id)} aria-hidden="true"></i>{module.code || module.title}</span>
      {/if}
      {#if $mobileMode}
        <button
          class="now-more-btn"
          type="button"
          aria-label="Weitere Aktionen"
          aria-haspopup="dialog"
          aria-expanded={moreSheetOpen}
          on:click={() => (moreSheetOpen = true)}
        >
          <Icon name="more" size={18} />
        </button>
      {/if}
    </div>
    <h2 class="title"><button class="title-link" type="button" on:click={openPrimary}>{displayTitle(primary.title)}</button></h2>
    <p class="meta">
      <span class="sr-only">Warum jetzt: </span>
      {#each metaLine(primary) as part}<span>{part}</span>{/each}
    </p>
    <div class="actions">
      <div class="primary-actions">
        <button class="btn btn-primary" type="button" on:click={start}>
          <Icon name="play" size={15} /> {primary.kind === 'session' ? 'Lernzeit starten' : 'Fokus starten'}
        </button>
        {#if $mobileMode && (primary.kind === 'homework' || primary.kind === 'session')}
          <button
            class="now-quick-btn"
            type="button"
            aria-label="Als erledigt markieren"
            on:click={complete}
          >
            <Icon name="check" size={18} stroke={2.2} />
          </button>
        {:else if $mobileMode && primary.kind === 'exam'}
          <button
            class="now-quick-btn"
            type="button"
            aria-label="Lernzeit planen"
            on:click={() => onPlan(primary)}
          >
            <Icon name="plan" size={18} />
          </button>
        {/if}
      </div>
      {#if !$mobileMode}
      <div class="quiet-actions">
        {#if primary.kind === 'homework' || primary.kind === 'session'}
          <button class="text-btn strong-text-btn" type="button" on:click={complete}><Icon name="check" size={14} stroke={2.2} /> Erledigt</button>
        {:else if primary.kind === 'exam'}
          <button class="text-btn strong-text-btn" type="button" on:click={() => onPlan(primary)}><Icon name="plan" size={14} /> Lernzeit planen</button>
        {/if}
        {#if !compact && rec.hiddenCount > 0}
          <button class="text-btn" type="button" on:click={restoreHidden}>{rec.hiddenCount} ausgeblendet</button>
        {/if}
        {#if !compact && rec.alternatives.length}
          <button class="text-btn" type="button" aria-expanded={choosing} on:click={() => (choosing = !choosing)}>Andere wählen</button>
        {/if}
        <button class="text-btn" type="button" on:click={dismiss}>Nicht jetzt</button>
      </div>
      {/if}
    </div>
    {#if $mobileMode}
      <Sheet open={moreSheetOpen} title={displayTitle(primary.title)} on:close={() => (moreSheetOpen = false)}>
        <div class="now-sheet-list">
          {#if primary.kind === 'homework' || primary.kind === 'session'}
            <button type="button" on:click={() => { moreSheetOpen = false; complete(); }}>
              <Icon name="check" size={18} stroke={2.2} />
              <span>Als erledigt markieren</span>
            </button>
          {/if}
          {#if primary.kind === 'exam' || primary.kind === 'homework'}
            <button type="button" on:click={() => { moreSheetOpen = false; onPlan(primary); }}>
              <Icon name="plan" size={18} />
              <span>Lernzeit planen</span>
            </button>
          {/if}
          {#if !compact && rec.alternatives.length}
            <button type="button" on:click={() => { moreSheetOpen = false; choosing = !choosing; }}>
              <Icon name="menu" size={18} />
              <span>Andere Aufgabe wählen</span>
            </button>
          {/if}
          {#if !compact && rec.hiddenCount > 0}
            <button type="button" on:click={() => { moreSheetOpen = false; restoreHidden(); }}>
              <Icon name="essentials" size={18} />
              <span>{rec.hiddenCount} ausgeblendet wieder zeigen</span>
            </button>
          {/if}
          <button type="button" class="muted-act" on:click={() => { moreSheetOpen = false; dismiss(); }}>
            <Icon name="x" size={18} />
            <span>Nicht jetzt</span>
          </button>
        </div>
      </Sheet>
    {/if}
    {#if choosing && !compact}
      <div class="alt-panel" bind:this={altPanelEl}>
        <div class="time-filter" role="group" aria-label="Verfügbare Zeit">
          <span class="tf-label">Zeit:</span>
          {#each TIME_FILTERS as tf (tf.value)}
            <button
              class="tf-chip"
              class:active={maxMinutes === tf.value}
              type="button"
              aria-pressed={maxMinutes === tf.value}
              on:click={() => (maxMinutes = tf.value)}
            >
              {tf.label}
            </button>
          {/each}
        </div>
        {#if filteredAlternatives.length}
          <ul class="alternatives" aria-label="Andere Aufgaben">
            {#each filteredAlternatives as alt (alt.key)}
              {@const am = altModule(alt)}
              <li>
                <button type="button" class="alt" on:click={() => pick(alt)}>
                  <span class="alt-title">
                    <Icon name={alt.kind === 'exam' ? 'exams' : alt.kind === 'session' ? 'plan' : 'homework'} size={13} />
                    {#if am}<i class="alt-dot" style:background={$moduleColors.get(am.id)} aria-hidden="true"></i>{/if}
                    <span>{alt.title}</span>
                  </span>
                  <span class="alt-why">{alt.minutes ? `${formatMinutes(alt.minutes)} · ` : ''}{alt.reasons[0] || ''}</span>
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="alt-empty">Keine Aufgabe passt in ≤ {maxMinutes} Min.</p>
        {/if}
      </div>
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
  </div>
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
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-medium);
    -webkit-tap-highlight-color: transparent;
    transition: transform 140ms var(--ease-out), opacity 140ms var(--ease-out);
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
    transform: scale(0.97);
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
    padding: 20px 24px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--glass-highlight), var(--card-elevated);
  }
  .now-inner {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .now.quiet {
    background: var(--surface-soft);
    box-shadow: var(--glass-highlight), var(--card-shadow);
  }
  .now-top {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .now-more-btn {
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin: -10px -10px -10px auto;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out);
  }
  .now-more-btn:active {
    background: var(--surface-sunken);
    color: var(--ink);
  }
  .now-sheet-list {
    display: flex;
    flex-direction: column;
    padding-bottom: 4px;
  }
  .now-sheet-list button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    padding: 0 6px;
    border: 0;
    border-radius: 12px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-base);
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .now-sheet-list button + button::before {
    content: '';
    position: absolute;
    top: 0;
    left: 38px;
    right: 6px;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .now-sheet-list button :global(svg) {
    color: var(--ink-2);
    flex: none;
  }
  .now-sheet-list button:active {
    background: var(--surface-2);
  }
  .now-sheet-list .muted-act,
  .now-sheet-list .muted-act :global(svg) {
    color: var(--ink-3);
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
    font-size: 1.4375rem;
    font-weight: 550;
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
    line-height: 1.45;
  }
  .meta > span:not(.sr-only) + span:not(.sr-only)::before {
    content: '·';
    margin-right: 8px;
    color: var(--ink-3);
  }
  .mod {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .mod i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
  }
  .why {
    margin-top: 2px;
    color: var(--ink-2);
    font-size: var(--text-sm);
    line-height: 1.45;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    min-width: 0;
    margin-top: 10px;
  }
  .primary-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .primary-actions .btn,
  .timer .actions .btn,
  .now-quick-btn {
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .primary-actions .btn:active,
  .timer .actions .btn:active,
  .now-quick-btn:active {
    transform: scale(0.97);
  }
  .now-quick-btn {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 46px;
    height: 46px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: var(--surface-2);
    box-shadow: var(--glass-highlight);
    color: var(--ink-2);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .quiet-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
  }
  .text-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 30px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--radius-small);
    background: none;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 140ms var(--ease-out), color 140ms var(--ease-out);
  }
  .strong-text-btn {
    color: var(--ink-2);
    font-weight: 600;
  }
  .text-btn:active {
    transform: scale(0.97);
  }
  .text-btn[aria-expanded='true'] {
    color: var(--accent-strong);
  }
  .alt-panel {
    margin: 10px -12px -6px;
    padding: 8px 12px 0;
    border-top: 1px solid var(--rule);
  }
  .time-filter {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }
  .tf-label {
    color: var(--ink-3);
    font-size: var(--text-xs);
    margin-right: 2px;
  }
  .tf-chip {
    min-height: 30px;
    padding: 0 9px;
    border: 0;
    border-radius: 7px;
    background: var(--surface-2);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .tf-chip:active {
    transform: scale(0.96);
  }
  .tf-chip.active {
    background: var(--accent);
    color: var(--accent-ink);
  }
  :global(:root[data-phone]) .tf-chip {
    min-height: 44px;
    padding: 0 12px;
  }
  .alt-empty {
    padding: 10px 4px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .alternatives {
    display: flex;
    flex-direction: column;
    margin: 0 -12px;
    padding: 2px 0 0;
    list-style: none;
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
    transition: transform 140ms var(--ease-out), background-color 140ms var(--ease-out);
  }
  .alt:active {
    transform: scale(0.985);
  }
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
    font-variant-numeric: tabular-nums;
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

  @media (hover: hover) and (pointer: fine) {
    .title-link:hover {
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 3px;
    }
    .text-btn:hover {
      color: var(--ink);
    }
    .alt:hover {
      background: var(--surface-2);
    }
  }

  @media (max-width: 600px) {
    .now {
      padding: 16px 18px 14px;
    }
    .primary-actions {
      width: 100%;
    }
    .primary-actions .btn {
      flex: 1 1 auto;
    }
    .quiet-actions {
      width: 100%;
      justify-content: flex-end;
      gap: 4px 14px;
    }
  }
  :global(:root[data-phone]) .now {
    padding: 18px 18px 16px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-outer);
    background: var(--phone-hero-bg, var(--surface));
    box-shadow: var(--glass-highlight), var(--phone-hero-shadow, var(--card-elevated));
  }
  :global(:root[data-phone]) .now.quiet {
    background: var(--surface-sunken);
    border-color: transparent;
    box-shadow: none;
  }
  :global(:root[data-phone]) .title {
    font-size: 1.25rem;
    font-weight: 600;
    line-height: 1.25;
  }
  :global(:root[data-phone]) .actions {
    gap: 8px;
    margin-top: 12px;
  }
  :global(:root[data-phone]) .primary-actions {
    width: 100%;
    gap: 8px;
  }
  :global(:root[data-phone]) .primary-actions .btn,
  :global(:root[data-phone]) .timer .actions .btn,
  :global(:root[data-phone]) .now.quiet .actions .btn {
    min-height: 46px;
    border-radius: 12px;
    font-size: var(--text-sm);
    font-weight: 550;
  }
  :global(:root[data-phone]) .primary-actions .btn {
    flex: 1 1 0;
  }
  :global(:root[data-phone]) .quiet-actions {
    width: 100%;
    justify-content: flex-start;
    gap: 2px 10px;
    margin-top: 2px;
    padding-top: 4px;
    border-top: 1px solid var(--rule-soft);
  }
  :global(:root[data-phone]) .text-btn {
    min-height: 44px;
    padding: 0 6px;
    font-size: var(--text-xs);
  }
  :global(:root[data-phone]) .strong-text-btn {
    color: var(--accent-strong);
  }
  :global(:root[data-phone]) .alt {
    min-height: 48px;
    padding: 10px 12px;
    border-radius: 10px;
  }
  @media (prefers-reduced-motion: reduce) {
    .play,
    .row-done,
    .now-more-btn,
    .now-quick-btn,
    .tf-chip,
    .primary-actions .btn,
    .timer .actions .btn,
    .text-btn,
    .alt {
      transition: none;
    }
    .play:active,
    .row-done:active,
    .now-quick-btn:active,
    .tf-chip:active,
    .primary-actions .btn:active,
    .timer .actions .btn:active,
    .text-btn:active,
    .alt:active {
      transform: none;
    }
  }
</style>
