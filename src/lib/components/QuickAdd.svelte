<script>
  /**
   * Calendar quick add: a small card beside the pointer, like Google Calendar.
   * Type a title, pick what it is, Enter saves. Day, time, length and subject
   * typed with the title ("Mathe üben FR 14-16 Uhr") fill the fields below. "Mehr Optionen" hands the
   * draft to the full dialog.
   */
  import { createEventDispatcher, onMount, tick } from 'svelte';
  import { appState, createSession, createHomework, createExam } from '../stores/app.js';
  import { formatDate, addDays } from '../data/dates.js';
  import { toMinutes, fromMinutes, formatMinutes } from '../data/planning.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import Picker from './Picker.svelte';
  import SmartInput from './SmartInput.svelte';
  import DatePicker from './DatePicker.svelte';
  import { appointmentExternal } from '../data/appointments.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { moduleColorMap } from '../data/moduleColors.js';
  import { calendarLinks, calendarBusy, writableCalendars, createExternalEvent } from '../services/calendarSync/index.js';
  import { openNewExternalEvent } from '../stores/externalEvent.js';
  import { REPEATS } from '../services/calendarSync/google.js';
  import { RECURRENCE_OPTIONS, recurrenceFromValue } from '../data/recurrence.js';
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
  const KINDS = [
    { id: 'event', label: 'Termin', icon: 'calendar' },
    { id: 'session', label: 'Lernzeit', icon: 'plan' },
    { id: 'homework', label: 'Hausaufgabe', icon: 'homework' },
    { id: 'exam', label: 'Prüfung', icon: 'exams' },
  ];
  // A plain event. With Google connected it goes straight into one of its
  // calendars, unless Study Hub itself is picked; without, it stays here.
  const LOCAL = 'studyhub';
  $: googleOn = !!$calendarLinks.google?.connected;
  $: cals = googleOn ? writableCalendars($calendarBusy, 'google') : [];
  $: calOptions = [...cals.map((c) => ({ value: c.id, label: c.name, color: c.color })), { value: LOCAL, label: 'Study Hub', color: 'var(--ev-event)' }];
  let calendarId = '';
  $: if (cals.length && calendarId !== LOCAL && !cals.some((c) => c.id === calendarId)) calendarId = cals[0].id;
  $: local = kind === 'event' && (!googleOn || calendarId === LOCAL);
  $: calDefaults = cals.find((c) => c.id === calendarId)?.defaultReminders || [];
  let reminder = 'default';
  $: reminderOptions = [
    { value: 'default', label: calDefaults.length ? `Standard (${calDefaults.map((r) => reminderLabel(r.minutes, !start)).join(', ')})` : 'Standard des Kalenders' },
    { value: 'none', label: 'Keine Erinnerung' },
    ...(start ? TIMED_PRESETS : ALLDAY_PRESETS).map((m) => ({ value: m, label: reminderLabel(m, !start) })),
  ];
  $: if (reminder !== 'default' && reminder !== 'none' && !reminderOptions.some((o) => String(o.value) === String(reminder))) reminder = 'default';
  let saving = false;

  /* Details: each one is a small button until it is wanted, then a field. */
  const DETAILS = {
    event: [
      { id: 'location', label: 'Ort', icon: 'pin' },
      { id: 'description', label: 'Beschreibung', icon: 'file' },
      { id: 'guests', label: 'Gäste', icon: 'user' },
      { id: 'repeat', label: 'Wiederholen', icon: 'repeat' },
    ],
    homework: [{ id: 'repeat', label: 'Wiederholen', icon: 'repeat' }],
    exam: [{ id: 'description', label: 'Vorbereitung', icon: 'file' }],
  };
  const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
  let shown = {};
  let location = '';
  let description = '';
  let guestText = '';
  let eventRepeat = '';
  let homeworkRepeat = 'none';
  let detailError = '';
  // Guests and repeats are Google's.
  $: details = (DETAILS[kind] || []).filter((d) => !local || d.id === 'location' || d.id === 'description');
  $: guestList = [...new Set(guestText.split(/[,;\s]+/).filter(Boolean))];

  async function showDetail(id) {
    shown = { ...shown, [id]: true };
    await tick();
    place();
    card?.querySelector(`[data-detail="${id}"] :is(input, textarea, button)`)?.focus();
  }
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

  /* ---------- words typed with the title ---------- */

  const clicked = date;
  let overrides = {};
  $: words = parseCapture(title, $appState, new Date(), {
    allow: { date: true, time: kind !== 'homework', range: true, module: kind !== 'event', estimate: true, important: false },
    overrides,
  });
  // What each field held before a word filled it, and what the word said.
  const before = {};
  const said = {};
  $: fill(words);

  /** A new word sets its field; a pick in the field afterwards stays. */
  function fill(w) {
    const value = (key, now, next) => {
      if (next === (said[key] ?? null)) return now;
      if ((said[key] ?? null) === null) before[key] = now;
      const result = next !== null ? next : now === said[key] ? before[key] : now;
      said[key] = next;
      return result;
    };
    date = value('date', date, w.dueDate);
    start = value('start', start, w.time);
    moduleId = value('moduleId', moduleId, w.moduleId);
    let length = w.rangeMinutes || w.estimateMinutes;
    // A late start: end at midnight, not on the next day.
    const left = w.time ? 24 * 60 - toMinutes(w.time) : Infinity;
    if ((length || Number(minutes)) > left) length = left;
    minutes = value('minutes', minutes, length || null);
  }

  /**
   * The title without the words that became a field. A study block in the
   * calendar shows its subject only as a colour, so "Mathe lernen" keeps the
   * written subject; codes such as "MA" or "#M294" go.
   */
  function titleOf(w, forKind) {
    if (forKind !== 'session') return w.title;
    const gone = w.tokens.filter((t) => t.kind !== 'literal' && !(t.kind === 'module' && /^[^#]*[a-zäöü]/.test(t.raw)));
    return gone
      .sort((p, q) => q.from - p.from)
      .reduce((text, t) => text.slice(0, t.from) + text.slice(t.to), title)
      .replace(/\s+/g, ' ')
      .trim();
  }
  // "MA FR 14:00" says everything: the subject is the title then.
  $: cleanTitle = (titleOf(words, kind) || modules.find((m) => m.id === words.moduleId)?.title || title).trim().slice(0, 200);
  $: startMin = toMinutes(start);
  $: times = !start || TIMES.includes(start) ? TIMES : [...TIMES, start].sort();
  $: startOptions = [{ value: '', label: kind === 'exam' || kind === 'event' ? 'Ganztags' : 'Ohne Uhrzeit' }, ...times.map((t) => ({ value: t, label: t }))];
  // End times like Google: every 15 minutes after the start, with the length.
  $: endOptions =
    startMin == null
      ? []
      : [...new Set([...Array.from({ length: Math.min(32, Math.floor((24 * 60 - startMin) / 15)) }, (_, i) => (i + 1) * 15), Number(minutes)])]
          .filter((len) => len > 0)
          .sort((a, b) => a - b)
          .map((len) => ({ value: len, label: fromMinutes(startMin + len), hint: formatMinutes(len) }));
  $: moduleOptions = [
    { value: '', label: 'Kein Fach', color: 'var(--rule-strong)' },
    ...modules.map((m) => ({ value: m.id, label: m.title || m.code || 'Fach', color: colorMap.get(m.id) })),
  ];
  $: canSave = !!title.trim() && !!date;
  // Tell the calendar what to draw as a placeholder.
  $: dispatch('draft', { kind, title: cleanTitle, date, start, minutes: Number(minutes) || 60 });

  onMount(async () => {
    await tick();
    place();
    titleInput?.focus();
  });

  // The card grows with "Termin" (calendar and reminder rows) and with a long
  // title: keep it on screen.
  $: if (kind && words && card) tick().then(place);

  /** Beside the pointer, flipped and clamped so the card stays on screen. */
  function place() {
    if (!card) return;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let l = x + 14;
    if (l + w > vw - 12) {
      l = x - w - 14;
      originX = 'right';
    } else {
      originX = 'left';
    }
    left = Math.max(12, Math.min(l, vw - w - 12));
    top = Math.max(12, Math.min(y - 24, vh - h - 12));
  }

  $: x, y, card && place();

  function close() {
    dispatch('close');
  }

  function eventDraft() {
    const len = Number(minutes) || 60;
    const sm = toMinutes(start);
    return {
      title: cleanTitle,
      date,
      allDay: !start,
      from: start || '09:00',
      to: start ? fromMinutes(Math.min(24 * 60 - 1, sm + len)) : '10:00',
      calendarId,
      reminderMinutes: reminder === 'default' ? null : reminder,
      location: location.trim(),
      description: description.trim(),
      repeat: eventRepeat,
      guests: guestList.filter((g) => EMAIL.test(g)).map((email) => ({ email, name: '', status: 'needsAction', fresh: true })),
    };
  }

  async function saveEvent() {
    if (saving) return;
    const wrong = guestList.find((g) => !EMAIL.test(g));
    if (wrong) {
      detailError = `«${wrong}» ist keine E-Mail-Adresse.`;
      return;
    }
    detailError = '';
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
        ...(d.location ? { location: d.location } : {}),
        ...(d.description ? { description: d.description } : {}),
        ...(d.repeat ? { repeat: { every: d.repeat, until: '' } } : {}),
        ...(d.guests.length ? { guests: d.guests.map(({ email, status }) => ({ email, status })), notify: true } : {}),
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
    const t = cleanTitle;
    // Saved on another day than the one clicked: say where it went.
    const where = date !== clicked ? ` · ${formatDate(date, 'short')}` : '';
    if (kind === 'event' && !local) {
      saveEvent();
      return;
    }
    if (local) {
      createSession({ title: t, date, start: start || '', minutes: Number(minutes) || 60, external: appointmentExternal({ location, description }) });
      toast(`Termin eingetragen${where}`);
      dispatch('saved');
      close();
      return;
    }
    if (kind === 'session') {
      createSession({ title: t, date, start: start || '', minutes: Number(minutes) || 60, moduleId: moduleId || null });
      toast(`Lernzeit geplant${where}`);
    } else if (kind === 'homework') {
      createHomework({ title: t, dueDate: date, moduleId: moduleId || null, estimateMinutes: words.estimateMinutes, recurrence: recurrenceFromValue(homeworkRepeat) });
      toast(`Hausaufgabe erfasst${where}`);
    } else {
      createExam({ title: t, date, time: start || '', durationMinutes: start || words.estimateMinutes ? Number(minutes) || 60 : null, moduleId: moduleId || null, notes: description.trim() });
      toast(`Prüfung erfasst${where}`);
    }
    dispatch('saved');
    close();
  }

  function more() {
    if (kind === 'event' && !local) {
      openNewExternalEvent(eventDraft());
      close();
      return;
    }
    dispatch('more', { kind, title: cleanTitle, date, start, minutes: Number(minutes) || 60, moduleId, location, description });
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  function outside(event) {
    // The date popover lives on <body>; dragging/resizing the timeline ghost also belongs to this draft.
    if (event.target.closest?.('.popover[aria-label="Datum wählen"]')) return;
    if (event.target.closest?.('.ghost-block')) return;
    if (card && !card.contains(event.target)) {
      const target = event.target;
      const isEmptyTimelineCol = target?.classList?.contains?.('day-col');
      const isEmptyMonthCell =
        !!target?.closest?.('.sp-month-grid .day') &&
        !target?.closest?.('.entry, .num-btn, .cell-add, .more');
      if (isEmptyTimelineCol || isEmptyMonthCell) {
        // Clicking empty calendar space dismisses QuickAdd cleanly instead of immediately spawning a new one
        event.stopPropagation();
        const swallow = (e) => {
          e.stopPropagation();
          e.preventDefault();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 180);
      }
      close();
    }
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
  <div class="q-title">
    <SmartInput
      bind:this={titleInput}
      bind:value={title}
      bind:overrides
      tokens={words.tokens}
      {modules}
      placeholder={kind === 'homework' ? 'Titel, z. B. Mathe Blatt 4 FR' : kind === 'event' ? 'Titel, z. B. Zahnarzt FR 14 Uhr' : 'Titel, z. B. Mathe FR 14–16 Uhr'}
      ariaLabel="Titel"
      on:submit={save}
    />
  </div>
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
    {#if googleOn}
      <div class="q-row">
        <Icon name="calendar" size={16} />
        <Picker bind:value={calendarId} options={calOptions} ariaLabel="Kalender" dots wide />
      </div>
    {/if}
    {#if !local}
      <div class="q-row">
        <Icon name="bell" size={16} />
        <Picker bind:value={reminder} options={reminderOptions} ariaLabel="Erinnerung" wide />
      </div>
    {/if}
  {:else if modules.length}
    <div class="q-row">
      <Icon name="modules" size={16} />
      <Picker bind:value={moduleId} options={moduleOptions} ariaLabel="Fach" dots wide />
    </div>
  {/if}

  {#each details.filter((d) => shown[d.id]) as d (kind + d.id)}
    <div class="q-row q-detail" data-detail={d.id}>
      <Icon name={d.icon} size={16} />
      {#if d.id === 'location'}
        <input class="input" bind:value={location} placeholder="Ort" aria-label="Ort" />
      {:else if d.id === 'description'}
        <textarea class="textarea" rows="2" bind:value={description} placeholder={kind === 'exam' ? 'Was kommt dran?' : 'Beschreibung'} aria-label={d.label}></textarea>
      {:else if d.id === 'guests'}
        <div class="q-guests">
          <input class="input" type="text" inputmode="email" autocomplete="off" bind:value={guestText} placeholder="E-Mail, mit Komma getrennt" aria-label="Gäste (E-Mail)" on:input={() => (detailError = '')} />
          {#if detailError}<p class="q-error" role="alert">{detailError}</p>{:else if guestList.length}<p>Google schickt beim Speichern eine Einladung.</p>{/if}
        </div>
      {:else if kind === 'event'}
        <Picker bind:value={eventRepeat} options={REPEATS} ariaLabel="Wiederholen" wide />
      {:else}
        <Picker bind:value={homeworkRepeat} options={RECURRENCE_OPTIONS} ariaLabel="Wiederholen" wide />
      {/if}
    </div>
  {/each}
  {#if details.some((d) => !shown[d.id])}
    <div class="q-more" role="group" aria-label="Details hinzufügen">
      {#each details.filter((d) => !shown[d.id]) as d (d.id)}
        <button type="button" on:click={() => showDetail(d.id)}><Icon name="plus" size={12} /> {d.label}</button>
      {/each}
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
  .q-title :global(.smart-field) {
    width: 100%;
    padding: 4px 0 6px;
    border: 0;
    border-bottom: 2px solid var(--rule);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ink);
    font-size: 1.15rem;
    font-weight: 500;
    line-height: 28px;
    outline: none;
  }
  .q-title :global(.smart-field:focus) {
    border-bottom-color: var(--accent);
  }
  .q-kinds {
    display: flex;
    gap: 2px;
    flex-wrap: wrap;
    margin: 0 -4px;
  }
  .q-kind {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 8px;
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
  .q-detail {
    align-items: flex-start;
  }
  .q-detail > :global(svg) {
    margin-top: 8px;
    flex: none;
  }
  .q-detail .input,
  .q-detail .textarea {
    flex: 1;
    width: 100%;
    min-height: 32px;
    padding: 5px 9px;
    font-size: var(--text-sm);
  }
  .q-guests {
    flex: 1;
  }
  .q-guests p {
    margin: 4px 0 0;
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .q-guests .q-error {
    color: var(--danger);
  }
  .q-more {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 4px;
    margin-left: 20px;
  }
  .q-more button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 500;
    cursor: pointer;
  }
  .q-more button:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .q-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 2px;
  }
</style>
