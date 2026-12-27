<script>
  /**
   * One-line text field that shows what it understood where it was typed:
   * "FR Mathe Blatt 4" reads as [Freitag · FR · 25.12.] [Mathematik] Blatt 4.
   *
   * `value` always stays the plain text the person typed; the tokens come from
   * parseCapture(). A word turns into a chip once the caret has left it, so
   * nothing jumps while typing; until then the meaning waits at the right edge.
   * Backspace after a chip turns it back into text. Clicking it offers the
   * other readings and "als Text behalten".
   */
  import { createEventDispatcher, onMount, tick } from 'svelte';
  import { parseDateKey, todayKey, addDays } from '../data/dates.js';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import { formatMinutes } from '../data/planning.js';

  export let value = '';
  export let tokens = [];
  export let overrides = {};
  export let modules = [];
  export let placeholder = '';
  export let id = undefined;
  export let ariaLabel = undefined;
  export let ariaLabelledby = undefined;
  /** Focused when the surrounding dialog opens. */
  export let autofocus = false;

  const dispatch = createEventDispatcher();
  const dayMonth = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit' });
  const longWeekday = new Intl.DateTimeFormat('de-CH', { weekday: 'long' });

  const KIND = { date: 'Datum', module: 'Modul', estimate: 'Aufwand', time: 'Uhrzeit' };

  let box;
  let field;
  let drawn = '';
  let opened = null;
  let menu = null;
  let menuEl;
  let composing = false;
  let past = [];
  let typedAt = 0;
  let pending = null;

  $: draw(value, tokens, modules);
  $: spoken = (tokens || [])
    .filter((t) => t.kind !== 'literal')
    .map((t) => describe(t).filter(Boolean).join(' '))
    .join(', ');

  export function focus() {
    if (!field) return;
    field.focus();
    setCaret(value.length);
  }

  /** [name, what was typed or the code, exact value] */
  function describe(token) {
    if (token.kind === 'date') {
      const today = todayKey();
      const weekday = longWeekday.format(parseDateKey(token.value));
      const name = token.value === today ? 'Heute' : token.value === addDays(today, 1) ? 'Morgen' : weekday;
      const typed = token.raw.toLowerCase() === name.toLowerCase() || /\d/.test(token.raw) ? '' : token.raw;
      return [name, typed, dayMonth.format(parseDateKey(token.value))];
    }
    if (token.kind === 'module') {
      const mod = modules.find((m) => m.id === token.value);
      return [mod?.title || token.label, mod?.code && mod.code !== mod.title ? mod.code : '', ''];
    }
    if (token.kind === 'estimate') return [`≈ ${formatMinutes(token.value)}`, '', ''];
    if (token.kind === 'time') return [token.end ? `${token.value}–${token.end}` : token.value, '', ''];
    return [token.label, '', ''];
  }

  /* ---------- plain text <-> chips ---------- */

  const rawOf = (node) => (node.nodeType === 3 ? node.data : node.dataset?.raw ?? node.textContent);

  function read() {
    return [...field.childNodes].map(rawOf).join('').replace(/[\r\n]+/g, ' ').replace(/\u00a0/g, ' ');
  }

  function getCaret() {
    const sel = window.getSelection();
    if (!sel?.rangeCount || !field.contains(sel.focusNode)) return null;
    let offset = 0;
    if (sel.focusNode === field) {
      for (let i = 0; i < sel.focusOffset; i++) offset += rawOf(field.childNodes[i]).length;
      return offset;
    }
    for (const node of field.childNodes) {
      if (node.contains(sel.focusNode)) return offset + (node.nodeType === 3 ? sel.focusOffset : rawOf(node).length);
      offset += rawOf(node).length;
    }
    return offset;
  }

  function setCaret(offset) {
    const range = document.createRange();
    let left = offset;
    range.selectNodeContents(field);
    range.collapse(false);
    for (const node of field.childNodes) {
      const length = rawOf(node).length;
      if (node.nodeType === 3 && left <= length) {
        range.setStart(node, left);
        break;
      }
      if (left < length) {
        range.setStartAfter(node);
        break;
      }
      left -= length;
    }
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function chip(token) {
    const el = document.createElement('button');
    el.type = 'button';
    el.contentEditable = 'false';
    el.dataset.raw = value.slice(token.from, token.to);
    el.dataset.id = token.id;
    el.className = `token ${token.kind}${token.ambiguous ? ' ambiguous' : ''}`;
    if (token.kind === 'literal') {
      el.textContent = el.dataset.raw;
      el.setAttribute('aria-label', `«${token.raw}» bleibt Text, ändern`);
      return el;
    }
    const [name, typed, exact] = describe(token);
    if (token.kind === 'module') {
      const dot = document.createElement('i');
      const mod = modules.find((m) => m.id === token.value);
      if (mod) dot.style.background = moduleColor(moduleColorMap(modules), mod.id);
      el.append(dot);
    }
    el.append(name);
    for (const part of [typed, exact].filter(Boolean)) {
      const small = document.createElement('small');
      small.textContent = part;
      el.append(small);
    }
    el.setAttribute('aria-label', `«${token.raw}» erkannt als ${[name, exact].filter(Boolean).join(' ')}, ändern`);
    return el;
  }

  function draw() {
    if (!field || composing) return;
    const focused = document.activeElement === field;
    const caret = focused ? getCaret() : null;
    const list = (tokens || [])
      .filter((t) => Number.isInteger(t.from) && t.to <= value.length)
      .sort((a, b) => a.from - b.from);
    const underCaret = (t) => (caret !== null && caret >= t.from && caret <= t.to) || opened === t.from;
    pending = list.find((t) => t.kind !== 'literal' && underCaret(t)) || null;
    const chips = list.filter((t) => !underCaret(t));
    const signature = JSON.stringify([value, chips.map((t) => [t.from, t.to, t.chosen, t.kind, describe(t)])]);
    if (signature === drawn && read() === value) return;
    drawn = signature;
    const nodes = [];
    let at = 0;
    for (const t of chips) {
      if (t.from > at) nodes.push(document.createTextNode(value.slice(at, t.from)));
      nodes.push(chip(t));
      at = t.to;
    }
    if (at < value.length) nodes.push(document.createTextNode(value.slice(at)));
    // Nothing to swap: leave the browser's own text node (and its undo) alone.
    if (nodes.length === 1 && field.childNodes.length === 1 && nodes[0].nodeType === 3 && field.firstChild.nodeType === 3 && read() === value) return;
    field.replaceChildren(...nodes);
    if (caret !== null) setCaret(Math.min(caret, value.length));
  }

  function onInput() {
    if (composing) return;
    const next = read();
    if (next === value) return;
    // One undo step per burst of typing, not per letter.
    if (Date.now() - typedAt > 500 || Math.abs(next.length - value.length) > 1) past = [...past.slice(-49), value];
    typedAt = Date.now();
    value = next;
    opened = null;
    menu = null;
    // Even an empty field can keep a stray <br> from the browser.
    if (!value) field.replaceChildren();
    dispatch('input', value);
  }

  function onKeydown(event) {
    if (event.isComposing || !(event.target === field)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      dispatch('submit');
      field.closest('form')?.requestSubmit();
    } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (!past.length) return;
      value = past.at(-1);
      past = past.slice(0, -1);
      tick().then(() => setCaret(value.length));
    } else if (event.key === 'Backspace' && window.getSelection()?.isCollapsed) {
      const caret = getCaret();
      const token = tokens.find((t) => t.to === caret);
      const shown = token && field.querySelector(`[data-id="${CSS.escape(token.id)}"]`);
      if (!shown) return;
      event.preventDefault();
      opened = token.from;
      draw();
      setCaret(token.to);
    }
  }

  function onPaste(event) {
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain').replace(/\s+/g, ' ');
    document.execCommand('insertText', false, text);
  }

  function onBlur() {
    opened = null;
    // The caret needs a place to land behind a chip at the very end.
    if (tokens.some((t) => t.to === value.length)) value += ' ';
    // Focus has not moved yet while blur runs.
    setTimeout(() => field && draw(), 0);
  }

  /* ---------- other readings ---------- */

  // Keeps the focus where it is: a blur would redraw the chips under the click.
  function onMousedown(event) {
    if (event.target instanceof Element && event.target.closest('.token')) event.preventDefault();
  }

  async function openMenu(event) {
    const el = event.target instanceof Element ? event.target.closest('.token') : null;
    if (!el) return;
    event.preventDefault();
    const token = tokens.find((t) => t.id === el.dataset.id);
    if (!token) return;
    if (menu?.token.id === token.id) {
      menu = null;
      return;
    }
    const at = el.getBoundingClientRect();
    const frame = box.getBoundingClientRect();
    menu = { token, left: Math.max(0, Math.min(at.left - frame.left, frame.width - 240)), top: at.bottom - frame.top + 4 };
    await tick();
    (menuEl?.querySelector('[aria-checked="true"]') || menuEl?.querySelector('button'))?.focus();
  }

  function choose(option) {
    overrides = { ...overrides, [menu.token.id]: option.id };
    menu = null;
    dispatch('change', overrides);
    focus();
  }

  function onMenuKeydown(event) {
    const items = [...menuEl.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') items[(index + 1) % items.length].focus();
    else if (event.key === 'ArrowUp') items[(index - 1 + items.length) % items.length].focus();
    else if (event.key === 'Escape') {
      // Only this menu closes, not the dialog around it.
      event.stopPropagation();
      menu = null;
      focus();
    } else return;
    event.preventDefault();
  }

  function onOutside(event) {
    if (menu && !box.contains(event.target)) menu = null;
  }

  onMount(() => draw());
</script>

<svelte:window on:pointerdown={onOutside} />

<div class="smart" bind:this={box}>
  <!-- The chips inside are real buttons, so the click handler only delegates. -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    {id}
    class="input smart-field"
    class:empty={!value}
    bind:this={field}
    contenteditable="true"
    role="textbox"
    tabindex="0"
    aria-multiline="false"
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledby}
    aria-placeholder={placeholder}
    data-placeholder={placeholder}
    data-autofocus={autofocus ? '' : undefined}
    enterkeyhint="done"
    spellcheck="true"
    on:input={onInput}
    on:keydown={onKeydown}
    on:paste={onPaste}
    on:drop|preventDefault
    on:blur={onBlur}
    on:mousedown={onMousedown}
    on:click={openMenu}
    on:compositionstart={() => (composing = true)}
    on:compositionend={() => {
      composing = false;
      onInput();
    }}
  ></div>
  {#if pending}
    {@const [name, , exact] = describe(pending)}
    <span class="pending" aria-hidden="true">{name}{exact ? ` · ${exact}` : ''}</span>
  {/if}
  {#if menu}
    <div
      class="menu"
      role="menu"
      tabindex="-1"
      aria-label={`«${menu.token.raw}» verstehen als`}
      bind:this={menuEl}
      style="left:{menu.left}px;top:{menu.top}px"
      on:keydown={onMenuKeydown}
    >
      {#each menu.token.alternatives as option (option.id)}
        <button type="button" role="menuitemradio" aria-checked={option.id === menu.token.chosen} on:click={() => choose(option)}>
          {#if option.kind === 'literal'}
            Als Text behalten
          {:else}
            {@const [name, , exact] = describe({ ...option, raw: menu.token.raw })}
            <span>{name}</span><small>{exact || KIND[option.kind] || ''}</small>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
  <span class="sr-only" aria-live="polite">{spoken ? `Erkannt: ${spoken}` : ''}</span>
</div>

<style>
  .smart {
    position: relative;
    min-width: 0;
  }
  .smart-field {
    height: auto;
    min-height: 40px;
    line-height: 24px;
    padding-top: 7px;
    padding-bottom: 7px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    cursor: text;
  }
  .smart-field.empty::before {
    content: attr(data-placeholder);
    color: var(--ink-3);
    pointer-events: none;
    float: left;
    width: 100%;
    height: 24px;
    margin-right: -100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .smart-field :global(.token) {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    max-width: 100%;
    margin: 0 1px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: var(--accent-soft);
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 550;
    line-height: 24px;
    vertical-align: top;
    white-space: nowrap;
    overflow: hidden;
    cursor: pointer;
  }
  .smart-field :global(.token:hover) {
    background: color-mix(in srgb, var(--accent) 20%, var(--surface));
  }
  .smart-field :global(.token small) {
    font-size: 11.5px;
    font-weight: 450;
    color: var(--ink-2);
  }
  .smart-field :global(.token i) {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: var(--accent);
  }
  /* Two readings are possible: a dashed edge says "check me". */
  .smart-field :global(.token.ambiguous) {
    outline: 1px dashed color-mix(in srgb, var(--accent) 60%, transparent);
    outline-offset: -1px;
  }
  .smart-field :global(.token:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  .smart-field :global(.token.literal) {
    display: inline;
    height: auto;
    margin: 0;
    padding: 0;
    border-radius: 0;
    background: none;
    font-size: inherit;
    font-weight: inherit;
    text-decoration: underline dotted var(--ink-3);
    text-underline-offset: 4px;
  }
  .pending {
    position: absolute;
    top: 1px;
    right: 1px;
    height: calc(100% - 2px);
    max-height: 38px;
    display: flex;
    align-items: center;
    padding: 0 12px 0 20px;
    border-radius: var(--radius-medium);
    background: linear-gradient(90deg, transparent, var(--surface) 16px);
    color: var(--accent-strong);
    font-size: var(--text-sm);
    pointer-events: none;
  }
  .menu {
    position: absolute;
    z-index: 40;
    min-width: 220px;
    padding: 4px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    box-shadow: var(--shadow-2);
  }
  .menu button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    width: 100%;
    min-height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: var(--surface-2);
    outline: none;
  }
  .menu button[aria-checked='true'] {
    font-weight: 600;
    color: var(--accent-strong);
  }
  .menu small {
    color: var(--ink-2);
    font-weight: 400;
  }
</style>
