<script>
  /** A password input with a button to show what was typed. */
  export let id;
  export let label;
  export let value = '';
  export let autocomplete = 'current-password';
  export let placeholder = '';
  export let minlength = undefined;
  export let maxlength = undefined;

  let shown = false;
</script>

<div class="field">
  <label for={id}>{label}</label>
  <div class="control">
    <input {id} class="input" type={shown ? 'text' : 'password'} bind:value {autocomplete} {placeholder} {minlength} {maxlength} autocapitalize="none" spellcheck="false" required />
    <button type="button" aria-label={shown ? `${label} verbergen` : `${label} anzeigen`} aria-pressed={shown} on:click={() => (shown = !shown)}>{shown ? 'Verbergen' : 'Anzeigen'}</button>
  </div>
</div>

<style>
  .control {
    position: relative;
    display: flex;
    align-items: center;
  }
  .control .input {
    padding-right: 88px;
  }
  button {
    position: absolute;
    right: 6px;
    min-height: 30px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  button:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
</style>
