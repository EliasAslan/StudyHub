<script>
  /**
   * All subject colours in one place (Einstellungen > Darstellung). Each row
   * shows the subject the way the calendar draws it; one row opens at a time.
   */
  import { appState, moduleColors, modulesByProgram, updateModule } from '../stores/app.js';
  import { toast } from '../stores/toast.js';
  import { DEFAULT_MODULE_ACCENT } from '../data/moduleColors.js';
  import ModuleColorPicker from './ModuleColorPicker.svelte';
  import Icon from './Icon.svelte';

  let openId = null;

  $: modules = $appState.modules || [];
  $: groups = ($appState.programs || [])
    .map((p) => ({ id: p.id, name: p.name, modules: $modulesByProgram.get(p.id) || [] }))
    .filter((g) => g.modules.length);
  $: chosen = modules.filter((m) => m.accent && m.accent.toLowerCase() !== DEFAULT_MODULE_ACCENT);
  // Two subjects in one colour are hard to tell apart in the week.
  $: twins = modules.filter((m) => modules.some((o) => o.id !== m.id && $moduleColors.get(o.id) === $moduleColors.get(m.id)));

  function allAutomatic() {
    const before = chosen.map((m) => ({ id: m.id, accent: m.accent }));
    for (const m of before) updateModule(m.id, { accent: DEFAULT_MODULE_ACCENT });
    toast('Alle Fachfarben automatisch', {
      action: { label: 'Rückgängig', fn: () => before.forEach((m) => updateModule(m.id, { accent: m.accent })) },
    });
  }
</script>

{#if modules.length}
  <section class="card section" id="settings-subject-colors" aria-labelledby="subject-colors-title">
    <div class="head">
      <div>
        <h2 id="subject-colors-title">Fachfarben</h2>
        <p class="sub">Gelten im Kalender, auf Heute, bei Hausaufgaben und Notizen, auf allen Geräten.</p>
      </div>
      {#if chosen.length}
        <button class="btn btn-xs btn-ghost" type="button" on:click={allAutomatic}>Alle automatisch</button>
      {/if}
    </div>
    {#if twins.length}
      <p class="twins">Gleiche Farbe: {twins.map((m) => m.title || m.code).join(', ')}</p>
    {/if}
    {#each groups as group (group.id)}
      {#if groups.length > 1}<p class="group">{group.name}</p>{/if}
      <ul class="subject-list">
        {#each group.modules as mod (mod.id)}
          <li class:open={openId === mod.id}>
            <button class="subject" type="button" aria-expanded={openId === mod.id} on:click={() => (openId = openId === mod.id ? null : mod.id)}>
              <span class="dot-swatch" style:background={$moduleColors.get(mod.id)} aria-hidden="true"></span>
              <span class="name">{mod.title || mod.code}</span>
              {#if mod.code && mod.title}<span class="code mono">{mod.code}</span>{/if}
              <span class="chev" aria-hidden="true"><Icon name="chevronDown" size={15} /></span>
            </button>
            {#if openId === mod.id}
              <div class="picker">
                <ModuleColorPicker value={mod.accent} label={`Farbe von ${mod.title || mod.code}`} onPick={(accent) => updateModule(mod.id, { accent })} />
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  </section>
{/if}

<style>
  .section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px 20px;
  }
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  h2 {
    font-size: 0.9375rem;
    font-weight: 600;
  }
  .sub,
  .twins {
    margin-top: 2px;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .twins {
    color: var(--warn);
    font-weight: 500;
  }
  .group {
    margin-top: 4px;
    color: var(--ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
  }
  .subject-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .subject-list li {
    position: relative;
  }
  .subject-list li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 24px;
    right: 0;
    height: 1px;
    background: var(--rule-soft);
    pointer-events: none;
  }
  .subject {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 6px 4px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: background-color var(--motion-quick);
  }
  @media (hover: hover) and (pointer: fine) {
    .subject:hover {
      background: var(--surface-soft);
    }
  }
  .subject:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .dot-swatch {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
  .chev {
    display: grid;
    place-items: center;
    color: var(--ink-3);
    transition: transform 180ms var(--ease-out);
  }
  .open .chev {
    transform: rotate(180deg);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--text-sm);
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .code {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .picker {
    padding: 8px 4px 12px 24px;
  }
  :global(:root[data-phone]) .section {
    border: 0;
    border-top: 1px solid var(--rule);
    border-radius: 0;
    background: transparent;
    padding: 16px 0 4px;
    box-shadow: none;
  }
  @media (pointer: coarse) {
    .subject {
      min-height: 48px;
    }
  }
</style>
