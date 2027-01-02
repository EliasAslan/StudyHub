<script>
  export let title = '';
  export let text = '';
  export let actionLabel = '';
  export let action = null;
  export let secondaryLabel = '';
  export let secondary = null;
</script>

<div class="empty">
  {#if $$slots.icon}
    <div class="empty-icon" aria-hidden="true">
      <slot name="icon" />
    </div>
  {/if}
  {#if title}<h2>{title}</h2>{/if}
  {#if text}<p class="muted">{text}</p>{/if}
  {#if (actionLabel && action) || (secondaryLabel && secondary)}
    <div class="row">
      {#if actionLabel && action}
        <button class="btn btn-primary" type="button" on:click={action}>{actionLabel}</button>
      {/if}
      {#if secondaryLabel && secondary}
        <button class="btn btn-ghost" type="button" on:click={secondary}>{secondaryLabel}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .empty-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-medium);
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .empty h2 {
    font-size: var(--text-base);
    font-weight: 600;
  }
  .empty p {
    font-size: var(--text-sm);
    max-width: 44ch;
    line-height: 1.55;
  }
  :global(:root[data-phone]) .empty {
    border: 0;
    background: transparent;
    padding: var(--space-5) 0;
  }
</style>
