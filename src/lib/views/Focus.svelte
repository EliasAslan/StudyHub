<script>
  import { onMount, tick } from 'svelte';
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
    notificationStatus,
    requestNotificationPermission,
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
  import NumberStepper from '../components/NumberStepper.svelte';
  import PomodoroStats from '../components/PomodoroStats.svelte';
  import { hint } from '../actions/hint.js';

  const presets = [15, 25, 45];

  let state = null;
  let prefs = { sound: true, notificationsAsked: false };
  let minutes = POMODORO_DEFAULTS.workMinutes;
  let custom = '';
  let engineTick = 0;
  let now = Date.now();
  let focusMode = false;
  let pageRoot = null;
  let timerCard = null;
  let focusToggle = null;
  let previousOverflow = '';
  let auto = null;
  const THEMES = [
    { id: 'ring', label: 'Ring' },
    { id: 'digits', label: 'Grosse Ziffern' },
    { id: 'calm', label: 'Ruhige Fläche' },
  ];
  const LENGTH_CHOICES = {
    workMinutes: [15, 20, 25, 30, 40, 45, 50, 60, 90],
    shortBreakMinutes: [3, 5, 7, 10, 15],
    longBreakMinutes: [10, 15, 20, 25, 30, 45],
  };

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
    .filter((s) => s.date === todayKey() && s.status === 'planned')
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
    const unsubscribe = subscribePomodoro((detail) => {
      state = detail.state;
      prefs = detail.prefs;
      auto = detail.auto || null;
      if (detail.reason === 'tick') engineTick += 1;
    });
    const onFullscreen = () => {
      // Leaving fullscreen (Esc or the browser UI) must also leave focus mode.
      if (!document.fullscreenElement && focusMode) setFocusMode(false);
    };
    const onKeydown = (event) => {
      if (event.key === 'Escape' && focusMode) {
        event.preventDefault();
        setFocusMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    window.addEventListener('keydown', onKeydown);
    return () => {
      unsubscribe();
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('keydown', onKeydown);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      document.body.classList.remove('pomodoro-immersive');
      document.body.style.overflow = previousOverflow;
    };
  });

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
  $: notification = prefs && typeof window !== 'undefined' && 'Notification' in window ? notificationStatus() : 'unsupported';
  $: remainingPercent = Math.max(0, Math.ceil(remainingMs(state, now) / 60000));
  $: timerStatus = !state ? 'Wähle eine Dauer und starte deine erste Runde.' : paused ? 'Pausiert. Setze fort, wenn du bereit bist.' : workDone ? 'Runde geschafft. Gönn dir eine Pause.' : breakDone ? 'Pause vorbei. Starte die nächste Runde.' : isWork ? 'Eine Sache. Ein Timer. Kein Multitasking.' : 'Kurz weg vom Bildschirm. Du kommst zurück.';

  const RADIUS = 108;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  async function setFocusMode(enabled) {
    if (enabled === focusMode) return;
    focusMode = enabled;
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

  const LENGTH_ROWS = [
    { key: 'workMinutes', text: 'Fokusrunde' },
    { key: 'shortBreakMinutes', text: 'Kurze Pause' },
    { key: 'longBreakMinutes', text: 'Lange Pause' },
  ];

  function lengthOptions(key, current) {
    return [...new Set([...LENGTH_CHOICES[key], current])].sort((a, b) => a - b);
  }

  function setLength(key, value) {
    if (key === 'workMinutes') minutes = value;
    updatePomodoroPrefs({ [key]: value });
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
    updatePomodoroPrefs({ workMinutes: minutes });
  }

  async function askNotifications() {
    const result = await requestNotificationPermission();
    prefs = getPomodoroPrefs();
    if (result === 'granted') toast('Benachrichtigungen aktiv');
    else if (result === 'denied') toast('Benachrichtigungen blockiert');
  }
</script>

<div class="focus-page" class:focus-mode={focusMode} bind:this={pageRoot}>
  {#if focusMode}
    <button
      class="focus-exit"
      type="button"
      on:click={() => setFocusMode(false)}
      use:hint={{ text: 'Fokusmodus beenden', shortcut: 'Esc' }}
      aria-label="Fokusmodus beenden"
    >
      <Icon name="x" size={16} /> Beenden
    </button>
  {/if}
  <header class="focus-head">
    <div>
      <h1>Fokus</h1>
      <p class="focus-intro">Arbeite in klaren Intervallen. Pausen und dein Verlauf bleiben automatisch gespeichert.</p>
    </div>
    <button
      class="btn focus-toggle"
      type="button"
      aria-pressed={focusMode}
      on:click={() => setFocusMode(!focusMode)}
      bind:this={focusToggle}
      use:hint={focusMode ? { text: 'Fokusmodus beenden', shortcut: 'Esc' } : { text: 'Fokusmodus starten' }}
    >
      <Icon name={focusMode ? 'x' : 'focus'} size={16} /> {focusMode ? 'Ansicht verlassen' : 'Vollbild'}
    </button>
  </header>

  <section class={'timer-card theme-' + (prefs.timerTheme || 'ring')} class:is-break={state && !isWork} style={'--fill:' + progress + '%'} aria-label="Fokus-Timer" tabindex="-1" bind:this={timerCard}>
    <div class="status-row">
      <span class="phase">{label}</span>
      {#if round}<span class="round mono">{round}</span>{/if}
      {#if state && state.completedRounds > 0}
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

    <div class="ring-wrap">
      <svg class="ring" viewBox="0 0 240 240" aria-hidden="true">
        <circle class="ring-track" cx="120" cy="120" r={RADIUS} />
        <circle
          class="ring-progress"
          cx="120"
          cy="120"
          r={RADIUS}
          stroke-dasharray={CIRCUMFERENCE}
          stroke-dashoffset={CIRCUMFERENCE * (1 - progress / 100)}
        />
      </svg>
      <div class="clock-wrap">
        <span class="clock mono" role="timer" aria-live="off" aria-label={`${clock} verbleibend`}>{clock}</span>
        <span class="clock-label">{state && !isWork ? 'Pause' : 'Fokus'}</span>
      </div>
    </div>

    {#if auto}
      <div class="auto-next" role="status">
        <span>{auto.action === 'break' ? 'Pause' : 'Nächste Runde'} startet in wenigen Sekunden.</span>
        <button class="btn btn-sm" type="button" on:click={cancelAutoContinue}>Abbrechen</button>
      </div>
    {/if}

    {#if state}
      <div class="timer-context">
        <p>{timerStatus}</p>
        <span class="remaining-label">{remainingPercent} Min verbleibend</span>
      </div>
    {/if}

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
            placeholder="Min"
            on:change={applyCustom}
          />
        </div>
      </div>
      <button class="btn btn-primary start" type="button" on:click={start}>
        <Icon name="focus" size={18} /> Fokus starten
      </button>
      <p class="hint">Deine Zeit bleibt gespeichert, auch wenn du zu einer anderen Seite wechselst.</p>
    {:else if isWork && !workDone}
      <div class="actions main-actions">
        <button class="btn btn-primary pause-btn" type="button" on:click={toggle}>
          {paused ? 'Fortsetzen' : 'Pausieren'}
        </button>
        <button class="btn btn-ghost end-btn" class:visible={paused} type="button" on:click={stop} tabindex={paused ? 0 : -1} aria-hidden={!paused}>Beenden</button>
      </div>
      <p class="hint">{paused ? 'Pausiert' : 'Läuft'}</p>
    {:else if workDone}
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={() => chooseBreak(recommended)}>
          {recommended === 'long' ? `Lange Pause · ${cycle.longBreakMinutes} Min` : `Kurze Pause · ${cycle.shortBreakMinutes} Min`}
        </button>
        <button class="btn" type="button" on:click={next}>Nächste Runde</button>
        <button class="btn btn-ghost" type="button" on:click={stop}>Beenden</button>
      </div>
      <div class="breaks" role="group" aria-label="Andere Pause wählen">
        <button class="chip" class:is-active={recommended === 'short'} type="button" on:click={() => chooseBreak('short')}>
          Kurz · {cycle.shortBreakMinutes} Min
        </button>
        <button class="chip" class:is-active={recommended === 'long'} type="button" on:click={() => chooseBreak('long')}>
          Lang · {cycle.longBreakMinutes} Min
        </button>
      </div>
      <p class="hint">Fokus beendet</p>
    {:else if breakDone}
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={next}>Nächste Runde</button>
        <button class="btn btn-ghost" type="button" on:click={stop}>Beenden</button>
      </div>
      <div class="breaks" role="group" aria-label="Weitere Pause">
        <button class="chip" type="button" on:click={() => chooseBreak('short')}>Kurz · {cycle.shortBreakMinutes} Min</button>
        <button class="chip" type="button" on:click={() => chooseBreak('long')}>Lang · {cycle.longBreakMinutes} Min</button>
      </div>
      <p class="hint">Pause vorbei.</p>
    {:else}
      <div class="actions">
        <button class="btn btn-primary" type="button" on:click={toggle}>
          {paused ? 'Fortsetzen' : 'Pausieren'}
        </button>
        <button class="btn" type="button" on:click={() => skipBreak()}>Pause beenden</button>
        <button class="btn btn-ghost" type="button" on:click={stop}>Beenden</button>
      </div>
      <p class="hint">{paused ? 'Pause · Pausiert' : 'Pause · Läuft'}</p>
    {/if}
  </section>

  {#if prefs.showStatistics !== false}
    <PomodoroStats />
  {/if}

  <section class="prefs card" aria-labelledby="prefs-title">
    <div class="prefs-head">
      <div><h2 id="prefs-title">Timer-Einstellungen</h2></div>
      <p class="prefs-subtitle">Passe den Klang, Hinweise und deinen Lernverlauf an.</p>
    </div>
    <label class="pref-row check-row">
      <input
        type="checkbox"
        checked={prefs.sound}
        on:change={(e) => updatePomodoroPrefs({ sound: e.target.checked })}
      />
      <span>Ton am Ende</span>
    </label>
    <div class="pref-row">
      <span class="pref-label">Benachrichtigungen</span>
      {#if notification === 'granted'}
        <span class="badge">aktiv</span>
      {:else if notification === 'denied'}
        <span class="badge">blockiert</span>
      {:else if notification === 'unsupported'}
        <span class="badge">nicht verfügbar</span>
      {:else}
        <button class="btn btn-sm" type="button" on:click={askNotifications}>Erlauben</button>
      {/if}
    </div>
    <label class="pref-row check-row">
      <input
        type="checkbox"
        checked={prefs.autoStartBreak === true}
        on:change={(e) => updatePomodoroPrefs({ autoStartBreak: e.target.checked })}
      />
      <span>Pause automatisch starten</span>
    </label>
    <label class="pref-row check-row">
      <input
        type="checkbox"
        checked={prefs.autoStartWork === true}
        on:change={(e) => updatePomodoroPrefs({ autoStartWork: e.target.checked })}
      />
      <span>Nach der Pause automatisch weiter</span>
    </label>
    {#each LENGTH_ROWS as row (row.key)}
      <div class="pref-row">
        <label class="pref-label" for={'len-' + row.key}>{row.text}</label>
        <select id={'len-' + row.key} class="select pref-select" value={cycle[row.key]} on:change={(e) => setLength(row.key, Number(e.target.value))}>
          {#each lengthOptions(row.key, cycle[row.key]) as m}
            <option value={m}>{m} Min</option>
          {/each}
        </select>
      </div>
    {/each}
    <div class="pref-row">
      <span class="pref-label" id="theme-label">Ansicht</span>
      <div class="theme-pick" role="radiogroup" aria-labelledby="theme-label">
        {#each THEMES as t (t.id)}
          <button class="chip" type="button" role="radio" aria-checked={(prefs.timerTheme || 'ring') === t.id} on:click={() => updatePomodoroPrefs({ timerTheme: t.id })}>{t.label}</button>
        {/each}
      </div>
    </div>
    <label class="pref-row check-row">
      <input
        type="checkbox"
        checked={prefs.showStatistics !== false}
        on:change={(e) => updatePomodoroPrefs({ showStatistics: e.target.checked })}
      />
      <span>Verlauf anzeigen</span>
    </label>
    <div class="pref-row">
      <label class="pref-label" for="long-break-every">Lange Pause nach</label>
      <select
        id="long-break-every"
        class="select pref-select"
        value={prefs.longBreakEvery || 4}
        on:change={(e) => updatePomodoroPrefs({ longBreakEvery: Number(e.target.value) })}
      >
        {#each [2, 3, 4, 5, 6] as rounds}
          <option value={rounds}>{rounds} Runden</option>
        {/each}
      </select>
    </div>
  </section>
</div>

<style>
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
  .theme-pick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .theme-pick .chip[aria-checked='true'] {
    background: var(--accent);
    color: var(--accent-ink);
    border-color: transparent;
  }
  /* Timer looks. "ring" is the default markup. */
  .theme-digits .ring,
  .theme-calm .ring {
    display: none;
  }
  .theme-digits .ring-wrap,
  .theme-calm .ring-wrap {
    aspect-ratio: auto;
    min-height: 190px;
  }
  .theme-digits .clock {
    font-size: clamp(4rem, 14vw, 7.5rem);
    letter-spacing: -0.03em;
  }
  /* Digits had no sense of progress: a hairline under them fills up. */
  .theme-digits .ring-wrap::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: -6px;
    width: min(260px, 70%);
    height: 3px;
    border-radius: 2px;
    background: linear-gradient(to right, var(--accent) var(--fill, 0%), var(--surface-2) var(--fill, 0%));
    transform: translateX(-50%);
  }
  .theme-digits.is-break .ring-wrap::after {
    background: linear-gradient(to right, var(--ok) var(--fill, 0%), var(--surface-2) var(--fill, 0%));
  }
  .theme-calm {
    position: relative;
    overflow: hidden;
    isolation: isolate;
  }
  .theme-calm::before {
    content: '';
    position: absolute;
    inset: auto 0 0 0;
    height: var(--fill, 0%);
    z-index: -1;
    /* A flat tint rising with the time, no gradient. */
    background: color-mix(in srgb, var(--accent) 11%, transparent);
    transition: height 1s linear;
  }
  .theme-calm.is-break::before {
    background: color-mix(in srgb, var(--ok) 11%, transparent);
  }
  .theme-calm .clock {
    font-size: clamp(3.5rem, 12vw, 6.5rem);
    font-weight: 300;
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
  :global(body.pomodoro-immersive .dock),
  :global(body.pomodoro-immersive .tabbar),
  :global(body.pomodoro-immersive .fab) { display:none !important; }
  :global(body.pomodoro-immersive #main) { width:100%; max-width:none; height:100dvh; padding:0; }
  :global(body.pomodoro-immersive .toasts), :global(body.pomodoro-immersive .fab-menu), :global(body.pomodoro-immersive .fab-scrim) { display:none !important; }
  :global(body.pomodoro-immersive .scrim) { display:none !important; }
  :global(body.pomodoro-immersive #app-sidebar) { display:none; }

  .focus-intro { margin-top:var(--space-2); max-width:52ch; color:var(--ink-2); font-size:var(--text-sm); }
  .focus-toggle { flex:none; }
  /* Phone: the title and an icon-sized Vollbild button share one line. */
  :global([data-phone]) .focus-intro { display:none; }
  /* Phone: a smaller ring so "Fokus starten" sits above the dock without scrolling. */
  :global([data-phone]) .timer-card:not(.theme-calm) .ring-wrap { width: min(64vw, clamp(170px, 100dvh - 620px, 240px)); }
  :global([data-phone]) .timer-card:not(.theme-calm):not(.theme-digits) .clock { font-size: clamp(2.4rem, 11vw, 3.2rem); }
  :global([data-phone]) .focus-head { flex-direction:row; align-items:center; }
  /* Short phones (iPhone SE): smaller ring and tighter spacing keep "Fokus starten" above the dock. */
  @media (max-height: 700px) {
    :global([data-phone]) .timer-card:not(.theme-calm) .ring-wrap { width: min(56vw, 132px); }
    :global([data-phone]) .timer-card:not(.theme-calm):not(.theme-digits) .clock { font-size: 2.1rem; }
    :global([data-phone]) .timer-card:not(.focus-mode .timer-card) { gap: var(--space-2); padding: var(--space-3); }
    :global([data-phone]) .duration .chip { min-height: 34px; }
  }
  .focus-mode .focus-head, .focus-mode .prefs, .focus-mode :global(.pomodoro-stats) { display:none; }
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
  .focus-mode .ring-wrap { width:min(44vh, 400px, 72vw); }
  .focus-mode .clock { font-size:clamp(3.5rem, 10vw, 7rem); }
  .focus-mode .hint, .focus-mode .remaining-label { display:none; }
  .focus-exit {
    position:fixed;
    top:max(16px, env(safe-area-inset-top, 0px));
    right:max(16px, env(safe-area-inset-right, 0px));
    z-index:1005;
    display:inline-flex; align-items:center; gap:6px;
    min-height:40px; padding:var(--space-2) var(--space-3);
    border:1px solid var(--rule); border-radius:var(--radius-2);
    background:var(--surface); color:var(--ink-2);
    box-shadow:var(--shadow-1);
    opacity:.7;
    transition:opacity var(--motion), background var(--motion), color var(--motion);
  }
  .focus-exit:hover, .focus-exit:focus-visible { opacity:1; color:var(--ink); background:var(--surface-2); }
  @media (pointer: coarse) { .focus-exit { opacity:1; } }

  h1 {
    font-family: var(--font-display);
  }
  .timer-card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    padding: clamp(var(--space-5), 4vw, var(--space-6));
    border: 1px solid var(--rule);
    border-radius: var(--radius-large);
    background: var(--surface);
    box-shadow: var(--card-elevated);
  }
  .task {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: min(100%, 460px);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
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
    font-weight: 600;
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
  }
  .task-clear:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .task-pick {
    width: min(100%, 460px);
  }
  .task-pick .select {
    width: 100%;
  }
  .status-row {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .phase {
    font-weight: 500;
    color: var(--accent-strong);
  }
  .round,
  .rounds {
    padding: 4px var(--space-3);
    border-radius: var(--radius-2);
    background: var(--surface-2);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--ink-2);
    letter-spacing: 0;
  }
  .round {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  /* The ring gives way on short screens, so the start button stays in view
     on a 768 px laptop without scrolling. */
  .ring-wrap {
    position: relative;
    width: min(78vw, clamp(200px, 100dvh - 480px, 320px));
    aspect-ratio: 1;
  }
  .ring {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  .ring-track {
    fill: none;
    stroke: color-mix(in srgb, var(--ink) 10%, transparent);
    stroke-width: 5;
  }
  .ring-progress {
    fill: none;
    stroke: var(--accent);
    stroke-width: 5;
    stroke-linecap: round;
    transition: stroke-dashoffset 900ms var(--ease-out);
  }
  .clock-wrap {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
  }
  .clock {
    font-family: var(--font-mono);
    font-size: clamp(2.6rem, 9vw, 3.6rem);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .clock-label {
    margin-top: 6px;
    font-size: var(--text-xs);
    font-weight: 500;
    letter-spacing: 0.01em;
    color: var(--ink-3);
  }
  .duration {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-3);
    background: var(--surface-soft);
  }
  .duration .chip {
    min-height: 40px;
    padding: 0 14px;
    border-radius: 8px;
  }
  .custom {
    display: flex;
    align-items: center;
    margin-left: var(--space-1);
  }
  .start {
    min-width: 200px;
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
    min-width: 160px;
    transition: transform var(--motion), background var(--motion);
  }
  .pause-btn:active {
    transform: scale(0.97);
  }
  /* "Beenden" only appears while paused — it slides in next to the pause button. */
  .end-btn {
    max-width: 0;
    min-width: 0;
    padding-inline: 0;
    border-color: transparent;
    opacity: 0;
    transform: translateX(-8px);
    overflow: hidden;
    pointer-events: none;
    transition:
      max-width var(--motion),
      min-width var(--motion),
      padding var(--motion),
      opacity var(--motion),
      transform var(--motion);
  }
  .end-btn.visible {
    max-width: 140px;
    min-width: 96px;
    padding-inline: var(--space-4);
    border-color: var(--rule);
    opacity: 1;
    transform: translateX(0);
    pointer-events: auto;
  }
  .breaks {
    display: flex;
    gap: var(--space-2);
  }
  .hint {
    max-width: 44ch;
    font-size: var(--text-xs);
    color: var(--ink-3);
    text-align: center;
  }
  .timer-context { max-width:48ch; text-align:center; }
  .timer-context p { color:var(--ink-2); font-size:var(--text-sm); }
  .remaining-label { display:inline-block; margin-top:var(--space-1); color:var(--ink-3); font-size:var(--text-xs); font-variant-numeric:tabular-nums; }

  .prefs {
    padding: var(--space-5);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .prefs-head { display:flex; flex-direction:column; gap:var(--space-1); margin-bottom:var(--space-2); }
  .prefs-subtitle { color:var(--ink-3); font-size:var(--text-xs); }
  .prefs :global(.badge[title]) { cursor:help; text-decoration:underline dotted; text-underline-offset:3px; }
  .prefs-head h2 {
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
    margin-bottom: var(--space-1);
  }
  .pref-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 40px;
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--surface-soft);
    font-size: var(--text-sm);
  }
  .pref-row:hover {
    background: var(--surface-tint);
  }
  .pref-select {
    width: auto;
    min-width: 120px;
    min-height: 32px;
    font-size: var(--text-sm);
  }
  .check-row {
    justify-content: flex-start;
    gap: var(--space-2);
    cursor: pointer;
  }
  .pref-row input[type='checkbox'] {
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    appearance: none;
    cursor: pointer;
    transition: background var(--motion), border-color var(--motion);
  }
  .pref-row input[type='checkbox']::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-3);
    transition: transform var(--motion), background var(--motion);
  }
  .pref-row input[type='checkbox']:checked {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .pref-row input[type='checkbox']:checked::before {
    background: var(--accent);
    transform: translateX(14px);
  }
  .pref-row input[type='checkbox']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .pref-row input[type='checkbox'],
    .pref-row input[type='checkbox']::before {
      transition: none;
    }
  }
  .pref-label {
    flex: 1;
  }
  @media (max-width: 600px) {
    .focus-head { align-items:flex-start; flex-direction:column; }
    .timer-card { padding:var(--space-4); }
    .breaks { flex-wrap:wrap; justify-content:center; }
  }
  @media (max-height: 620px) {
    .focus-mode {
      padding-top: max(56px, calc(env(safe-area-inset-top, 0px) + 40px));
    }
    .focus-mode .ring-wrap { width: min(36vh, 300px, 64vw); }
    .focus-mode .clock { font-size: clamp(2.8rem, 8vw, 5rem); }
    .focus-mode .timer-card { gap: var(--space-3); }
  }
  @media (prefers-reduced-motion: reduce) {
    .ring-progress {
      transition: none;
    }
  }
</style>
