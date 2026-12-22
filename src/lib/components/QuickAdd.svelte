<script>
  /**
   * Calendar quick add: a small card beside the pointer, like Google Calendar.
   * Type a title, pick what it is, Enter saves. "Mehr Optionen" hands the
   * draft to the full dialog.
   */
  import { createEventDispatcher, onMount, tick } from 'svelte';
  import { appState, createSession, createHomework, createExam } from '../stores/app.js';
  import { formatDate, addDays } from '../data/dates.js';
  import { toMinutes, fromMinutes, formatMinutes } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import Picker from './Picker.svelte';
  import DatePicker from './DatePicker.svelte';
  import { moduleColorMap } from '../data/moduleColors.js';
  import { calendarLinks, calendarBusy, writableCalendars, createExternalEvent } from '../services/calendarSync/index.js';
  import { openNewExternalEvent } from '../stores/externalEvent.js';
  import { TIMED_PRESETS, ALLDAY_PRESETS, reminderLabel } from '../data/reminders.js';

  /** Where the pointer was, in viewport pixels. */
  export let x = 0;
  export let y = 0;
  export let date = '';
  /** 'HH:MM' or '' (no time: a whole-day entry). */
  export let start = '';
  export let minutes = 60;
  export let kind = 'session';

  const dispatch = createEventDispatcher();
  const BASE_KINDS = [
    { id: 'session', label: 'Lernzeit', icon: 'plan' },
    { id: 'homework', label: 'Hausaufgabe', icon: 'homework' },
    { id: 'exam', label: 'Prüfung', icon: 'exams' },
  ];
  // With Google connected: a plain event straight into one of its calendars.
  $: googleOn = !!$calendarLinks.google?.connected;
  $: KINDS = googleOn ? [...BASE_KINDS, { id: 'event', label: 'Termin', icon: 'calendar' }] : BASE_KINDS;
  $: if (kind === 'event' && !googleOn) kind = 'session';
  $: cals = googleOn ? writableCalendars($calendarBusy, 'google') : [];
  $: calOptions = cals.map((c) => ({ value: c.id, label: c.name, color: c.color }));
  let calendarId = '';
  $: if (cals.length && !cals.some((c) => c.id === calendarId)) calendarId = cals[0].id;
  $: calDefaults = cals.find((c) => c.id === calendarId)?.defaultReminders || [];
  let reminder = 'default';
  $: reminderOptions = [
    { value: 'default', label: calDefaults.length ? `Standard (${calDefaults.map((r) => reminderLabel(r.minutes, !start)).join(', ')})` : 'Standard des Kalenders' },
    { value: 'none', label: 'Keine Erinnerung' },
    ...(start ? TIMED_PRESETS : ALLDAY_PRESETS).map((m) => ({ value: m, label: reminderLabel(m, !start) })),
  ];
  $: if (reminder !== 'default' && reminder !== 'none' && !reminderOptions.some((o) => String(o.value) === String(reminder))) reminder = 'default';
  let saving = false;
  const TIMES = Array.from({ length: 96 }, (_, i) => fromMinutes(i * 15));

  let title = '';
  let moduleId = '';
  let card;
  let titleInput;
  let left = x;
  let top = y;
  let originX = 'left';

  $: modules = $appState.modules || [];
  $: colorMap = moduleColorMap(modules);
  $: startMin = toMinutes(start);
  $: startOptions = [{ value: '', label: kind === 'exam' || kind === 'event' ? 'Ganztags' : 'Ohne Uhrzeit' }, ...TIMES.map((t) => ({ value: t, label: t }))];
  // End times like Google: every 15 minutes after the start, with the length.
  $: endOptions =
    startMin == null
      ? []
      : Array.from({ length: Math.min(32, Math.floor((24 * 60 - startMin) / 15)) }, (_, i) => {
          const len = (i + 1) * 15;
          return { value: len, label: fromMinutes(startMin + len), hint: formatMinutes(len) };
        });
  $: moduleOptions = [
    { value: '', label: 'Kein Fach', color: 'var(--rule-strong)' },
    ...modules.map((m) => ({ value: m.id, label: m.title || m.code || 'Fach', color: colorMap.get(m.id) })),
  ];
  $: canSave = !!title.trim() && !!date;
  // Tell the calendar what to draw as a placeholder.
  $: dispatch('draft', { kind, title, date, start, minutes: Number(minutes) || 60 });

  onMount(async () => {
    await tick();
    place();
    titleInput?.focus();
  });

  // The card grows with "Termin" (calendar and reminder rows): keep it on screen.
  $: if (kind && card) tick().then(place);

  /** Beside the pointer, flipped and clamped so the card stays on screen. */
  function place() {
    if (!card) return;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let l = x + 16;
    if (l + w > vw - 12) {
      l = x - w - 16;
      originX = 'right';
    } else {
      originX = 'left';
    }
    left = Math.max(12, Math.min(l, vw - w - 12));
    top = Math.max(12, Math.min(y - 40, vh - h - 12));
  }

  function close() {
    dispatch('close');
  }

  function eventDraft() {
    const len = Number(minutes) || 60;
    const sm = toMinutes(start);
    return {
      title: title.trim(),
      date,
      allDay: !start,
      from: start || '09:00',
      to: start ? fromMinutes(Math.min(24 * 60 - 1, sm + len)) : '10:00',
      calendarId,
      reminderMinutes: reminder === 'default' ? null : reminder,
    };
  }

  async function saveEvent() {
    if (saving) return;
    saving = true;
    const d = eventDraft();
    const reminders = d.reminderMinutes == null ? { useDefault: true } : { useDefault: false, overrides: d.reminderMinutes === 'none' ? [] : [{ method: 'popup', minutes: Number(d.reminderMinutes) }] };
    try {
      await createExternalEvent('google', {
        title: d.title,
        date: d.date,
        endDate: addDays(d.date, 1),
        allDay: d.allDay,
        startMin: toMinutes(d.from),
        endMin: toMinutes(d.to),
        calendarId: d.calendarId,
        reminders,
      });
      toast(`Termin in ${cals.find((c) => c.id === d.calendarId)?.name || 'Google'} eingetragen`);
      dispatch('saved');
      close();
    } catch (e) {
      toast(e?.message || 'Eintragen fehlgeschlagen.');
      saving = false;
    }
  }

  function save() {
    if (!canSave) return;
    const t = title.trim();
    if (kind === 'event') {
      saveEvent();
      return;
    }
    if (kind === 'session') {
      createSession({ title: t, date, start: start || '', minutes: Number(minutes) || 60, moduleId: moduleId || null });
      toast('Lernzeit geplant');
    } else if (kind === 'homework') {
      createHomework({ title: t, dueDate: date, moduleId: moduleId || null });
      toast('Hausaufgabe erfasst');
    } else {
      createExam({ title: t, date, time: start || '', durationMinutes: start ? Number(minutes) || 60 : null, moduleId: moduleId || null });
      toast('Prüfung erfasst');
    }
    dispatch('saved');
    close();
  }

  function more() {
    if (kind === 'event') {
      openNewExternalEvent(eventDraft());
      close();
      return;
    }
    dispatch('more', { kind, title: title.trim(), date, start, minutes: Number(minutes) || 60, moduleId });
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Enter' && !event.shiftKey && event.target.tagName === 'INPUT' && event.target.classList.contains('q-title')) {
      event.preventDefault();
      save();
    }
  }

  function outside(event) {
    // The date popover lives on <body>; it belongs to this card.
    if (event.target.closest?.('.popover[aria-label="Datum wählen"]')) return;
    if (card && !card.contains(event.target)) close();
  }
</script>

<svelte:window on:pointerdown|capture={outside} on:resize={place} />

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="quick"
  bind:this={card}
  role="dialog"
  tabindex="-1"
  aria-label="Schnell erfassen"
  style={`left:${left}px;top:${top}px;transform-origin:top ${originX};`}
  on:keydown={onKey}
>
  <div class="q-top">
    <button class="icon-btn q-close" type="button" aria-label="Schliessen" on:click={close}><Icon name="x" size={16} /></button>
  </div>
  <input
    class="q-title"
    bind:this={titleInput}
    bind:value={title}
    type="text"
    placeholder="Titel hinzufügen"
    aria-label="Titel"
    maxlength="200"
  />
  <div class="q-kinds" role="group" aria-label="Art">
    {#each KINDS as k (k.id)}
      <button class="q-kind" class:active={kind === k.id} type="button" aria-pressed={kind === k.id} on:click={() => (kind = k.id)}>
        <Icon name={k.icon} size={14} /> {k.label}
      </button>
    {/each}
  </div>

  <div class="q-row">
    <Icon name="clock" size={16} />
    <div class="q-when">
      <div class="q-date"><DatePicker bind:value={date} required ariaLabel="Datum" /></div>
      {#if kind === 'homework'}
        <span class="muted">fällig</span>
      {:else}
        <Picker bind:value={start} options={startOptions} ariaLabel="Beginn" />
        {#if start}
          <span class="muted" aria-hidden="true">–</span>
          <Picker bind:value={minutes} options={endOptions} ariaLabel="Ende" />
        {/if}
      {/if}
    </div>
  </div>

  {#if kind === 'event'}
    <div class="q-row">
      <Icon name="calendar" size={16} />
      <Picker bind:value={calendarId} options={calOptions} ariaLabel="Kalender" dots wide />
    </div>
    <div class="q-row">
      <Icon name="bell" size={16} />
      <Picker bind:value={reminder} options={reminderOptions} ariaLabel="Erinnerung" wide />
    </div>
  {:else if modules.length}
    <div class="q-row">
      <Icon name="modules" size={16} />
      <Picker bind:value={moduleId} options={moduleOptions} ariaLabel="Fach" dots wide />
    </div>
  {/if}

  <div class="q-actions">
    <button class="btn btn-sm btn-ghost" type="button" on:click={more}>Mehr Optionen</button>
    <button class="btn btn-sm btn-primary" type="button" disabled={!canSave || saving} on:click={save}>Speichern</button>
  </div>
</div>

<style>
  .quick {
    position: fixed;
    z-index: 120;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 384px;
    max-width: calc(100vw - 24px);
    padding: 8px 14px 14px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-3, 0 12px 32px rgb(0 0 0 / 0.18));
    animation: q-in 140ms var(--ease-out, ease-out);
  }
  @keyframes q-in {
    from {
      opacity: 0;
      transform: translateY(3px) scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .quick {
      animation: none;
    }
  }
  .q-top {
    display: flex;
    justify-content: flex-end;
    margin: 0 -8px -6px 0;
  }
  .q-close {
    width: 28px;
    height: 28px;
    color: var(--ink-3);
  }
  .q-title {
    width: 100%;
    padding: 4px 0 6px;
    border: 0;
    border-bottom: 2px solid var(--rule);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1.15rem;
    font-weight: 500;
    outline: none;
  }
  .q-title:focus {
    border-bottom-color: var(--accent);
  }
  .q-kinds {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }
  .q-kind {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .q-kind:hover {
    background: var(--surface-2);
  }
  .q-kind.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .q-row {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--ink-3);
  }
  .q-when {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    color: var(--ink);
    font-size: var(--text-sm);
  }
  .q-date {
    width: 132px;
  }
  .q-date :global(input),
  .q-date :global(button) {
    min-height: 30px;
    font-size: var(--text-sm);
  }
  .q-when {
    flex-wrap: nowrap;
  }
  .q-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 2px;
  }
</style>
