<script>
  /**
   * Markdown editor with live preview (see services/liveEditor.js). The
   * editor code loads on first use; until then a plain text area keeps the
   * note editable, so nothing is ever blocked on the download.
   */
  import { onDestroy, onMount, createEventDispatcher } from 'svelte';

  export let value = '';
  export let placeholder = '';
  export let label = 'Text';
  /** Return true when the key was handled (e.g. link suggestions). */
  export let onKeydown = null;
  /** The editor API once loaded: { getCaret, setCaret, focus, caretCoords }. */
  export let api = null;

  const dispatch = createEventDispatcher();
  let host;
  let editor = null;
  let failed = false;

  onMount(async () => {
    try {
      const { createLiveEditor } = await import('../services/liveEditor.js');
      if (!host) return;
      editor = createLiveEditor(host, {
        value,
        placeholder,
        label,
        onChange: (next, caret) => {
          value = next;
          dispatch('input', { value: next, caret });
        },
        onCaret: (caret) => dispatch('caret', { caret }),
        onKeydown: (event) => (onKeydown ? onKeydown(event) : false),
        onBlur: () => dispatch('blur'),
      });
      api = editor;
      dispatch('ready', editor);
    } catch {
      failed = true;
    }
  });

  // Changes from outside (template, inserted link) reach the editor.
  $: if (editor && value !== editor.getValue()) editor.setValue(value);

  onDestroy(() => editor?.destroy());
</script>

{#if failed}
  <textarea class="live-fallback" bind:value {placeholder} aria-label={label} on:input={() => dispatch('input', { value, caret: value.length })}></textarea>
{:else}
  <div class="live" bind:this={host}></div>
{/if}

<style>
  .live {
    min-height: 260px;
  }
  .live-fallback {
    width: 100%;
    min-height: 260px;
  }
  .live :global(.cm-editor) {
    font-family: var(--font-read);
    font-size: var(--text-lg);
    line-height: 1.75;
    color: var(--ink);
    background: transparent;
  }
  .live :global(.cm-editor.cm-focused) {
    outline: none;
  }
  .live :global(.cm-scroller) {
    font-family: var(--font-read);
    line-height: inherit;
  }
  .live :global(.cm-content) {
    padding: 4px 0 48px;
    caret-color: var(--ink);
  }
  .live :global(.cm-line) {
    padding: 0;
  }
  .live :global(.cm-placeholder) {
    color: var(--ink-3);
  }
  .live :global(.cm-selectionBackground) {
    background: var(--accent-soft) !important;
  }
  .live :global(.cm-focused .cm-selectionBackground) {
    background: color-mix(in srgb, var(--accent) 22%, transparent) !important;
  }
  .live :global(.cm-md-h1) {
    font-size: 1.75em;
    font-weight: 700;
    line-height: 1.3;
    padding-top: 0.4em !important;
  }
  .live :global(.cm-md-h2) {
    font-size: 1.4em;
    font-weight: 700;
    line-height: 1.35;
    padding-top: 0.35em !important;
  }
  .live :global(.cm-md-h3) {
    font-size: 1.18em;
    font-weight: 650;
    padding-top: 0.25em !important;
  }
  .live :global(.cm-md-h4) {
    font-weight: 650;
  }
  .live :global(.cm-md-strong) {
    font-weight: 700;
  }
  .live :global(.cm-md-em) {
    font-style: italic;
  }
  .live :global(.cm-md-strike) {
    text-decoration: line-through;
    color: var(--ink-3);
  }
  .live :global(.cm-md-code) {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.9em;
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--surface-2, rgb(0 0 0 / 0.05));
  }
  .live :global(.cm-md-fence) {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.9em;
    background: var(--surface-2, rgb(0 0 0 / 0.05));
  }
  .live :global(.cm-md-quote) {
    border-left: 3px solid var(--rule-strong, var(--rule));
    padding-left: 12px !important;
    color: var(--ink-2);
  }
  .live :global(.cm-md-wiki),
  .live :global(.cm-md-link) {
    color: var(--accent-strong, var(--accent));
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
    text-underline-offset: 2px;
  }
  .live :global(.cm-md-tag) {
    color: var(--accent-strong, var(--accent));
  }
  .live :global(.cm-md-bullet) {
    display: inline-block;
    width: 0.8em;
    color: var(--ink-3);
  }
  .live :global(.cm-md-check) {
    margin: 0 6px 0 0;
    vertical-align: -2px;
    cursor: pointer;
  }
</style>
