<script>
  /**
   * Unified Homework create/edit dialog — Paper Index Card language across
   * mobile and desktop (borderless title + live subject ink bar, direct-tap
   * inline mini-calendar, subject-dot pills, hairline disclosure, crisp footer).
   */
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { appState, moduleColors, createHomework, updateHomework, deleteHomework, restoreEntity } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, addDays, formatDate } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { RECURRENCE_OPTIONS, recurrenceFromValue, recurrenceValue } from '../data/recurrence.js';
  import { formatMinutes, nextLessonDateForModule } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import { hapticTap } from '../services/vfx.js';
  import { trayReveal, stampPop } from '../services/motion.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';
  import SmartInput from './SmartInput.svelte';
  import Icon from './Icon.svelte';
  import ItemNotes from './ItemNotes.svelte';
  import { navigate } from '../router.js';

  export let open = false;
  export let homework = null;
  export let initialDate = '';
  export let initialModuleId = '';
  /** For a new item: a title typed elsewhere (calendar quick add). */
  export let initialTitle = '';
  export let lockModule = false;

  const dispatch = createEventDispatcher();
  const uid = `hw-dlg-${Math.random().toString(36).slice(2, 7)}`;
  const ESTIMATES = [15, 30, 45, 60, 90];

  let wasOpen = false;
  let titleInput;
  let title = '';
  let dueDate = '';
  let noDueDate = false;
  let moduleId = '';
  let recurrence = 'none';
  let estimate = '';
  let important = false;
  let done = false;
  let steps = [];
  let newStep = '';
  let calOpen = false;
  let moreOpen = false;

  let dateTouched = false;
  let moduleTouched = false;
  let estimateTouched = false;
  let importantTouched = false;
  let smartOverrides = {};
  let stopPop = null;

  function revealTray(node) {
    const stop = trayReveal(node, { y: 6, scale: 0.97, duration: 0.22 });
    return { destroy: () => stop() };
  }

  function popEl(el) {
    stopPop?.();
    stopPop = stampPop(el, { from: 0.9, peak: 1.06 });
  }

  onDestroy(() => {
    stopPop?.();
  });

  $: modules = $appState.modules || [];
  $: dayNow = new Date($clockNow);
  $: today = todayKey(dayNow);
  $: tomorrow = addDays(today, 1);

  function init() {
    smartOverrides = {};
    newStep = '';
    calOpen = false;
    if (homework) {
      title = homework.title || '';
      dueDate = homework.dueDate || '';
      noDueDate = !homework.dueDate;
      moduleId = homework.moduleId || '';
      recurrence = recurrenceValue(homework.recurrence);
      estimate = homework.estimateMinutes ? String(homework.estimateMinutes) : '';
      important = Boolean(homework.important);
      done = Boolean(homework.done);
      steps = (homework.subtasks || []).map((s) => ({ ...s }));
      moreOpen = Boolean(recurrence !== 'none' || steps.length);
      dateTouched = true;
      moduleTouched = true;
      estimateTouched = true;
      importantTouched = true;
    } else {
      title = initialTitle || '';
      dueDate = initialDate || defaultDueDate();
      noDueDate = false;
      moduleId = initialModuleId || '';
      recurrence = 'none';
      estimate = '';
      important = false;
      done = false;
      steps = [];
      moreOpen = false;
      dateTouched = false;
      moduleTouched = Boolean(initialModuleId || lockModule);
      estimateTouched = false;
      importantTouched = false;
    }
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    init();
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  $: parsed = !homework
    ? parseCapture(title, $appState, dayNow, {
        allow: {
          date: !dateTouched && !noDueDate,
          time: false,
          module: !moduleTouched,
          estimate: !estimateTouched,
          important: !importantTouched,
        },
        overrides: smartOverrides,
      })
    : null;

  $: shownDue = noDueDate ? '' : (!dateTouched && parsed?.dueDate) || dueDate;
  $: shownModule = (!moduleTouched && parsed?.moduleId) || moduleId || '';
  $: activeModule = shownModule ? modules.find((m) => m.id === shownModule) : null;
  $: activeAccent = activeModule ? $moduleColors.get(activeModule.id) || 'var(--accent)' : 'var(--accent)';
  $: nextLesson = shownModule ? nextLessonDateForModule($appState, shownModule, today) : null;
  $: shownEstimate = estimate !== '' ? Number(estimate) : (!estimateTouched && parsed?.estimateMinutes) || 0;
  $: effectiveImportant = (!homework && !importantTouched && parsed?.important) ? true : important;
  $: moreCount = (recurrence !== 'none' ? 1 : 0) + (steps.length ? 1 : 0);

  function shortDateLabel(key) {
    if (!key) return 'Ohne Datum';
    if (key === today) return 'Heute';
    if (key === tomorrow) return 'Morgen';
    return formatDate(key, 'short');
  }

  function defaultDueDate() {
    const d = new Date();
    const day = d.getDay();
    const skip = day === 5 ? 3 : day === 6 ? 2 : 1;
    return addDays(todayKey(d), skip);
  }

  function pickDate(key) {
    hapticTap(6);
    if (!key) {
      noDueDate = true;
      dueDate = '';
    } else {
      noDueDate = false;
      dueDate = key;
    }
    dateTouched = true;
    calOpen = false;
  }

  function toggleModule(id) {
    hapticTap(6);
    moduleId = shownModule === id ? '' : id;
    moduleTouched = true;
  }

  function addStep() {
    const text = newStep.trim();
    if (!text) return;
    steps = [...steps, { id: `st-${Date.now().toString(36)}-${steps.length}`, text, done: false }];
    newStep = '';
  }

  function removeStep(id) {
    steps = steps.filter((s) => s.id !== id);
  }

  function close() {
    open = false;
    dispatch('close');
  }

  function save(keepOpen = false) {
    const finalTitle = (!homework && parsed ? parsed.title : title.trim()) || title.trim();
    if (!finalTitle) return;

    const finalDue = noDueDate ? '' : shownDue;
    const finalModuleId = shownModule || null;
    const estNum = Number(estimate);
    const finalEst = estimate !== '' && Number.isFinite(estNum) && estNum > 0
      ? Math.round(estNum)
      : (!homework && !estimateTouched && parsed?.estimateMinutes) ? parsed.estimateMinutes : null;
    const finalImportant = (!homework && !importantTouched && parsed?.important) ? true : important;
    const cleanedSteps = steps.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text);

    const payload = {
      title: finalTitle,
      dueDate: finalDue,
      moduleId: finalModuleId,
      recurrence: recurrenceFromValue(recurrence),
      estimateMinutes: finalEst,
      important: finalImportant,
      subtasks: cleanedSteps,
    };

    const saved = homework
      ? updateHomework(homework.id, { ...payload, done })
      : createHomework(payload);

    toast(homework ? 'Hausaufgabe gespeichert' : 'Hausaufgabe erfasst');
    dispatch('saved', saved);
    if (keepOpen && !homework) {
      title = '';
      smartOverrides = {};
      dateTouched = false;
      dueDate = defaultDueDate();
      noDueDate = false;
      calOpen = false;
      estimate = '';
      estimateTouched = false;
      important = false;
      importantTouched = false;
      steps = [];
      newStep = '';
      recurrence = 'none';
      moduleTouched = Boolean(finalModuleId);
      moduleId = finalModuleId || '';
      tick().then(() => titleInput?.focus?.());
      return;
    }
    open = false;
    dispatch('close');
  }

  function remove() {
    if (!homework) return;
    const snapshot = { ...homework };
    deleteHomework(homework.id);
    open = false;
    dispatch('deleted', snapshot);
    dispatch('close');
    toast('Hausaufgabe gelöscht', {
      action: { label: 'Rückgängig', fn: () => restoreEntity('homework', snapshot) },
    });
  }

  function openNote(path) {
    if (!title.trim()) return;
    save();
    navigate(path);
  }
</script>

<Modal {open} title={homework ? 'Hausaufgabe' : 'Neue Hausaufgabe'} on:close={close}>
  <form class="paper-form" style:--comp-accent={activeAccent} id={uid} on:submit|preventDefault={() => save(false)}>
    <!-- Paper Index Card Header -->
    <div class="card-canvas">
      <span class="ink-bar" aria-hidden="true"></span>
      <div class="canvas-fields">
        <div class="title-wrap">
          <SmartInput
            bind:this={titleInput}
            ariaLabel="Titel der Hausaufgabe"
            autofocus
            bind:value={title}
            bind:overrides={smartOverrides}
            tokens={parsed?.tokens || []}
            {modules}
            placeholder="Was steht an? (z. B. FR Mathe Blatt 4 30m)"
          />
        </div>
        <div class="meta-bar">
          <p class="live-meta">
            {#if activeModule}
              <span class="meta-mod">
                <i style:background={$moduleColors.get(activeModule.id)} aria-hidden="true"></i>
                {activeModule.code || activeModule.title}
              </span>
              <span class="meta-sep" aria-hidden="true">·</span>
            {/if}
            <span>{shortDateLabel(shownDue)}</span>
            {#if shownEstimate}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono">{formatMinutes(shownEstimate)}</span>
            {/if}
            {#if effectiveImportant}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="meta-imp">Wichtig</span>
            {/if}
          </p>
          <div class="meta-toggles">
            <button
              type="button"
              class="star-toggle"
              class:on={effectiveImportant}
              aria-label="Als wichtig markieren"
              aria-pressed={effectiveImportant}
              on:click={(e) => { hapticTap(8); popEl(e.currentTarget); important = !effectiveImportant; importantTouched = true; }}
            >
              <Icon name="star" size={16} />
            </button>
            {#if homework}
              <button
                type="button"
                class="done-toggle"
                class:on={done}
                aria-pressed={done}
                on:click={(e) => { hapticTap(8); popEl(e.currentTarget); done = !done; }}
              >
                <Icon name="check" size={14} stroke={2.4} />
                <span>{done ? 'Erledigt' : 'Offen'}</span>
              </button>
            {/if}
          </div>
        </div>
      </div>
    </div>

    <!-- Direct-tap Date Section -->
    <section class="section">
      <div class="section-head">
        <span class="section-label" id="{uid}-due-label">Fällig</span>
        <button
          type="button"
          class="cal-toggle"
          class:open={calOpen}
          aria-expanded={calOpen}
          on:click={() => { hapticTap(6); calOpen = !calOpen; }}
        >
          <Icon name="calendar" size={14} />
          <span>{shortDateLabel(shownDue)}</span>
          <Icon name={calOpen ? 'chevronUp' : 'chevronDown'} size={13} />
        </button>
      </div>

      <div class="pill-row" role="group" aria-labelledby="{uid}-due-label">
        <button type="button" class="pill" class:active={!noDueDate && shownDue === today} on:click={() => pickDate(today)}>Heute</button>
        <button type="button" class="pill" class:active={!noDueDate && shownDue === tomorrow} on:click={() => pickDate(tomorrow)}>Morgen</button>
        {#if nextLesson && nextLesson !== today && nextLesson !== tomorrow}
          <button type="button" class="pill" class:active={!noDueDate && shownDue === nextLesson} on:click={() => pickDate(nextLesson)}>
            {activeModule?.code ? `Nächste ${activeModule.code}` : 'Nächste Lektion'}
          </button>
        {/if}
        <button type="button" class="pill subtle" class:active={noDueDate} on:click={() => pickDate('')}>Ohne Datum</button>
      </div>

      {#if calOpen}
        <div class="cal-tray" use:revealTray>
          <DatePicker
            inline
            value={shownDue}
            moduleId={shownModule}
            showQuick={false}
            ariaLabel="Fälligkeitsdatum wählen"
            on:pick={(e) => pickDate(e.detail)}
          />
        </div>
      {/if}
    </section>

    <!-- Subject-dot Pills -->
    {#if !lockModule && modules.length}
      <section class="section">
        <span class="section-label">Fach</span>
        <div class="subject-wrap" role="group" aria-label="Fach wählen">
          {#each modules as m (m.id)}
            <button
              type="button"
              class="subject-pill"
              class:active={shownModule === m.id}
              aria-pressed={shownModule === m.id}
              on:click={() => toggleModule(m.id)}
            >
              <i style:background={$moduleColors.get(m.id)} aria-hidden="true"></i>
              <span>{m.code || m.title}</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <!-- Duration / Estimate -->
    <section class="section">
      <span class="section-label">Aufwand</span>
      <div class="pill-row">
        {#each ESTIMATES as min}
          <button
            class="pill mono"
            class:active={shownEstimate === min}
            type="button"
            aria-pressed={shownEstimate === min}
            on:click={() => {
              hapticTap(6);
              estimate = shownEstimate === min ? '' : String(min);
              estimateTouched = true;
            }}
          >
            {formatMinutes(min)}
          </button>
        {/each}
        <input
          class="est-input mono"
          type="number"
          min="5"
          max="1200"
          step="5"
          bind:value={estimate}
          on:input={() => (estimateTouched = true)}
          placeholder="Min"
          aria-label="Aufwand in Minuten"
        />
      </div>
    </section>

    <!-- Hairline Disclosure: Recurrence & Subtasks -->
    <div class="more-block">
      <button
        class="more-toggle"
        type="button"
        aria-expanded={moreOpen}
        aria-controls="{uid}-more"
        on:click={() => { hapticTap(6); moreOpen = !moreOpen; }}
      >
        <span>Teilaufgaben & Wiederholung</span>
        {#if moreCount && !moreOpen}
          <span class="more-badge mono">{moreCount}</span>
        {/if}
        <span class="more-chev" class:open={moreOpen} aria-hidden="true">
          <Icon name="chevronDown" size={14} />
        </span>
      </button>

      {#if moreOpen}
        <div class="more-body" id="{uid}-more" use:revealTray>
          <label class="field">
            <span>Wiederholen</span>
            <select class="select" bind:value={recurrence}>
              {#each RECURRENCE_OPTIONS as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </select>
          </label>

          <div class="field">
            <span>Teilaufgaben</span>
            {#if steps.length}
              <ul class="step-edit">
                {#each steps as step (step.id)}
                  <li>
                    <input type="checkbox" bind:checked={step.done} aria-label={`${step.text} erledigt`} />
                    <input class="input" bind:value={step.text} aria-label="Teilaufgabe" />
                    <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" aria-label={`${step.text} entfernen`} on:click={() => removeStep(step.id)}>
                      <Icon name="x" size={14} />
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
            <div class="step-add">
              <input
                class="input"
                bind:value={newStep}
                placeholder="Nächster Schritt…"
                aria-label="Neue Teilaufgabe"
                on:keydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }}
              />
              <button class="btn btn-sm" type="button" disabled={!newStep.trim()} on:click={addStep}>Hinzufügen</button>
            </div>
          </div>
        </div>
      {/if}
    </div>

    {#if homework}
      <ItemNotes kind="homework" id={homework.id} on:open={(e) => openNote(e.detail)} />
    {/if}
  </form>

  <svelte:fragment slot="footer">
    {#if homework}
      <button class="btn btn-ghost danger" type="button" on:click={remove}>
        <Icon name="trash" size={15} /> Löschen
      </button>
    {/if}
    <span class="spacer"></span>
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    {#if !homework}
      <button class="btn next-btn" type="button" disabled={!title.trim()} on:click={() => save(true)}>
        Weitere
      </button>
    {/if}
    <button class="btn btn-primary" type="submit" form={uid} disabled={!title.trim()}>
      {homework ? 'Speichern' : 'Erfassen'}
    </button>
  </svelte:fragment>
</Modal>

<style>
  .paper-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  /* Paper Index Card writing canvas */
  .card-canvas {
    position: relative;
    display: flex;
    padding: 2px 0 2px 14px;
  }
  .ink-bar {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 0;
    width: 3px;
    border-radius: 3px;
    background: var(--comp-accent, var(--accent));
    transition: background-color 200ms var(--ease-out);
  }
  .canvas-fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .title-wrap :global(.smart-field) {
    min-height: 36px;
    padding: 2px 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.28;
  }
  .title-wrap :global(.smart-field:focus) {
    outline: none;
    box-shadow: none;
  }

  .meta-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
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
    min-width: 0;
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
  .meta-toggles {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .star-toggle {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: var(--surface-sunken);
    color: var(--ink-3);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .star-toggle:active {
    transform: scale(0.92);
  }
  .star-toggle.on {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .star-toggle.on :global(svg) {
    fill: currentColor;
  }
  .done-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .done-toggle:active {
    transform: scale(0.96);
  }
  .done-toggle.on {
    border-color: transparent;
    background: var(--ok-soft);
    color: var(--ok);
  }

  /* Hairline sections */
  .section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--rule-soft);
  }
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .section-label {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
    letter-spacing: 0.01em;
  }
  .cal-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-chip);
    background: var(--surface-sunken);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .cal-toggle:active {
    transform: scale(0.96);
  }
  .cal-toggle.open {
    background: var(--ink);
    color: var(--surface);
  }
  .cal-tray {
    padding: 10px;
    border-radius: var(--radius-card);
    background: var(--glass-bg);
    box-shadow: var(--glass-highlight), 0 0 0 1px var(--glass-border);
  }

  /* Tactile pills */
  .pill-row,
  .subject-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .pill,
  .subject-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid var(--rule);
    border-radius: var(--radius-chip);
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 130ms var(--ease-out), border-color 130ms var(--ease-out), color 130ms var(--ease-out), transform 100ms var(--ease-out);
  }
  .pill:active,
  .subject-pill:active {
    transform: scale(0.96);
  }
  .pill.subtle {
    border-color: transparent;
    background: var(--surface-sunken);
    color: var(--ink-3);
  }
  .pill.active,
  .subject-pill.active {
    border-color: var(--comp-accent, var(--accent));
    background: color-mix(in srgb, var(--comp-accent, var(--accent)) 12%, var(--surface));
    color: var(--ink);
  }
  .subject-pill i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  .est-input {
    width: 72px;
    min-height: 36px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--text-xs);
    font-weight: 600;
    outline: none;
  }
  .est-input:focus {
    border-color: var(--accent);
    background: var(--surface);
  }

  /* Disclosure block */
  .more-block {
    border-top: 1px solid var(--rule-soft);
    padding-top: 10px;
  }
  .more-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 2px;
    border: 0;
    background: none;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: color 140ms var(--ease-out);
  }
  .more-badge {
    font-size: 0.6875rem;
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .more-chev {
    display: inline-flex;
    transition: transform 160ms var(--ease-out);
  }
  .more-chev.open {
    transform: rotate(180deg);
  }
  .more-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 10px;
  }

  .step-edit {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .step-edit li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
  }
  .step-add {
    display: flex;
    gap: 8px;
  }

  .spacer {
    flex: 1;
  }
  .danger {
    color: var(--danger);
  }

  @media (hover: hover) and (pointer: fine) {
    .pill:not(.active):hover,
    .subject-pill:not(.active):hover {
      border-color: var(--rule-strong);
      color: var(--ink);
    }
    .cal-toggle:not(.open):hover {
      background: var(--surface-2);
    }
    .more-toggle:hover {
      color: var(--ink);
    }
    .star-toggle:not(.on):hover {
      color: var(--ink);
    }
  }

  @media (pointer: coarse) {
    .pill,
    .subject-pill,
    .est-input {
      min-height: 44px;
    }
    .cal-toggle,
    .star-toggle,
    .done-toggle,
    .more-toggle {
      min-height: 44px;
    }
    .star-toggle {
      width: 44px;
      height: 44px;
    }
    .est-input {
      font-size: 16px;
    }
  }
  :global(:root[data-phone]) .pill,
  :global(:root[data-phone]) .subject-pill,
  :global(:root[data-phone]) .est-input,
  :global(:root[data-phone]) .cal-toggle,
  :global(:root[data-phone]) .done-toggle,
  :global(:root[data-phone]) .more-toggle {
    min-height: 44px;
  }
  :global(:root[data-phone]) .star-toggle {
    width: 44px;
    height: 44px;
  }

  @media (max-width: 440px) {
    .next-btn {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ink-bar,
    .cal-tray,
    .pill,
    .subject-pill,
    .cal-toggle,
    .more-chev {
      animation: none;
      transition: opacity 140ms ease-out;
    }
  }
</style>
