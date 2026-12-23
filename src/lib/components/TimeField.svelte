<script>
  /**
   * A time of day in 24 hours, whatever language the browser speaks. Type
   * "8", "830" or "8:30"; the arrow keys go in steps.
   */
  import { createEventDispatcher } from 'svelte';
  import { parseTimeInput, stepTime } from '../data/timeInput.js';

  /** 'HH:MM' or ''. */
  export let value = '';
  export let id = undefined;
  export let ariaLabel = undefined;
  export let describedby = undefined;
  export let step = 15;
  export let disabled = false;
  /** An empty field is allowed (otherwise the last time comes back). */
  export let optional = false;

  const dispatch = createEventDispatcher();
  let text = value || '';
  let focused = false;
  $: if (!focused) text = value || '';
  $: invalid = parseTimeInput(text) === null;

  function set(next) {
    if (next === value) return;
    value = next;
    dispatch('change', next);
  }

  function onInput() {
    // Only a complete time counts while typing: "1" is not 01:00 yet.
    if (/^\d{2}:\d{2}$/.test(text) && parseTimeInput(text) !== null) set(text);
    else if (!text.trim() && optional) set('');
  }

  function commit() {
    const next = parseTimeInput(text);
    if (next === null || (next === '' && !optional)) text = value || '';
    else {
      set(next);
      text = next;
    }
  }

  function onKeydown(event) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      text = stepTime(text, event.key === 'ArrowUp' ? 1 : -1, step);
      set(text);
    } else if (event.key === 'Enter') commit();
  }
</script>

<input
  class="input mono time-field-input"
  type="text"
  inputmode="numeric"
  autocomplete="off"
  placeholder="--:--"
  maxlength="9"
  {id}
  {disabled}
  aria-label={ariaLabel}
  aria-describedby={describedby}
  aria-invalid={invalid ? 'true' : undefined}
  bind:value={text}
  on:input={onInput}
  on:keydown={onKeydown}
  on:focus={(e) => {
    focused = true;
    e.currentTarget.select();
  }}
  on:blur={() => {
    commit();
    focused = false;
  }}
/>

<style>
  .time-field-input {
    width: 100%;
    min-width: 72px;
    font-variant-numeric: tabular-nums;
  }
  .time-field-input[aria-invalid='true'] {
    border-color: var(--warn);
  }
</style>
