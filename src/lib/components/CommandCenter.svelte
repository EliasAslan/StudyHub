<script>
  /**
   * "Paper Index Card" Universal Composer (C1 + C3).
   * - Clean borderless notebook input with live subject-tinted ink bar
   * - Sliding segmented type switcher (Aufgabe | Prüfung | Lernzeit | Modul)
   * - Compact progressive-disclosure toolbar (1 inline tray open at a time,
   *   zero box soup, zero horizontal sheet overflow)
   * - Choreographed spring commit (↑ -> ✓ stamp + ink-ring burst + haptic + sound)
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import {
    appState,
    moduleColors,
    createHomework,
    createExam,
    createSession,
    createModule,
  } from '../stores/app.js';
  import { planningState } from '../stores/planning.js';
  import { route, navigate } from '../router.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, addDays, formatDate } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { firstFreeStart, formatMinutes } from '../data/planning.js';
  import { DEFAULT_MODULE_ACCENT, freeModuleColor } from '../data/moduleColors.js';
  import { subscribePomodoro, STATUS, remainingMs } from '../services/pomodoroEngine.js';
  import { formatClock } from '../services/pomodoro.js';
  import { toast } from '../stores/toast.js';
  import { hapticTap, hapticCommit, playTactilePop, spawnCompletionBurst } from '../services/vfx.js';
  import { morphSwap, trayReveal, stampPop } from '../services/motion.js';
  import Sheet from './Sheet.svelte';
  import DatePicker from './DatePicker.svelte';
  import Icon from './Icon.svelte';

  export let open = false;
  export let initialKind = '';
  export let onClose = () => {};
  export let onCapture = () => {};

  const KINDS = [
    { id: 'homework', label: 'Aufgabe' },
    { id: 'exam', label: 'Prüfung' },
    { id: 'plan', label: 'Lernzeit' },
    { id: 'module', label: 'Modul' },
  ];

  const MORE_TYPES = [
    { id: 'note', label: 'Notiz', icon: 'notes' },
    { id: 'photo', label: 'Foto', icon: 'photo' },
    { id: 'link', label: 'Link', icon: 'links' },
  ];

  const HW_ESTIMATES = [15, 30, 45, 60];
  const PLAN_LENGTHS = [25, 45, 60, 90];
  const MODULE_SWATCHES = ['#15803d', '#1d5fd6', '#c4271d', '#b84d00', '#7c3aed', '#0f766e', '#be2669', '#856318'];

  let kind = 'homework';
  let activeTray = null; // null | 'date' | 'subject' | 'duration'
  let title = '';
  let moduleId = '';
  let pickedDate = '';
  let pickedTime = '';
  let estimate = 0;
  let planMinutes = 45;
  let important = false;
  let modCode = '';
  let modColor = DEFAULT_MODULE_ACCENT;
  let modProgramId = '';
  let justSaved = false;
  let titleEl = null;
  let canvasEl = null;
  let commitEl = null;
  let wasOpen = false;
  let stopMorph = null;
  let stopStamp = null;

  function revealTray(node) {
    const stop = trayReveal(node, { y: 6, scale: 0.97, duration: 0.22 });
    return { destroy: () => stop() };
  }

  onDestroy(() => {
    stopMorph?.();
    stopStamp?.();
  });

  let timer = null;
  let tickMs = Date.now();

  onMount(() =>
    subscribePomodoro(({ state }) => {
      timer = state;
      tickMs = Date.now();
    }),
  );

  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: tomorrow = addDays(today, 1);
  $: programs = $appState.programs || [];
  $: currentProgramId = $appState.settings.currentProgramId || programs[0]?.id || '';
  $: modules = ($appState.modules || []).filter((m) => !currentProgramId || m.programId === currentProgramId);
  $: allModules = $appState.modules || [];

  $: timerActive = !!timer && (timer.status === STATUS.running || timer.status === STATUS.paused);
  $: clock = timerActive ? formatClock(remainingMs(timer, tickMs)) : '';

  function defaultKindForRoute(name) {
    if (name === 'exams') return 'exam';
    if (name === 'calendar') return 'plan';
    if (name === 'modules' || name === 'module') return 'module';
    return 'homework';
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    resetComposer();
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  async function resetComposer() {
    kind = initialKind && KINDS.some((k) => k.id === initialKind) ? initialKind : defaultKindForRoute($route.name);
    activeTray = null;
    title = '';
    moduleId = '';
    pickedDate = '';
    pickedTime = '';
    estimate = 0;
    planMinutes = 45;
    important = false;
    modCode = '';
    modProgramId = currentProgramId;
    modColor = freeModuleColor(allModules);
    justSaved = false;
    await tick();
    titleEl?.focus?.();
  }

  $: kindIndex = Math.max(0, KINDS.findIndex((k) => k.id === kind));

  $: parsed = kind !== 'module'
    ? parseCapture(title, $appState, dayNow, {
        allow: {
          date: !pickedDate,
          time: !pickedTime,
          module: !moduleId,
          estimate: !estimate,
          important: !important,
        },
      })
    : null;

  $: effectiveModuleId = moduleId || parsed?.moduleId || '';
  $: activeModule = effectiveModuleId ? allModules.find((m) => m.id === effectiveModuleId) : null;
  $: activeAccent = kind === 'module'
    ? modColor
    : activeModule
      ? $moduleColors.get(activeModule.id) || 'var(--accent)'
      : 'var(--accent)';

  $: defaultDate = kind === 'exam' ? addDays(today, 7) : kind === 'plan' ? today : tomorrow;
  $: effectiveDate = pickedDate || parsed?.dueDate || defaultDate;
  $: effectiveEstimate = estimate || parsed?.estimateMinutes || 0;
  $: effectiveImportant = important || Boolean(parsed?.important);

  $: freeToday = firstFreeStart($planningState, today, planMinutes) || '';
  $: freeForDate = effectiveDate ? firstFreeStart($planningState, effectiveDate, planMinutes) || '' : '';
  $: effectiveTime =
    pickedTime ||
    parsed?.time ||
    (kind === 'plan'
      ? effectiveDate === today
        ? freeToday
        : freeForDate
      : '');

  function shortDateLabel(key) {
    if (!key) return 'Datum';
    if (key === today) return 'Heute';
    if (key === tomorrow) return 'Morgen';
    return formatDate(key, 'short');
  }

  $: durationOptions = kind === 'plan' ? PLAN_LENGTHS : HW_ESTIMATES;
  $: currentDuration = kind === 'plan' ? planMinutes : effectiveEstimate;
  $: durationIndex = durationOptions.indexOf(currentDuration);

  $: canSubmit = kind === 'module'
    ? Boolean(title.trim() || modCode.trim())
    : Boolean(title.trim());

  $: placeholder =
    kind === 'exam'
      ? 'Welche Prüfung?'
      : kind === 'plan'
        ? 'Woran willst du lernen?'
        : kind === 'module'
          ? 'Name des Fachs…'
          : 'Was steht an?';

  function selectKind(next) {
    if (kind === next) return;
    hapticTap(6);
    const prevIndex = KINDS.findIndex((k) => k.id === kind);
    const nextIndex = KINDS.findIndex((k) => k.id === next);
    const dir = nextIndex >= prevIndex ? 1 : -1;
    kind = next;
    activeTray = null;
    pickedDate = '';
    pickedTime = '';
    tick().then(() => {
      stopMorph?.();
      stopMorph = morphSwap(canvasEl, dir, { distance: 10, blur: 2.5, duration: 0.22 });
      titleEl?.focus?.();
    });
  }

  function toggleTray(name) {
    hapticTap(6);
    activeTray = activeTray === name ? null : name;
  }

  function toggleModule(id) {
    hapticTap(6);
    moduleId = moduleId === id ? '' : id;
    activeTray = null;
  }

  function onPickInlineDate(event) {
    pickedDate = event.detail;
    if (kind === 'homework') {
      activeTray = null;
    }
  }

  function pickDuration(m) {
    hapticTap(6);
    if (kind === 'plan') planMinutes = m;
    else estimate = estimate === m ? 0 : m;
    activeTray = null;
  }

  function submit(event) {
    if (!canSubmit || justSaved) return;
    const btn = event?.submitter || event?.currentTarget?.querySelector?.('.commit-btn');
    const btnRect = btn?.getBoundingClientRect?.();
    const cx = btnRect ? btnRect.left + btnRect.width / 2 : window.innerWidth - 44;
    const cy = btnRect ? btnRect.top + btnRect.height / 2 : window.innerHeight - 80;

    if (kind === 'homework') {
      createHomework({
        title: parsed?.title || title.trim(),
        dueDate: effectiveDate || null,
        moduleId: effectiveModuleId || null,
        estimateMinutes: effectiveEstimate || null,
        important: effectiveImportant,
      });
      toast('Hausaufgabe erfasst');
    } else if (kind === 'exam') {
      createExam({
        title: parsed?.title || title.trim(),
        date: effectiveDate,
        time: effectiveTime || '',
        moduleId: effectiveModuleId || null,
      });
      toast('Prüfung erfasst');
    } else if (kind === 'plan') {
      createSession({
        title: parsed?.title || title.trim(),
        date: effectiveDate,
        start: effectiveTime || '',
        minutes: planMinutes,
        moduleId: effectiveModuleId || null,
      });
      toast('Lernzeit geplant');
    } else if (kind === 'module') {
      createModule({
        programId: modProgramId || currentProgramId,
        code: modCode.trim() || title.trim().slice(0, 4).toUpperCase(),
        title: title.trim() || modCode.trim(),
        accent: modColor,
      });
      toast('Modul erstellt');
    }

    hapticCommit();
    playTactilePop();
    spawnCompletionBurst(cx, cy, activeAccent);
    stopStamp?.();
    stopStamp = stampPop(commitEl, { from: 0.9, peak: 1.08 });
    justSaved = true;

    setTimeout(() => {
      justSaved = false;
      onClose();
    }, 280);
  }

  function runOther(id) {
    hapticTap(6);
    onClose();
    onCapture(id);
  }

  function openFocus() {
    onClose();
    navigate('/focus');
  }
</script>

<Sheet {open} label="Schnell erfassen" on:close={onClose}>
  <form class="composer" style:--comp-accent={activeAccent} on:submit|preventDefault={submit}>
    {#if timerActive}
      <button class="live-timer" type="button" on:click={openFocus}>
        <span class="live-dot" aria-hidden="true"></span>
        <span class="live-copy">
          <strong>{timer.status === STATUS.paused ? 'Fokus pausiert' : 'Fokus läuft'}</strong>
          <span class="mono">{clock}</span>
        </span>
        <span class="live-open">Öffnen</span>
      </button>
    {/if}

    <div class="kind-seg" role="tablist" aria-label="Eintragstyp">
      <div class="kind-track" style:--kind-index={kindIndex}>
        <span class="kind-thumb" aria-hidden="true"></span>
        {#each KINDS as k (k.id)}
          <button
            class="kind-btn"
            class:active={kind === k.id}
            type="button"
            role="tab"
            aria-selected={kind === k.id}
            on:click={() => selectKind(k.id)}
          >
            {k.label}
          </button>
        {/each}
      </div>
    </div>

    <!-- Clean Paper Index Card Input -->
    <div class="card-canvas" bind:this={canvasEl}>
      <span class="ink-bar" aria-hidden="true"></span>
      <div class="canvas-fields">
        <input
          class="title-input"
          type="text"
          bind:this={titleEl}
          bind:value={title}
          {placeholder}
          aria-label={KINDS[kindIndex]?.label || 'Titel'}
          autocomplete="off"
          data-autofocus
        />
        {#if kind === 'module'}
          <div class="mod-inline">
            <input
              class="code-input mono"
              type="text"
              bind:value={modCode}
              placeholder="Kürzel (z. B. MAT)"
              aria-label="Kürzel"
              maxlength="12"
            />
            {#if programs.length > 1}
              <div class="prog-mini" role="group" aria-label="Workspace">
                {#each programs as p (p.id)}
                  <button
                    type="button"
                    class:active={modProgramId === p.id}
                    on:click={() => { hapticTap(6); modProgramId = p.id; }}
                  >
                    {p.name}
                  </button>
                {/each}
              </div>
            {/if}
          </div>
          <div class="swatch-row" role="group" aria-label="Fachfarbe">
            {#each MODULE_SWATCHES as sw (sw)}
              <button
                type="button"
                class="swatch-btn"
                class:active={modColor === sw}
                style:--sw={sw}
                aria-label={`Farbe ${sw}`}
                aria-pressed={modColor === sw}
                on:click={() => { hapticTap(6); modColor = sw; }}
              >
                <span></span>
              </button>
            {/each}
          </div>
        {:else}
          <p class="live-meta">
            {#if activeModule}
              <span class="meta-mod">
                <i style:background={$moduleColors.get(activeModule.id)} aria-hidden="true"></i>
                {activeModule.code || activeModule.title}
              </span>
              <span class="meta-sep" aria-hidden="true">·</span>
            {/if}
            <span class="meta-date">{shortDateLabel(effectiveDate)}</span>
            {#if effectiveTime}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{effectiveTime}</span>
            {/if}
            {#if kind === 'plan'}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{formatMinutes(planMinutes)}</span>
            {:else if effectiveEstimate}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{effectiveEstimate} Min</span>
            {/if}
            {#if effectiveImportant}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="meta-imp">Wichtig</span>
            {/if}
          </p>
        {/if}
      </div>
    </div>

    <!-- Progressive Disclosure Inline Tray (max 1 open at a time) -->
    {#if kind !== 'module' && activeTray === 'date'}
      <div class="tray" use:revealTray role="region" aria-label="Datum wählen">
        <DatePicker
          inline
          required
          value={effectiveDate}
          moduleId={effectiveModuleId}
          ariaLabel="Datum wählen"
          on:pick={onPickInlineDate}
        />
        {#if kind === 'exam' || kind === 'plan'}
          <div class="tray-time-row">
            <span class="tray-time-label">Uhrzeit</span>
            <input
              class="input mono tray-time-input"
              type="time"
              value={effectiveTime}
              aria-label="Uhrzeit"
              on:change={(e) => { hapticTap(6); pickedTime = e.currentTarget.value; }}
            />
            {#if kind === 'plan' && freeForDate && freeForDate !== effectiveTime}
              <button
                type="button"
                class="tray-time-chip mono"
                on:click={() => { hapticTap(6); pickedTime = freeForDate; }}
              >
                Frei {freeForDate}
              </button>
            {/if}
            {#if pickedTime}
              <button
                type="button"
                class="tray-time-clear"
                aria-label="Uhrzeit entfernen"
                on:click={() => { hapticTap(6); pickedTime = ''; }}
              >
                <Icon name="x" size={14} />
              </button>
            {/if}
          </div>
        {/if}
      </div>
    {:else if kind !== 'module' && activeTray === 'subject'}
      <div class="tray" use:revealTray role="region" aria-label="Fach wählen">
        {#if modules.length}
          <div class="subject-wrap">
            {#each modules as m (m.id)}
              <button
                type="button"
                class="subject-pill"
                class:active={effectiveModuleId === m.id}
                on:click={() => toggleModule(m.id)}
              >
                <i style:background={$moduleColors.get(m.id)} aria-hidden="true"></i>
                <span>{m.code || m.title}</span>
              </button>
            {/each}
          </div>
        {:else}
          <p class="tray-empty">Noch keine Fächer angelegt — wechsle oben auf «Modul».</p>
        {/if}
      </div>
    {:else if (kind === 'homework' || kind === 'plan') && activeTray === 'duration'}
      <div class="tray" use:revealTray role="region" aria-label="Dauer wählen">
        <div class="ruler">
          <div class="ruler-track" style:--r-index={durationIndex >= 0 ? durationIndex : -1}>
            {#if durationIndex >= 0}<span class="ruler-thumb" aria-hidden="true"></span>{/if}
            {#each durationOptions as m (m)}
              <button
                type="button"
                class="ruler-btn mono"
                class:active={currentDuration === m}
                on:click={() => pickDuration(m)}
              >
                {m}m
              </button>
            {/each}
          </div>
        </div>
      </div>
    {/if}

    <!-- Clean Single-Row Action Dock + Circular Commit Stamp -->
    <div class="composer-dock">
      {#if kind !== 'module'}
        <div class="tool-triggers" role="group" aria-label="Details">
          <button
            type="button"
            class="tool-btn"
            class:open={activeTray === 'date'}
            class:set={Boolean(pickedDate || parsed?.dueDate)}
            on:click={() => toggleTray('date')}
          >
            <Icon name="calendar" size={16} />
            <span>{shortDateLabel(effectiveDate)}</span>
          </button>

          {#if modules.length > 0}
            <button
              type="button"
              class="tool-btn"
              class:open={activeTray === 'subject'}
              class:set={Boolean(activeModule)}
              on:click={() => toggleTray('subject')}
            >
              {#if activeModule}
                <i class="tool-dot" style:background={$moduleColors.get(activeModule.id)} aria-hidden="true"></i>
                <span>{activeModule.code || activeModule.title}</span>
              {:else}
                <Icon name="modules" size={16} />
                <span>Fach</span>
              {/if}
            </button>
          {/if}

          {#if kind === 'homework' || kind === 'plan'}
            <button
              type="button"
              class="tool-btn"
              class:open={activeTray === 'duration'}
              class:set={Boolean(currentDuration)}
              on:click={() => toggleTray('duration')}
            >
              <Icon name="clock" size={16} />
              <span class:mono={Boolean(currentDuration)}>{currentDuration ? `${currentDuration}m` : 'Zeit'}</span>
            </button>
          {/if}

          {#if kind === 'homework'}
            <button
              type="button"
              class="star-btn"
              class:on={effectiveImportant}
              aria-label="Als wichtig markieren"
              aria-pressed={effectiveImportant}
              on:click={() => { hapticTap(10); important = !important; }}
            >
              <Icon name="star" size={17} />
            </button>
          {/if}
        </div>
      {:else}
        <div class="more-links" role="group" aria-label="Weitere">
          {#each MORE_TYPES as act (act.id)}
            <button class="more-icon-btn" type="button" on:click={() => runOther(act.id)}>
              <Icon name={act.icon} size={15} />
              <span>{act.label}</span>
            </button>
          {/each}
        </div>
      {/if}

      <button
        class="commit-btn"
        class:ready={canSubmit}
        class:saved={justSaved}
        type="submit"
        bind:this={commitEl}
        disabled={!canSubmit}
        aria-label={justSaved ? 'Erfasst' : 'Erfassen'}
      >
        <span class="commit-arrow" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 19V5" />
            <path d="m5 12 7-7 7 7" />
          </svg>
        </span>
        <span class="commit-check" aria-hidden="true">
          <Icon name="check" size={18} stroke={2.6} />
        </span>
      </button>
    </div>

    {#if kind !== 'module'}
      <div class="quiet-more-bar" role="group" aria-label="Weitere Einträge">
        {#each MORE_TYPES as act (act.id)}
          <button class="more-icon-btn" type="button" on:click={() => runOther(act.id)}>
            <Icon name={act.icon} size={14} />
            <span>{act.label}</span>
          </button>
        {/each}
      </div>
    {/if}
  </form>
</Sheet>

<style>
  .composer {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    max-width: 100%;
    padding-bottom: 4px;
  }

  .live-timer {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 6px 12px;
    border: 0;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ok);
    flex: none;
  }
  .live-copy {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex: 1;
    min-width: 0;
    font-size: var(--text-xs);
  }
  .live-open {
    font-size: var(--text-xs);
    font-weight: 600;
  }

  /* Sliding segmented type switcher (concentric radii) */
  .kind-seg {
    padding: 4px;
    border-radius: var(--radius-card);
    background: var(--glass-bg);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
  }
  .kind-track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .kind-thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 25%;
    border-radius: var(--radius-control);
    background: var(--surface);
    box-shadow: var(--glass-highlight), 0 1px 3px rgb(20 19 17 / 0.08), 0 0 0 0.5px var(--glass-border);
    transform: translate3d(calc(var(--kind-index, 0) * 100%), 0, 0);
    transition: transform 240ms var(--ease-out);
    pointer-events: none;
  }
  :global([data-theme='dark']) .kind-thumb {
    background: var(--seg-thumb);
  }
  .kind-btn {
    position: relative;
    z-index: 1;
    min-height: 44px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 160ms var(--ease-out);
  }
  .kind-btn.active {
    color: var(--ink);
    font-weight: 600;
  }

  /* Paper Index Card writing canvas */
  .card-canvas {
    position: relative;
    display: flex;
    padding: 4px 2px 4px 14px;
  }
  .ink-bar {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--comp-accent, var(--accent));
    transition: background-color 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .canvas-fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .title-input {
    width: 100%;
    min-height: 44px;
    padding: 2px 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.25;
    outline: none;
  }
  .title-input::placeholder {
    color: var(--ink-3);
    font-weight: 500;
  }

  .live-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  .meta-mod {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ink);
    font-weight: 600;
  }
  .meta-mod i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .meta-sep {
    color: var(--ink-3);
  }
  .meta-imp {
    color: var(--warn);
    font-weight: 600;
  }

  /* Inline progressive-disclosure tray (specular glass + concentric radius) */
  .tray {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-radius: var(--radius-card);
    background: var(--glass-bg);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
  }
  .tray-time-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--rule);
  }
  .tray-time-label {
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .tray-time-input {
    width: auto;
    min-width: 112px;
    min-height: 44px;
    padding: 0 10px;
    background: var(--surface);
  }
  .tray-time-chip {
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 90ms var(--ease-out);
  }
  .tray-time-chip:active {
    transform: scale(0.96);
  }
  .tray-time-clear {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin-left: auto;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
  }
  .subject-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .subject-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: 11px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 100ms var(--ease-out), border-color 140ms var(--ease-out);
  }
  .subject-pill:active {
    transform: scale(0.95);
  }
  .subject-pill.active {
    border-color: var(--comp-accent, var(--accent));
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 12%, var(--surface));
  }
  .subject-pill i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }
  .tray-empty {
    margin: 0;
    padding: 4px 2px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }

  /* Tactile sliding duration ruler */
  .ruler {
    padding: 3px;
    border-radius: 12px;
    background: var(--surface);
    box-shadow: 0 0 0 1px var(--rule);
  }
  .ruler-track {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .ruler-thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 25%;
    border-radius: 9px;
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 14%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--comp-accent, var(--accent)) 35%, transparent);
    transform: translate3d(calc(var(--r-index, 0) * 100%), 0, 0);
    transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
    pointer-events: none;
  }
  .ruler-btn {
    position: relative;
    z-index: 1;
    min-height: 44px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .ruler-btn.active {
    color: var(--ink);
    font-weight: 650;
  }

  /* Module inline fields */
  .mod-inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .code-input {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 11px;
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--text-sm);
    outline: none;
  }
  .prog-mini {
    display: flex;
    gap: 3px;
    padding: 3px;
    border-radius: 11px;
    background: var(--surface-sunken);
  }
  .prog-mini button {
    min-height: 38px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .prog-mini button.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 1px 2px rgb(20 19 17 / 0.08);
  }
  .swatch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 2px;
    padding-top: 2px;
  }
  .swatch-btn {
    display: grid;
    place-items: center;
    width: 38px;
    height: 44px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .swatch-btn span {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--sw);
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms var(--ease-out);
  }
  .swatch-btn:active span {
    transform: scale(0.86);
  }
  .swatch-btn.active span {
    transform: scale(1.15);
    box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--sw);
  }

  /* Main Action Dock: compact borderless triggers left + animated circular commit right */
  .composer-dock {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 4px;
  }
  .tool-triggers {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tool-triggers::-webkit-scrollbar {
    display: none;
  }
  .tool-btn {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 11px;
    border: 0;
    border-radius: 11px;
    background: var(--surface-sunken);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .tool-btn:active {
    transform: scale(0.95);
  }
  .tool-btn.open {
    background: var(--ink);
    color: var(--surface);
  }
  .tool-btn.set:not(.open) {
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 12%, var(--surface-sunken));
    color: var(--ink);
  }
  .tool-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: none;
  }
  .star-btn {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 11px;
    background: var(--surface-sunken);
    color: var(--ink-3);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 120ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .star-btn:active {
    transform: scale(0.88);
  }
  .star-btn.on {
    background: var(--warn-soft);
    color: var(--warn);
    animation: star-pop 240ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .star-btn.on :global(svg) {
    fill: currentColor;
  }
  @keyframes star-pop {
    0% { transform: scale(0.85); }
    55% { transform: scale(1.16); }
    100% { transform: scale(1); }
  }

  /* Circular ↑ -> ✓ morphing commit button */
  .commit-btn {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 46px;
    height: 46px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--surface-sunken);
    color: var(--ink-3);
    cursor: not-allowed;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 180ms var(--ease-out),
      color 180ms var(--ease-out),
      transform 140ms cubic-bezier(0.22, 1, 0.36, 1),
      box-shadow 180ms var(--ease-out);
  }
  .commit-btn.ready {
    background: var(--comp-accent, var(--accent));
    color: var(--accent-ink);
    box-shadow: 0 4px 14px color-mix(in srgb, var(--comp-accent, var(--accent)) 32%, transparent);
    cursor: pointer;
  }
  .commit-btn.ready:active {
    transform: scale(0.9);
  }
  .commit-btn.saved {
    background: var(--ok);
    color: var(--accent-ink);
    transform: scale(1.06);
  }
  .commit-arrow,
  .commit-check {
    position: absolute;
    display: grid;
    place-items: center;
    transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms var(--ease-out);
  }
  .commit-check {
    opacity: 0;
    transform: scale(0.5);
  }
  .commit-btn.saved .commit-arrow {
    opacity: 0;
    transform: translateY(-8px) scale(0.7);
  }
  .commit-btn.saved .commit-check {
    opacity: 1;
    transform: scale(1);
  }

  /* Subtle bottom row for Notiz / Foto / Link */
  .quiet-more-bar,
  .more-links {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .quiet-more-bar {
    padding-top: 6px;
    border-top: 1px solid var(--rule-soft);
  }
  .more-icon-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-3);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 550;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
  }
  .more-icon-btn:active {
    background: var(--surface-sunken);
    color: var(--ink);
  }

  @media (prefers-reduced-motion: reduce) {
    .kind-thumb,
    .ink-bar,
    .tray,
    .ruler-thumb,
    .tool-btn,
    .star-btn,
    .commit-btn,
    .commit-arrow,
    .commit-check {
      animation: none;
      transition: opacity 140ms ease-out;
    }
  }
</style>
