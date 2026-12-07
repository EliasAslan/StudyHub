<script>
  /** Draws the website's one right-click menu (see stores/contextMenu.js). */
  import { contextMenu, closeContextMenu } from '../stores/contextMenu.js';
  import ContextMenu from './ContextMenu.svelte';
</script>

{#if $contextMenu}
  {#key $contextMenu.key}
    <ContextMenu
      x={$contextMenu.x}
      y={$contextMenu.y}
      items={$contextMenu.items}
      label={$contextMenu.label}
      returnFocus={$contextMenu.from}
      onClose={closeContextMenu}
    />
  {/key}
{/if}
