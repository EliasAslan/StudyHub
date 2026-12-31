<script>
  /**
   * Unified Homework create/edit dialog — single source of truth across
   * Homework, Calendar, ModuleDetail, Home/Shell quick capture, and Phone CommandCenter.
   */
  import { createEventDispatcher, tick } from 'svelte';
  import { appState, createHomework, updateHomework, deleteHomework, restoreEntity } from '../stores/app.js';
  import { now as clockNow } from '../stores/clock.js';
  import { todayKey, addDays } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { RECURRENCE_OPTIONS, recurrenceFromValue, recurrenceValue } from '../data/recurrence.js';
  import { formatMinutes, lessonsOnDate } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';
  import SmartInput from './SmartInput.svelte';
  import Icon from './Icon.svelte';
  import ItemNotes from './ItemNotes.svelte';
  import { navigate } from '../router.js';
  import DueSuggestions from './DueSuggestions.svelte';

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
  let moreOpen = false;

  let dateTouched = false;
  let moduleTouched = false;
  let estimateTouched = false;
  let importantTouched = false;
  let smartOverrides = {};

  $: modules = $appState.modules || [];
  $: dayNow = new Date($clockNow);

  function init() {
    smartOverrides = {};
    newStep = '';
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
      moreOpen = Boolean(recurrence !== 'none' || steps.length || important);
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
      // A date from the context (calendar day) is a default: a date typed in the title still wins.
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

  // The fields show what will be saved: picked by hand, else read from the title.
  $: shownDue = (!dateTouched && parsed?.dueDate) || dueDate;
  $: shownModule = (!moduleTouched && parsed?.moduleId) || moduleId || '';
  $: shownEstimate = estimate !== '' ? Number(estimate) : (!estimateTouched && parsed?.estimateMinutes) || 0;
  $: effectiveImportant = (!homework && !importantTouched && parsed?.important) ? true : important;
  $: moreCount =
    (recurrence !== 'none' ? 1 : 0) +
    (steps.length ? 1 : 0) +
    (effectiveImportant ? 1 : 0);

  function defaultDueDate() {
    const d = new Date();
    const day = d.getDay();
    const skip = day === 5 ? 3 : day === 6 ? 2 : 1;
    return addDays(todayKey(d), skip);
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

  $: recentSubjects = (() => {
    if (homework || lockModule) return [];
    const seen = new Set();
    const out = [];
    const today = todayKey(dayNow);
    const offsets = [0, -1, -2, -3];
    for (const off of offsets) {
      const k = addDays(today, off);
      const dayLabel = off === 0 ? 'Heute' : off === -1 ? 'Gestern' : '';
      if (!dayLabel) {
        const d = new Date(`${k}T12:00:00`);
        if (d.getDay() === 0 || d.getDay() === 6) continue;
      }
      for (const l of lessonsOnDate($appState, k)) {
        if (!l.moduleId || seen.has(l.moduleId)) continue;
        const m = modules.find((x) => x.id === l.moduleId);
        if (!m) continue;
        seen.add(l.moduleId);
        out.push({ id: m.id, label: m.code || m.title, dayLabel: dayLabel || 'Kürzlich' });
      }
      if (out.length >= 6) break;
    }
    return out.slice(0, 6);
  })();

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
      estimate = '';
      estimateTouched = false;
      important = false;
      importantTouched = false;
      steps = [];
      newStep = '';
      recurrence = 'none';
      // Keep picked module for rapid logging of the same subject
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

  /** Leaving for a note keeps what was changed here. */
  function openNote(path) {
    if (!title.trim()) return;
    save();
    navigate(path);
  }
</script>

<Modal {open} title={homework ? 'Hausaufgabe bearbeiten' : 'Neue Hausaufgabe'} on:close={close}>
  <form class="stack" id={uid} on:submit|preventDefault={() => save(false)}>
    <div class="field">
      <span id="{uid}-title-label">Titel</span>
      <SmartInput
        bind:this={titleInput}
        ariaLabelledby="{uid}-title-label"
        autofocus
        bind:value={title}
        bind:overrides={smartOverrides}
        tokens={parsed?.tokens || []}
        {modules}
        placeholder="z. B. FR Mathe Blatt 4 30min !"
      />
    </div>

    <div class="due-row">
      <div class="field">
        <span id="{uid}-due-label">Fällig</span>
        <DatePicker
          ariaLabelledby="{uid}-due-label"
          value={shownDue}
          disabled={noDueDate}
          on:change={(e) => {
            dueDate = e.detail;
            dateTouched = true;
          }}
        />
      </div>
      <label class="check-row no-date" title="Landet im Eingang und lässt sich später einplanen">
        <input type="checkbox" bind:checked={noDueDate} on:change={() => (dateTouched = true)} />
        <span>Ohne Datum</span>
      </label>
    </div>
    <DueSuggestions
      moduleId={shownModule}
      current={noDueDate ? '' : shownDue}
      on:pick={(e) => {
        dueDate = e.detail;
        noDueDate = false;
        dateTouched = true;
      }}
    />

    {#if recentSubjects.length}
      <div class="recent-subjects" role="group" aria-label="Kürzlich im Unterricht">
        <span class="recent-label">Kürzlich:</span>
        {#each recentSubjects as sub (sub.id)}
          <button
            class="chip"
            type="button"
            aria-pressed={shownModule === sub.id}
            on:click={() => {
              moduleId = sub.id;
              moduleTouched = true;
            }}
          >{sub.label}</button>
        {/each}
      </div>
    {/if}

    {#if !lockModule}
      <label class="field">
        <span>Modul</span>
        <select
          class="select"
          value={shownModule}
          on:change={(e) => {
            moduleId = e.currentTarget.value;
            moduleTouched = true;
          }}
        >
          <option value="">Kein Modul</option>
          {#each modules as m (m.id)}
            <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
          {/each}
        </select>
      </label>
    {/if}

    <fieldset class="field plain">
      <legend>Aufwand</legend>
      <div class="chip-row">
        {#each ESTIMATES as min}
          <button
            class="chip"
            type="button"
            aria-pressed={shownEstimate === min}
            on:click={() => {
              estimate = shownEstimate === min ? '' : String(min);
              estimateTouched = true;
            }}
          >
            {formatMinutes(min)}
          </button>
        {/each}
        <input
          class="input mono est-input"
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
    </fieldset>

    <div class="more-block">
      <button
        class="more-toggle"
        type="button"
        aria-expanded={moreOpen}
        aria-controls="{uid}-more"
        on:click={() => (moreOpen = !moreOpen)}
      >
        <span>Weitere Optionen</span>
        {#if moreCount && !moreOpen}
          <span class="more-badge mono">{moreCount}</span>
        {/if}
        <span class="more-chev" class:open={moreOpen} aria-hidden="true">
          <Icon name="chevronDown" size={14} />
        </span>
      </button>

      {#if moreOpen}
        <div class="more-body" id="{uid}-more">
          <label class="field">
            <span>Wiederholen</span>
            <select class="select" bind:value={recurrence}>
              {#each RECURRENCE_OPTIONS as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </select>
          </label>

          <fieldset class="field plain">
            <legend>Teilaufgaben</legend>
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
                placeholder="Nächster Schritt"
                aria-label="Neue Teilaufgabe"
                on:keydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }}
              />
              <button class="btn btn-sm" type="button" disabled={!newStep.trim()} on:click={addStep}>Hinzufügen</button>
            </div>
          </fieldset>

          <label class="check-row">
            <input type="checkbox" bind:checked={important} on:change={() => (importantTouched = true)} />
            <span>Wichtig</span>
          </label>
        </div>
      {/if}
    </div>

    {#if homework}
      <ItemNotes kind="homework" id={homework.id} on:open={(e) => openNote(e.detail)} />
      <div class="checks">
        <label class="check-row">
          <input type="checkbox" bind:checked={done} />
          <span>Erledigt</span>
        </label>
      </div>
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
      <button class="btn" type="button" disabled={!title.trim()} on:click={() => save(true)}>
        Speichern & nächste
      </button>
    {/if}
    <button class="btn btn-primary" type="submit" form={uid} disabled={!title.trim()}>
      {homework ? 'Speichern' : 'Erfassen'}
    </button>
  </svelte:fragment>
</Modal>

<style>
  .spacer {
    flex: 1;
  }
  .danger {
    color: var(--danger);
  }
  .recent-subjects {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .recent-label {
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .due-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-3);
    align-items: end;
  }
  .no-date {
    padding-bottom: 10px;
  }
  .plain {
    border: 0;
    margin: 0;
    padding: 0;
  }
  .plain legend {
    font-size: var(--text-xs);
    font-weight: 500;
    color: var(--ink-2);
    margin-bottom: 6px;
  }
  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .est-input {
    width: 78px;
    min-height: 32px;
    padding: 4px 8px;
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
  .checks {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
  .check-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .more-block {
    border-top: 1px solid var(--rule);
    padding-top: var(--space-2);
  }
  .more-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  @media (hover: hover) and (pointer: fine) {
    .more-toggle:hover {
      color: var(--ink);
    }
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
    transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .more-chev.open {
    transform: rotate(180deg);
  }
  .more-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-2);
  }
  @media (prefers-reduced-motion: reduce) {
    .more-toggle,
    .more-chev {
      transition: none;
    }
  }
  @media (max-width: 520px) {
    .due-row {
      grid-template-columns: 1fr;
    }
    .no-date {
      padding-bottom: 0;
    }
  }
</style>
