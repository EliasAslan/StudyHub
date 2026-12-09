<script>
  /**
   * Date field in a macOS / Fantastical spirit.
   *
   * - Type a date ("30.11.2026", "30.11.", "2026-11-30", "heute", "morgen")
   *   or pick one from the calendar popover.
   * - value is a local 'YYYY-MM-DD' key, '' when empty (same as <input type=date>).
   * - The popover lives on <body>, so dialogs and scrolling cards never clip it.
   * - Keyboard: ↓ / Alt+↓ opens; arrows move by day/week, PageUp/PageDown by
   *   month, Home/End to week start/end, Enter picks, Esc closes.
   */
  import { createEventDispatcher, onDestroy, tick } from 'svelte';
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { addDays, dateKey, daysUntil, isValidDateKey, pad2, parseDateKey, todayKey } from '../data/dates.js';
  import { now as clockNow } from '../stores/clock.js';
  import Icon from './Icon.svelte';

  export let value = '';
  export let id = undefined;
  export let ariaLabel = undefined;
  export let ariaLabelledby = undefined;
  export let placeholder = 'TT.MM.JJJJ';
  /** Hide "Entfernen" when a date is mandatory. */
  export let required = false;
  export let disabled = false;

  const dispatch = createEventDispatcher();
  const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const monthName = new Intl.DateTimeFormat('de-CH', { month: 'long' });
  const fullDay = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortWeekday = new Intl.DateTimeFormat('de-CH', { weekday: 'short' });
  const uid = `dp-${Math.random().toString(36).slice(2, 8)}`;

  let field;
  let input;
  let toggleBtn;
  let popover;
  let open = false;
  let focused = false;
  let text = format(value);
  let invalid = false;
  let view = startOfMonth(parseDateKey(value) || new Date());
  let active = isValidDateKey(value) ? value : todayKey();
  let dir = 1;
  let pos = { top: 0, left: 0, above: false };

  // Keep the text in sync with outside changes while the user is not typing.
  $: if (!focused) text = format(value);
  $: nowDate = new Date($clockNow);
  $: today = todayKey(nowDate);
  $: hint = hintFor(value, nowDate);
  $: days = monthGrid(view);
  $: title = monthName.format(view);
  $: year = view.getFullYear();
  $: monthKey = `${year}-${view.getMonth()}`;

  function format(key) {
    const d = parseDateKey(key);
    return d ? `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}` : '';
  }

  function hintFor(key, nowRef = new Date()) {
    const d = parseDateKey(key);
    if (!d) return '';
    const n = daysUntil(key, nowRef);
    const wd = shortWeekday.format(d).replace('.', '');
    let rel = '';
    if (n === 0) rel = 'heute';
    else if (n === 1) rel = 'morgen';
    else if (n === -1) rel = 'gestern';
    else if (n > 1) rel = `in ${n} Tagen`;
    else rel = `vor ${-n} Tagen`;
    return `${wd} · ${rel}`;
  }

  /** Accepts ISO, Swiss dd.mm.yyyy (year optional), and a few words. */
  function parse(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'heute') return todayKey();
    if (s === 'morgen') return addDays(todayKey(), 1);
    if (s === 'übermorgen') return addDays(todayKey(), 2);
    if (isValidDateKey(s)) return s;
    const m = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2}|\d{4})?)?$/.exec(s);
    if (!m) return null;
    let y = m[3] ? Number(m[3]) : new Date().getFullYear();
    if (y < 100) y += 2000;
    const key = `${y}-${pad2(Number(m[2]))}-${pad2(Number(m[1]))}`;
    return isValidDateKey(key) ? key : null;
  }

  function commit(key) {
    if (key === value) return;
    value = key;
    dispatch('change', key);
  }

  function onInput(event) {
    text = event.currentTarget.value;
    const key = parse(text);
    invalid = key === null;
    if (key !== null) {
      commit(key);
      if (key) {
        active = key;
        view = startOfMonth(parseDateKey(key));
      }
    }
  }

  function onBlur() {
    focused = false;
    invalid = false;
    text = format(value);
  }

  function startOfMonth(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }

  function monthGrid(first) {
    const offset = (first.getDay() + 6) % 7; // Monday first
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return {
        key: dateKey(d),
        day: d.getDate(),
        outside: d.getMonth() !== first.getMonth(),
        weekend: i % 7 >= 5,
        label: fullDay.format(d),
      };
    });
  }

  function shiftMonth(delta) {
    dir = delta > 0 ? 1 : -1;
    view = new Date(view.getFullYear(), view.getMonth() + delta, 1);
  }

  function goToday() {
    const now = new Date();
    dir = now < view ? -1 : 1;
    view = startOfMonth(now);
    active = todayKey();
  }

  async function openPicker({ focusGrid = false } = {}) {
    if (disabled) return;
    const base = parseDateKey(value) || new Date();
    view = startOfMonth(base);
    active = isValidDateKey(value) ? value : todayKey();
    open = true;
    await tick();
    place();
    if (focusGrid) focusActive();
  }

  function closePicker({ restore = true } = {}) {
    if (!open) return;
    open = false;
    if (restore) input?.focus();
  }

  export function focus() {
    input?.focus();
  }

  export function showPicker() {
    openPicker({ focusGrid: true });
  }

  function place() {
    if (!field || !popover) return;
    const r = field.getBoundingClientRect();
    const w = popover.offsetWidth;
    const h = popover.offsetHeight;
    const gap = 6;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    const below = r.bottom + gap;
    const above = below + h > window.innerHeight - 8 && r.top - gap - h > 8;
    pos = { left, top: above ? r.top - gap - h : below, above };
  }

  function pick(key) {
    commit(key);
    active = key;
    closePicker();
  }

  async function focusActive() {
    await tick();
    popover?.querySelector(`[data-key="${active}"]`)?.focus();
  }

  function moveActive(delta) {
    const next = addDays(active, delta);
    const d = parseDateKey(next);
    if (d.getMonth() !== view.getMonth() || d.getFullYear() !== view.getFullYear()) {
      dir = delta > 0 ? 1 : -1;
      view = startOfMonth(d);
    }
    active = next;
    focusActive();
  }

  function onGridKey(event) {
    const d = parseDateKey(active);
    const map = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -((d.getDay() + 6) % 7),
      End: 6 - ((d.getDay() + 6) % 7),
    };
    if (event.key in map) {
      event.preventDefault();
      moveActive(map[event.key]);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      const delta = event.key === 'PageUp' ? -1 : 1;
      const target = new Date(d.getFullYear(), d.getMonth() + delta, Math.min(d.getDate(), 28));
      dir = delta;
      view = startOfMonth(target);
      active = dateKey(target);
      focusActive();
    }
  }

  function onPopoverKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    } else if (event.key === 'Tab') {
      // Leaving the calendar closes it, like a macOS popover.
      event.preventDefault();
      closePicker();
    }
  }

  function onInputKey(event) {
    if (event.key === 'ArrowDown' || (event.altKey && event.key === 'ArrowDown')) {
      event.preventDefault();
      openPicker({ focusGrid: true });
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      closePicker();
    }
  }

  function onOutside(event) {
    if (!open) return;
    const t = event.target;
    if (field?.contains(t) || popover?.contains(t)) return;
    closePicker({ restore: false });
  }

  function onViewportChange() {
    if (open) place();
  }

  /** Move the popover to <body> so no ancestor can clip or transform it. */
  function portal(node) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }

  function quick(kind) {
    const t = todayKey();
    if (kind === 'today') pick(t);
    else if (kind === 'tomorrow') pick(addDays(t, 1));
    else if (kind === 'nextWeek') {
      const d = parseDateKey(t);
      pick(addDays(t, 7 - ((d.getDay() + 6) % 7)));
    }
  }

  onDestroy(() => {
    open = false;
  });
</script>

<svelte:window
  on:pointerdown|capture={onOutside}
  on:resize={onViewportChange}
  on:scroll|capture={onViewportChange}
/>

<div class="date-field" class:open class:invalid class:disabled bind:this={field}>
  <input
    class="date-text"
    type="text"
    inputmode="numeric"
    autocomplete="off"
    spellcheck="false"
    {id}
    {placeholder}
    {disabled}
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledby}
    aria-invalid={invalid ? 'true' : undefined}
    aria-describedby={hint ? `${uid}-hint` : undefined}
    value={text}
    bind:this={input}
    on:focus={() => (focused = true)}
    on:blur={onBlur}
    on:input={onInput}
    on:keydown={onInputKey}
    on:click={() => !open && openPicker()}
  />
  <button
    class="cal-btn"
    type="button"
    tabindex="-1"
    aria-label="Kalender öffnen"
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-controls={open ? `${uid}-pop` : undefined}
    {disabled}
    bind:this={toggleBtn}
    on:click={() => (open ? closePicker() : openPicker({ focusGrid: true }))}
  >
    <Icon name="calendar" size={15} />
  </button>
  {#if hint}<span class="hint" id={`${uid}-hint`}>{hint}</span>{/if}
</div>

{#if open}
  <div
    class="popover"
    class:above={pos.above}
    id={`${uid}-pop`}
    role="dialog"
    aria-label="Datum wählen"
    tabindex="-1"
    style:top={`${pos.top}px`}
    style:left={`${pos.left}px`}
    bind:this={popover}
    use:portal
    on:keydown={onPopoverKey}
  >
    <div class="head">
      <p class="title" aria-live="polite"><strong>{title}</strong> <span>{year}</span></p>
      <div class="nav">
        <button class="nav-btn" type="button" aria-label="Vorheriger Monat" on:click={() => shiftMonth(-1)}>
          <Icon name="chevronLeft" size={15} stroke={2} />
        </button>
        <button class="nav-btn today-dot" type="button" aria-label="Zu heute" title="Heute" on:click={goToday}>
          <span aria-hidden="true"></span>
        </button>
        <button class="nav-btn" type="button" aria-label="Nächster Monat" on:click={() => shiftMonth(1)}>
          <Icon name="chevronRight" size={15} stroke={2} />
        </button>
      </div>
    </div>

    <div class="weekdays" aria-hidden="true">
      {#each WEEKDAYS as wd, i}<span class:weekend={i >= 5}>{wd}</span>{/each}
    </div>

    <div class="grid-wrap">
      {#key monthKey}
        <div class="grid" in:fly={{ x: dir * 18, duration: 220, easing: cubicOut }}>
          {#each days as cell (cell.key)}
            <button
              class="day"
              class:outside={cell.outside}
              class:weekend={cell.weekend}
              class:today={cell.key === today}
              class:selected={cell.key === value}
              type="button"
              tabindex={cell.key === active ? 0 : -1}
              data-key={cell.key}
              aria-label={cell.label}
              aria-pressed={cell.key === value}
              aria-current={cell.key === today ? 'date' : undefined}
              on:click={() => pick(cell.key)}
              on:keydown={onGridKey}
              on:focus={() => (active = cell.key)}
            >
              {cell.day}
            </button>
          {/each}
        </div>
      {/key}
    </div>

    <div class="foot">
      <button class="chip-btn" type="button" on:click={() => quick('today')}>Heute</button>
      <button class="chip-btn" type="button" on:click={() => quick('tomorrow')}>Morgen</button>
      <button class="chip-btn" type="button" on:click={() => quick('nextWeek')}>Nächste Woche</button>
      {#if value && !required}
        <button class="chip-btn clear" type="button" aria-label="Datum entfernen" title="Datum entfernen" on:click={() => pick('')}>
          <Icon name="trash" size={14} />
        </button>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* ---------- field ---------- */
  .date-field {
    container-type: inline-size;
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
    min-height: 40px;
    border: 1px solid var(--rule-strong);
    border-radius: var(--radius-medium);
    background: var(--surface);
    color: var(--ink);
    transition: border-color var(--motion-quick), box-shadow var(--motion-quick);
  }
  .date-field:hover {
    border-color: color-mix(in srgb, var(--ink) 30%, var(--rule-strong));
  }
  .date-field:focus-within,
  .date-field.open {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .date-field.invalid {
    border-color: var(--danger);
    box-shadow: 0 0 0 3px var(--danger-soft);
  }
  .date-field.disabled {
    opacity: 0.6;
  }
  /* Rendered after the input (so a wrapping <label> targets the input),
     shown first. */
  .cal-btn {
    order: -1;
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 30px;
    margin-left: 4px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    transition: background var(--motion-quick), color var(--motion-quick);
  }
  .cal-btn:hover,
  .date-field.open .cal-btn {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .date-text {
    flex: 1;
    min-width: 0;
    height: 38px;
    padding: 0 var(--space-2) 0 4px;
    border: 0;
    outline: none;
    background: transparent;
    color: inherit;
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }
  .date-text::placeholder {
    color: var(--ink-3);
  }
  .hint {
    order: 2;
    flex: none;
    margin-right: var(--space-3);
    color: var(--ink-2);
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
    pointer-events: none;
  }
  @container (max-width: 200px) {
    .hint {
      display: none;
    }
  }

  /* ---------- popover (macOS) ---------- */
  .popover {
    position: fixed;
    z-index: 1300;
    width: 292px;
    padding: 12px;
    border: 0.5px solid var(--glass-edge);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: 0 0 0 0.5px rgb(0 0 0 / 0.04), 0 12px 40px rgb(0 0 0 / 0.18), 0 2px 8px rgb(0 0 0 / 0.08);
    color: var(--ink);
    transform-origin: top left;
    animation: pop-in 120ms ease-out backwards;
    outline: none;
  }
  .popover.above {
    transform-origin: bottom left;
  }
  @keyframes pop-in {
    from {
      opacity: 0;
    }
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 2px 8px 6px;
  }
  .title {
    margin: 0;
    font-size: 0.9375rem;
    letter-spacing: -0.01em;
  }
  .title strong {
    font-weight: 700;
  }
  .title span {
    color: var(--ink-2);
    font-weight: 500;
  }
  .nav {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .nav-btn {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    transition: background var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .nav-btn:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .nav-btn:active {
    transform: scale(0.9);
  }
  .today-dot span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
  }
  .weekdays,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
  }
  .weekdays {
    margin-bottom: 4px;
  }
  .weekdays span {
    color: var(--ink-2);
    font-size: 0.75rem;
    font-weight: 600;
    text-align: center;
  }
  .weekdays span.weekend {
    color: var(--ink-3);
  }
  .grid-wrap {
    overflow: hidden;
  }
  .day {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    width: 100%;
    max-width: 36px;
    margin: 0 auto;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .day.weekend {
    color: var(--ink-2);
  }
  .day.outside {
    color: var(--ink-3);
    opacity: 0.55;
  }
  .day:hover {
    background: var(--surface-2);
  }
  .day:active {
    transform: scale(0.9);
  }
  .day.today {
    color: var(--accent-strong);
    font-weight: 700;
  }
  .day.today::after {
    content: '';
    position: absolute;
    bottom: 4px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
  }
  .day.selected {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
    opacity: 1;
  }
  .day:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 0.5px solid var(--rule);
  }
  .chip-btn {
    min-height: 28px;
    padding: 0 9px;
    border: 0;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--ink);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: background var(--motion-quick), color var(--motion-quick), transform 80ms var(--ease-out);
  }
  .chip-btn:hover {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .chip-btn:active {
    transform: scale(0.95);
  }
  .chip-btn.clear {
    display: grid;
    place-items: center;
    width: 28px;
    padding: 0;
    margin-left: auto;
    background: transparent;
    color: var(--danger);
  }
  .chip-btn.clear:hover {
    background: var(--danger-soft);
    color: var(--danger);
  }
  @media (pointer: coarse) {
    .date-field {
      min-height: 48px;
    }
    .date-text {
      height: 46px;
    }
    .chip-btn {
      min-height: 36px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .popover {
      animation: none;
    }
  }
</style>
