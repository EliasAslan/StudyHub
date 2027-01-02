<script>
  import { isAppointment } from '../data/appointments.js';
  import { onDestroy, onMount, tick } from 'svelte';
  import { morphSwap, stampPop, trayReveal } from '../services/motion.js';
  import {
    subscribePomodoro,
    startPomodoro,
    pausePomodoro,
    resumePomodoro,
    chooseBreak,
    skipBreak,
    startNextRound,
    dismissPomodoro,
    getPomodoroPrefs,
    updatePomodoroPrefs,
    recommendedBreakType,
    POMODORO_DEFAULTS,
    PHASE,
    STATUS,
    remainingMs,
    setPomodoroLink,
    cancelAutoContinue,
  } from '../services/pomodoroEngine.js';
  import { formatClock, progressPct, phaseLabel, roundLabel, normalizeCycle } from '../services/pomodoro.js';
  import { formatMinutes } from '../data/planning.js';
  import { updateSession } from '../stores/app.js';
  import { toast } from '../stores/toast.js';
  import { appState, openHomework, toggleHomework } from '../stores/app.js';
  import { focusTask } from '../stores/viewPrefs.js';
  import { route, replacePath } from '../router.js';
  import { todayKey, relativeDayLabel } from '../data/dates.js';
  import Icon from '../components/Icon.svelte';
  import Modal from '../components/Modal.svelte';
  import FocusSettings from '../components/FocusSettings.svelte';
  import NumberStepper from '../components/NumberStepper.svelte';
  import PomodoroStats from '../components/PomodoroStats.svelte';
  import TimerFace from '../focus/TimerFace.svelte';
  import FocusScene from '../focus/FocusScene.svelte';
  import FocusLook from '../focus/FocusLook.svelte';
  import { hint } from '../actions/hint.js';

  const presets = [15, 25, 45];

  let state = null;
  let prefs = { sound: true, notificationsAsked: false };
  let minutes = POMODORO_DEFAULTS.workMinutes;
  let custom = '';
  let engineTick = 0;
  let now = Date.now();
  let settingsOpen = false;
  let focusMode = false;
  let pageRoot = null;
  let timerCard = null;
  let statusEl = null;
  let ringWrap = null;
  let controlsEl = null;
  let lookPanelEl = null;
  let focusToggle = null;
  let previousOverflow = '';
  let auto = null;
  // Fullscreen: the controls step back while nobody moves the mouse.
  let idle = false;
  let idleTimer = 0;
  let lookOpen = false;
  let prevMode = null;
  let killMorphControls = null;
  let killMorphStatus = null;
  let killStamp = null;
  let killLookTray = null;

  onDestroy(() => {
    killMorphControls?.();
    killMorphStatus?.();
    killStamp?.();
    killLookTray?.();
  });

  function wake() {
    idle = false;
    clearTimeout(idleTimer);
    if (focusMode) idleTimer = setTimeout(() => (idle = !lookOpen && !!running), 3500);
  }

  function closeLook(event) {
    if (lookOpen && !event.target.closest?.('.look-panel, .focus-tools')) lookOpen = false;
    wake();
  }

  // A link like #/focus?hw=<id> picks the task, then the URL is cleaned up.
  $: if ($route.name === 'focus' && ($route.query?.hw || $route.query?.exam || $route.query?.session)) {
    const q = $route.query;
    const ref = q.session ? { kind: 'session', id: q.session } : q.exam ? { kind: 'exam', id: q.exam } : { kind: 'homework', id: q.hw };
    focusTask.set(ref);
    if (state) setPomodoroLink(ref);
    replacePath('/focus');
  }
  $: cycle = normalizeCycle(prefs);

  $: upcomingExams = ($appState.exams || [])
    .filter((e) => e.date && e.date >= todayKey())
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  $: task = resolveTask($focusTask, $appState);
  $: todaySessions = ($appState.sessions || [])
    .filter((s) => s.date === todayKey() && s.status === 'planned' && !isAppointment(s))
    .sort((a, b) => ((a.start || '99') < (b.start || '99') ? -1 : 1));
  $: taskModule = task ? ($appState.modules || []).find((m) => m.id === task.item.moduleId) : null;

  function resolveTask(ref, s) {
    if (!ref?.id) return null;
    const list = ref.kind === 'exam' ? s.exams || [] : ref.kind === 'session' ? s.sessions || [] : s.homework || [];
    const item = list.find((x) => x.id === ref.id);
    if (!item) return null;
    if (ref.kind === 'session') {
      const hw = item.homeworkId ? (s.homework || []).find((h) => h.id === item.homeworkId) : null;
      return { kind: 'session', item: { ...item, title: item.title || hw?.title || 'Lernzeit' }, homework: hw };
    }
    return { kind: ref.kind, item };
  }

  function taskMeta(t) {
    if (t.kind === 'session') {
      const at = t.item.start ? 'ab ' + t.item.start + ' ' : '';
      const done = t.item.focusedMinutes ? ' · ' + formatMinutes(t.item.focusedMinutes) + ' fokussiert' : '';
      return 'Lernzeit ' + at + '· ' + formatMinutes(t.item.minutes) + done;
    }
    const due = relativeDayLabel(t.kind === 'exam' ? t.item.date : t.item.dueDate) || 'ohne Datum';
    return (t.kind === 'exam' ? 'Prüfung ' : 'Fällig ') + due;
  }

  function pickTask(event) {
    const [kind, id] = String(event.target.value).split(':');
    const ref = id ? { kind, id } : null;
    focusTask.set(ref);
    if (state) setPomodoroLink(ref);
  }

  function clearTask() {
    focusTask.set(null);
    if (state) setPomodoroLink(null);
  }

  function finishTask() {
    if (!task) return;
    if (task.kind === 'session') {
      updateSession(task.item.id, { status: 'done' });
      toast('Lernzeit erledigt');
    } else if (task.kind === 'homework') {
      if (!task.item.done) toggleHomework(task.item.id);
      toast('Hausaufgabe erledigt');
    } else return;
    clearTask();
  }

  onMount(() => {
    prefs = getPomodoroPrefs();
    const saved = Number(prefs.workMinutes);
    if (Number.isFinite(saved) && saved >= 1 && saved <= 480) minutes = Math.round(saved);
    // A length from the settings that has no button here stands in the field beside them.
    if (!presets.includes(minutes)) custom = minutes;
    const unsubscribe = subscribePomodoro((detail) => {
      state = detail.state;
      prefs = detail.prefs;
      auto = detail.auto || null;
      if (detail.reason === 'prefs' && detail.prefs?.workMinutes) {
        const nextMin = Math.round(Number(detail.prefs.workMinutes));
        if (Number.isFinite(nextMin) && nextMin >= 1 && nextMin <= 480) {
          minutes = nextMin;
          custom = presets.includes(nextMin) ? '' : nextMin;
        }
      }
      if (detail.reason === 'tick') engineTick += 1;
    });
    const onFullscreen = () => {
      // Leaving fullscreen (Esc or the browser UI) must also leave focus mode.
      if (!document.fullscreenElement && focusMode) setFocusMode(false);
    };
    const onKeydown = (event) => {
      if (event.key === 'Escape' && focusMode) {
        event.preventDefault();
        if (lookOpen) lookOpen = false;
        else setFocusMode(false);
        return;
      }
      if (event.key === 'Tab' && focusMode && pageRoot) {
        const focusables = [...pageRoot.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
          (el) => el.getClientRects().length > 0,
        );
        if (focusables.length) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement;
          if (!pageRoot.contains(active)) {
            event.preventDefault();
            first.focus();
          } else if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
          }
        }
        return;
      }
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Space') {
        event.preventDefault();
        if (!state) start();
        else if (isWork && !workDone) toggle();
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        setFocusMode(!focusMode);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    window.addEventListener('keydown', onKeydown);
    return () => {
      unsubscribe();
      clearTimeout(idleTimer);
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('keydown', onKeydown);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      document.body.classList.remove('pomodoro-immersive');
      document.body.style.overflow = previousOverflow;
    };
  });

  $: scene = prefs.focusScene || 'none';
  $: running = state?.status === STATUS.running;
  $: paused = state?.status === STATUS.paused;
  $: workDone = state?.status === STATUS.workDone;
  $: breakDone = state?.status === STATUS.breakDone;
  $: isWork = state?.phase === PHASE.work;
  $: recommended = state ? recommendedBreakType(state, cycle) : 'short';
  $: if (engineTick >= 0) now = Date.now();
  $: clock = state ? formatClock(remainingMs(state, now)) : formatClock(minutes * 60000);
  $: progress = state ? progressPct(state, now) : 0;
  $: label = state ? phaseLabel(state) : 'Bereit';
  $: round = state ? roundLabel(state).replace('/', ' von ') : '';
  $: timerStatus = workDone ? 'Runde geschafft.' : breakDone ? 'Pause vorbei.' : '';
  $: timerMode = !state
    ? 'idle'
    : workDone
      ? 'workDone'
      : breakDone
        ? 'breakDone'
        : !isWork
          ? 'break'
          : paused
            ? 'paused'
            : 'running';

  function syncMode(mode) {
    if (mode === prevMode) return;
    const previous = prevMode;
    prevMode = mode;
    if (previous === null) return;
    tick().then(() => {
      if (controlsEl) {
        killMorphControls?.();
        killMorphControls = morphSwap(controlsEl, 0, { blur: 2.5, duration: 0.22 });
      }
      if (statusEl) {
        killMorphStatus?.();
        killMorphStatus = morphSwap(statusEl, 0, { blur: 2, duration: 0.2 });
      }
      if ((mode === 'workDone' || mode === 'breakDone') && ringWrap) {
        killStamp?.();
        killStamp = stampPop(ringWrap, { from: 0.96, peak: 1.03 });
      }
    });
  }

  function syncLookTray(isOpen, el) {
    if (isOpen && el) {
      killLookTray?.();
      killLookTray = trayReveal(el, { y: -4, scale: 0.97, duration: 0.2 });
    } else if (!isOpen) {
      killLookTray?.();
      killLookTray = null;
    }
  }

  $: syncMode(timerMode);
  $: syncLookTray(lookOpen, lookPanelEl);

  async function setFocusMode(enabled) {
    if (enabled === focusMode) return;
    focusMode = enabled;
    lookOpen = false;
    wake();
    document.body.classList.toggle('pomodoro-immersive', enabled);

    if (enabled) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // Fullscreen can be blocked; the overlay still works without it.
      }
      await tick();
      timerCard?.focus?.();
    } else {
      document.body.style.overflow = previousOverflow;
      if (document.fullscreenElement) {
        await document.exitFullscreen?.().catch(() => {});
      }
      await tick();
      focusToggle?.focus?.();
    }
  }

  function start() {
    updatePomodoroPrefs({ workMinutes: minutes });
    const result = startPomodoro({ minutes, link: $focusTask || null });
    if (!result.ok) toast('Es läuft bereits eine Runde.');
  }

  function toggle() {
    if (paused) resumePomodoro();
    else if (running) pausePomodoro();
  }

  function next() {
    const result = startNextRound();
    if (!result.ok && result.reason === 'idle') toast('Noch kein Timer.');
  }

  function stop() {
    if (focusMode) setFocusMode(false);
    dismissPomodoro();
    toast('Timer beendet');
  }

  function setMinutes(value) {
    minutes = value;
    custom = '';
    updatePomodoroPrefs({ workMinutes: value });
  }

  function applyCustom() {
    if (custom === '' || custom == null) return;
    const value = Number(custom);
    if (!Number.isFinite(value) || value < 1 || value > 480) {
      toast('Bitte 1 bis 480 Minuten.');
      return;
    }
    minutes = Math.round(value);
    if (presets.includes(minutes)) custom = '';
    updatePomodoroPrefs({ workMinutes: minutes });
  }
</script>

<svelte:window on:pointermove={wake} on:pointerdown={closeLook} on:keydown={wake} />

<div
  class="focus-page"
  class:focus-mode={focusMode}
  class:idle={focusMode && idle}
  role={focusMode ? 'dialog' : undefined}
  aria-modal={focusMode ? 'true' : undefined}
  aria-label={focusMode ? 'Fokusmodus' : undefined}
  bind:this={pageRoot}
>
  {#if focusMode}
    <div class="scene-box">
      {#if scene !== 'none'}{#key scene}<FocusScene {scene} slow={paused} />{/key}{/if}
    </div>
    <div class="focus-tools">
      <button
        class="focus-tool"
        type="button"
        aria-expanded={lookOpen}
        aria-controls="focus-look"
        on:click={() => {
          lookOpen = !lookOpen;
          wake();
        }}
      >
        <Icon name="palette" size={16} /> Ansicht
      </button>
      <button
        class="focus-tool focus-exit"
        type="button"
        on:click={() => setFocusMode(false)}
        use:hint={{ text: 'Fokusmodus beenden', shortcut: 'Esc' }}
      >
        <Icon name="x" size={16} /> <span class="sr-only">Fokusmodus </span>Beenden
      </button>
    </div>
    {#if lookOpen}
      <div class="look-panel" id="focus-look" bind:this={lookPanelEl}><FocusLook {prefs} /></div>
    {/if}
  {/if}
  <header class="focus-head">
    <h1>Fokus</h1>
    <div class="focus-head-actions">
      <button
        class="btn btn-ghost btn-sm"
        type="button"
        on:click={() => (settingsOpen = true)}
        aria-label="Timer anpassen"
        title="Pausen, Ton & Aussehen anpassen"
      >
        <Icon name="settings" size={15} /> Anpassen
      </button>
      <button
        class="btn btn-sm focus-toggle"
        type="button"
        aria-pressed={focusMode}
        on:click={() => setFocusMode(!focusMode)}
        bind:this={focusToggle}
        use:hint={focusMode ? { text: 'Fokusmodus beenden', shortcut: 'Esc' } : { text: 'Vollbild', shortcut: 'F' }}
      >
        <Icon name={focusMode ? 'x' : 'focus'} size={15} /> {focusMode ? 'Beenden' : 'Vollbild'}
      </button>
    </div>
  </header>

  <section class={'timer-card theme-' + (prefs.timerTheme || 'ring')} class:is-break={state && !isWork} class:is-running={running} style={'--part:' + progress / 100} aria-label="Fokus-Timer" tabindex="-1" bind:this={timerCard}>
    <div class="status-row" bind:this={statusEl}>
      <span class="phase">
        <span class="phase-dot" class:live={running} class:break={state && !isWork} aria-hidden="true"></span>
        {label}
      </span>
      {#if round}
        <span class="status-sep" aria-hidden="true">·</span>
        <span class="round mono">{round}</span>
      {/if}
      {#if state && state.completedRounds > 0}
        <span class="status-sep" aria-hidden="true">·</span>
        <span class="rounds mono">{state.completedRounds} {state.completedRounds === 1 ? 'Runde' : 'Runden'}</span>
      {/if}
    </div>

    {#if task}
      <div class="task">
        <Icon name={task.kind === 'exam' ? 'exams' : task.kind === 'session' ? 'plan' : 'homework'} size={15} />
        <span class="task-text">
          <span class="task-title">{task.item.title}</span>
          <span class="task-meta">
            {#if taskModule}{taskModule.code || taskModule.title}{' · '}{/if}{taskMeta(task)}
          </span>
        </span>
        {#if (task.kind === 'homework' && !task.item.done) || (task.kind === 'session' && task.item.status === 'planned')}
          <button class="btn btn-sm" type="button" on:click={finishTask}><Icon name="check" size={14} /> Erledigt</button>
        {/if}
        <button class="task-clear" type="button" aria-label="Aufgabe entfernen" use:hint={{ text: 'Aufgabe entfernen' }} on:click={clearTask}><Icon name="x" size={14} /></button>
      </div>
    {:else if (!state || isWork) && ($openHomework.length || upcomingExams.length || todaySessions.length)}
      <label class="task-pick">
        <span class="sr-only">Woran arbeitest du?</span>
        <select class="select" value="" on:change={pickTask}>
          <option value="">Woran arbeitest du? (optional)</option>
          {#if todaySessions.length}
            <optgroup label="Heute geplant">
              {#each todaySessions as se (se.id)}<option value={'session:' + se.id}>{se.start ? se.start + ' · ' : ''}{se.title || 'Lernzeit'}</option>{/each}
            </optgroup>
          {/if}
          {#if $openHomework.length}
            <optgroup label="Hausaufgaben">
              {#each $openHomework as hw (hw.id)}<option value={`homework:${hw.id}`}>{hw.title}</option>{/each}
            </optgroup>
          {/if}
          {#if upcomingExams.length}
            <optgroup label="Prüfungen">
              {#each upcomingExams as exam (exam.id)}<option value={`exam:${exam.id}`}>{exam.title}</option>{/each}
            </optgroup>
          {/if}
        </select>
      </label>
    {/if}

    <div class="ring-wrap" bind:this={ringWrap}>
      <TimerFace face={prefs.timerTheme || 'ring'} {clock} {progress} isBreak={!!state && !isWork} label="" />
    </div>

    {#if auto}
      <div class="auto-next" role="status">
        <span>{auto.action === 'break' ? 'Pause' : 'Nächste Runde'} startet in wenigen Sekunden.</span>
        <button class="btn btn-sm" type="button" on:click={cancelAutoContinue}>Abbrechen</button>
      </div>
    {/if}

    {#if timerStatus}
      <div class="timer-context">
        <p>{timerStatus}</p>
      </div>
    {/if}

    <div class="controls-slot" bind:this={controlsEl}>
    {#if !state}
      <div class="duration" role="group" aria-label="Dauer wählen">
        {#each presets as preset}
          <button
            class="chip"
            class:is-active={minutes === preset}
            type="button"
            aria-pressed={minutes === preset}
            on:click={() => setMinutes(preset)}
          >
            {preset} Min
          </button>
        {/each}
        <div class="custom">
          <NumberStepper
            bind:value={custom}
            min={1}
            max={480}
            step={1}
            fallback={minutes}
            label="Eigene Dauer in Minuten"
            unit={custom === '' || custom == null ? '' : 'Min'}
            placeholder="Eigene"
            on:change={applyCustom}
          />
        </div>
      </div>
      <button class="btn btn-primary start" type="button" on:click={start}>
        <Icon name="focus" size={18} /> Fokus starten
      </button>
    {:else if isWork && !workDone}
      <div class="actions main-actions">
        <button class="btn btn-primary pause-btn" type="button" on:click={toggle}>
          {paused ? 'Fortsetzen' : 'Pausieren'}
        </button>
        {#if paused}
          <button class="btn btn-ghost end-btn" type="button" on:click={stop}>Beenden</button>
        {/if}
      </div>
    {:else if workDone}
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={() => chooseBreak(recommended)}>
          {recommended === 'long' ? `Lange Pause · ${cycle.longBreakMinutes} Min` : `Kurze Pause · ${cycle.shortBreakMinutes} Min`}
        </button>
        <button class="btn" type="button" on:click={next}>Nächste Runde</button>
        <button class="btn btn-ghost" type="button" on:click={stop}>Beenden</button>
      </div>
      <div class="breaks" role="group" aria-label="Andere Pause wählen">
        {#if recommended === 'long'}
          <button class="chip" type="button" on:click={() => chooseBreak('short')}>
            Stattdessen kurz · {cycle.shortBreakMinutes} Min
          </button>
        {:else}
          <button class="chip" type="button" on:click={() => chooseBreak('long')}>
            Stattdessen lang · {cycle.longBreakMinutes} Min
          </button>
        {/if}
      </div>
    {:else if breakDone}
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={next}>Nächste Runde</button>
        <button class="btn btn-ghost" type="button" on:click={stop}>Beenden</button>
      </div>
      <div class="breaks" role="group" aria-label="Weitere Pause">
        <button class="chip" type="button" on:click={() => chooseBreak('short')}>Kurz · {cycle.shortBreakMinutes} Min</button>
        <button class="chip" type="button" on:click={() => chooseBreak('long')}>Lang · {cycle.longBreakMinutes} Min</button>
      </div>
    {:else}
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={toggle}>
          {paused ? 'Fortsetzen' : 'Pausieren'}
        </button>
        <button class="btn" type="button" on:click={() => skipBreak()}>Pause beenden</button>
        <button class="btn btn-ghost" type="button" on:click={stop}>Beenden</button>
      </div>
    {/if}
    </div>
  </section>

  {#if prefs.showStatistics !== false}
    <PomodoroStats />
  {/if}

  <Modal open={settingsOpen} title="Timer anpassen" on:close={() => (settingsOpen = false)}>
    <FocusSettings showRound={false} />
  </Modal>
</div>

<style>
  .focus-head-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .auto-next {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    padding: 8px 12px;
    border-radius: var(--radius-2);
    background: var(--accent-soft);
    font-size: var(--text-sm);
  }
  .theme-calm {
    position: relative;
    overflow: hidden;
    isolation: isolate;
  }
  .theme-calm::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    /* A flat tint rising with the time via GPU scaleY (zero layout thrash). */
    background: color-mix(in srgb, var(--accent) 9%, transparent);
    transform-origin: bottom;
    transform: scaleY(var(--part, 0));
    transition: transform 1s linear;
  }
  .theme-calm.is-break::before {
    background: color-mix(in srgb, var(--ok) 10%, transparent);
  }
  @media (prefers-reduced-motion: reduce) {
    .theme-calm::before {
      transition: none;
    }
  }
  .focus-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    max-width: 720px;
    margin: 0 auto;
  }
  .focus-head { display:flex; align-items:flex-start; justify-content:space-between; gap:var(--space-4); text-align:left; }
  :global(body.pomodoro-immersive .mobile-head),
  :global(body.pomodoro-immersive .phone-bar),
  :global(body.pomodoro-immersive .dock-wrap),
  :global(body.pomodoro-immersive .dock),
  :global(body.pomodoro-immersive .tabbar),
  :global(body.pomodoro-immersive .fab) { display:none !important; }
  :global(body.pomodoro-immersive #main) { width:100%; max-width:none; height:100dvh; padding:0; }
  :global(body.pomodoro-immersive .toasts), :global(body.pomodoro-immersive .fab-menu), :global(body.pomodoro-immersive .fab-scrim) { display:none !important; }
  :global(body.pomodoro-immersive .scrim) { display:none !important; }
  :global(body.pomodoro-immersive #app-sidebar) { display:none; }

  .focus-toggle { flex:none; }
  /* Phone: a smaller ring so "Fokus starten" sits above the dock without scrolling. */
  :global([data-phone]) .timer-card:is(.theme-ring, .theme-wave, .theme-square) .ring-wrap { width: min(64vw, clamp(170px, 100dvh - 620px, 240px)); }
  :global([data-phone]) .focus-head { flex-direction:row; align-items:center; }
  /* Short phones (iPhone SE): smaller ring and tighter spacing keep "Fokus starten" above the dock. */
  @media (max-height: 700px) {
    :global([data-phone]) .timer-card:is(.theme-ring, .theme-wave, .theme-square) .ring-wrap { width: min(56vw, 132px); }
    :global([data-phone]) .timer-card:not(.focus-mode .timer-card) { gap: var(--space-2); padding: var(--space-3); }
  }
  .focus-mode .focus-head, .focus-mode :global(.pomodoro-stats) { display:none; }
  .focus-mode {
    position:fixed; inset:0; z-index:1000; width:100vw; height:100dvh; max-width:none;
    margin:0;
    padding:
      max(64px, calc(env(safe-area-inset-top, 0px) + 48px))
      max(16px, env(safe-area-inset-right, 0px))
      max(24px, env(safe-area-inset-bottom, 0px))
      max(16px, env(safe-area-inset-left, 0px));
    overflow:auto; overscroll-behavior:contain;
    background:var(--bg); color:var(--ink);
  }
  .focus-mode .timer-card {
    width:min(100%, 860px); min-height:0; margin:auto;
    border:0; border-radius:0; box-shadow:none; background:transparent;
  }
  .focus-mode .timer-card:focus { outline:none; }
  .focus-mode .ring-wrap { width:min(50vh, 460px, 76vw); }
  .focus-mode :is(.theme-digits, .theme-calm, .theme-bar) .ring-wrap { width:min(92vw, 860px); min-height:34vh; }
  .focus-mode .hint { display:none; }
  .scene-box { position:fixed; inset:0; z-index:-1; background:var(--bg); }
  .focus-mode { isolation:isolate; }
  /* One quiet line of text instead of boxes. */
  .focus-mode .task { justify-content:center; width:auto; max-width:min(100%, 560px); border-color:transparent; background:transparent; }
  .focus-mode .round, .focus-mode .rounds { color:var(--ink-2); }
  .focus-mode .phase, .focus-mode .task-meta { color:var(--ink-2); }
  .focus-mode :global(.clock-label) { color:var(--ink-2); }
  .focus-mode .timer-card.theme-calm { position:static; overflow:visible; isolation:auto; }
  .focus-mode .timer-card.theme-calm::before { position:fixed; }
  .focus-tools {
    position:fixed; z-index:1005;
    top:max(16px, env(safe-area-inset-top, 0px));
    right:max(16px, env(safe-area-inset-right, 0px));
    display:flex; gap:8px;
  }
  .focus-tool {
    display:inline-flex; align-items:center; gap:6px;
    min-height:40px; padding:var(--space-2) var(--space-3);
    border:0; border-radius:var(--radius-2);
    background:color-mix(in srgb, var(--ink) 7%, transparent); color:var(--ink-2);
    backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
    font:inherit; font-size:var(--text-sm); cursor:pointer;
    transition:background-color var(--motion), color var(--motion), transform 90ms var(--ease-out);
  }
  .focus-tool:active { transform:scale(0.97); }
  .focus-tool:focus-visible, .focus-tool[aria-expanded='true'] { background:color-mix(in srgb, var(--ink) 13%, transparent); color:var(--ink); }
  @media (hover: hover) and (pointer: fine) {
    .focus-tool:hover { background:color-mix(in srgb, var(--ink) 13%, transparent); color:var(--ink); }
  }
  .look-panel {
    position:fixed; z-index:1005;
    top:calc(max(16px, env(safe-area-inset-top, 0px)) + 50px);
    right:max(16px, env(safe-area-inset-right, 0px));
    width:min(360px, calc(100vw - 32px)); max-height:calc(100dvh - 90px);
    padding:4px 16px 8px; overflow:auto; overscroll-behavior:contain;
    border:1px solid var(--glass-border);
    border-radius:var(--radius-outer);
    background:var(--glass-surface);
    backdrop-filter:var(--glass-blur); -webkit-backdrop-filter:var(--glass-blur);
    box-shadow:var(--glass-highlight), var(--glass-shadow);
    transform-origin:top right;
  }
  @media (prefers-reduced-transparency: reduce) {
    .focus-tool { background:var(--surface-2); backdrop-filter:none; -webkit-backdrop-filter:none; }
    .look-panel { background:var(--surface); backdrop-filter:none; -webkit-backdrop-filter:none; }
  }
  .look-panel :global(.pick:first-child) { border-top:0; }
  .focus-tools, .focus-mode .actions, .focus-mode .timer-context, .focus-mode .status-row, .focus-mode .task-pick { transition:opacity 600ms var(--ease-out); }
  .idle { cursor:none; }
  .idle .focus-tools:not(:focus-within), .idle .actions:not(:focus-within), .idle .timer-context, .idle .status-row, .idle .task-pick:not(:focus-within) { opacity:0; }
  @media (pointer: coarse) {
    .idle .focus-tools, .idle .actions, .idle .timer-context, .idle .status-row, .idle .task-pick { opacity:1; }
  }

  h1 {
    font-family: var(--font-display);
  }
  .timer-card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-5);
    padding: clamp(var(--space-5), 4.5vw, var(--space-7));
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-shadow);
    font-variant-numeric: tabular-nums;
  }
  .task {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: min(100%, 420px);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface-soft);
    color: var(--ink-3);
    text-align: left;
  }
  .task-text {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }
  .task-title {
    overflow: hidden;
    color: var(--ink);
    font-size: var(--text-sm);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .task-meta {
    font-size: var(--text-xs);
  }
  .task-clear {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    transition: background-color var(--motion-quick), color var(--motion-quick), transform 100ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .task-clear:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .task-clear:active {
    transform: scale(0.95);
  }
  .task-pick {
    width: min(100%, 420px);
  }
  .task-pick .select {
    width: 100%;
  }
  .status-row {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: var(--text-xs);
    color: var(--ink-3);
    letter-spacing: 0.01em;
  }
  .phase {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-weight: 500;
    color: var(--ink-2);
  }
  .phase-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--rule-strong);
    transition: background-color var(--motion-quick);
  }
  .phase-dot.live {
    background: var(--accent);
  }
  .phase-dot.break {
    background: var(--ok);
  }
  .status-sep {
    color: var(--rule-strong);
    user-select: none;
  }
  .round,
  .rounds {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--ink-3);
    letter-spacing: 0;
  }
  /* The ring gives way on short screens, so the start button stays in view
     on a 768 px laptop without scrolling. */
  .ring-wrap {
    position: relative;
    width: min(76vw, clamp(200px, 100dvh - 480px, 310px));
    aspect-ratio: 1;
  }
  .theme-digits .ring-wrap,
  .theme-calm .ring-wrap,
  .theme-bar .ring-wrap {
    display: grid;
    align-items: center;
    width: min(100%, 520px);
    aspect-ratio: auto;
    min-height: 190px;
  }
  .controls-slot {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
  }
  .duration {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
  }
  .duration .chip {
    min-height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-2);
  }
  .custom {
    display: flex;
    align-items: center;
    margin-left: var(--space-1);
  }
  .start {
    min-width: 196px;
    min-height: 44px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
  }
  .main-actions {
    align-items: center;
  }
  .pause-btn {
    min-width: 164px;
    min-height: 44px;
  }
  .end-btn {
    min-height: 44px;
  }
  .breaks {
    display: flex;
    gap: var(--space-2);
  }
  .timer-context { max-width:48ch; text-align:center; }
  .timer-context p { color:var(--ink-2); font-size:var(--text-sm); }
  @media (max-width: 600px) {
    .focus-head { align-items:flex-start; flex-direction:column; }
    .timer-card { padding:var(--space-4); }
    .breaks { flex-wrap:wrap; justify-content:center; }
  }
  @media (max-height: 620px) {
    .focus-mode {
      padding-top: max(56px, calc(env(safe-area-inset-top, 0px) + 40px));
    }
    .focus-mode .ring-wrap { width: min(40vh, 300px, 64vw); }
    .focus-mode .timer-card { gap: var(--space-3); }
  }
  /* Phone touch-target floor (declared after base rules so cascade order wins). */
  :global([data-phone]) .duration .chip {
    min-height: 44px;
  }
  :global([data-phone]) .task-clear {
    width: 44px;
    height: 44px;
  }
  :global([data-phone]) .focus-tool {
    min-height: 44px;
  }
</style>
