<script>
  /** Picks the form of the timer and, on its own, the surroundings in fullscreen. */
  import { updatePomodoroPrefs } from '../services/pomodoroEngine.js';
  import { SCENES } from './scenes.js';
  import { FACES } from './TimerFace.svelte';
  import FocusScene from './FocusScene.svelte';

  export let prefs;
  const uid = `fl-${Math.random().toString(36).slice(2, 8)}`;
  $: face = prefs.timerTheme || 'ring';
  $: scene = prefs.focusScene || 'none';
</script>

<div class="pick">
  <strong id="{uid}-face">Aussehen des Timers</strong>
  <div class="options" role="group" aria-labelledby="{uid}-face">
    {#each FACES as f (f.id)}
      <button type="button" class="option" aria-pressed={face === f.id} on:click={() => updatePomodoroPrefs({ timerTheme: f.id })}>
        <span class="thumb" aria-hidden="true">
          <svg viewBox="0 0 72 44">
            {#if f.id === 'ring'}
              <circle class="t" cx="36" cy="22" r="15" /><path class="l" d="M36 7a15 15 0 1 1-14.3 10.4" />
            {:else if f.id === 'square'}
              <rect class="t" x="21" y="7" width="30" height="30" rx="6" /><path class="l" d="M36 7h9a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H27a6 6 0 0 1-6-6" />
            {:else if f.id === 'wave'}
              <circle class="t" cx="36" cy="22" r="15" /><path class="f" d="M21.3 24q5-3 9.8 0t9.8 0 9.8 0A15 15 0 0 1 21.3 24z" />
            {:else if f.id === 'bar'}
              <rect class="t0" x="12" y="19" width="48" height="6" rx="3" /><rect class="f0" x="12" y="19" width="30" height="6" rx="3" />
            {:else if f.id === 'calm'}
              <rect class="f" x="0" y="20" width="72" height="24" />
            {/if}
            {#if f.id === 'digits' || f.id === 'calm'}<text x="36" y="28" text-anchor="middle">25</text>{/if}
          </svg>
        </span>
        <span>{f.label}</span>
      </button>
    {/each}
  </div>
</div>
<div class="pick">
  <strong id="{uid}-scene">Umgebung im Vollbild</strong>
  <div class="options" role="group" aria-labelledby="{uid}-scene">
    {#each SCENES as s (s.id)}
      <button type="button" class="option" aria-pressed={scene === s.id} on:click={() => updatePomodoroPrefs({ focusScene: s.id })}>
        <span class="thumb" aria-hidden="true">{#if s.id !== 'none'}<FocusScene scene={s.id} still />{/if}</span>
        <span>{s.label}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .pick {
    display: grid;
    gap: 10px;
    padding: 12px 0;
    border-top: 1px solid var(--rule);
  }
  .pick strong {
    font-size: var(--text-sm);
    font-weight: 500;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 10px;
  }
  .option {
    display: grid;
    gap: 5px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    text-align: center;
    cursor: pointer;
  }
  .thumb {
    position: relative;
    display: block;
    height: 60px;
    border: 1.5px solid var(--rule);
    border-radius: 9px;
    background: var(--surface-2);
    overflow: hidden;
    transition: border-color var(--motion-quick), transform 100ms var(--ease-out);
  }
  @media (hover: hover) and (pointer: fine) {
    .option:hover .thumb {
      border-color: var(--ink-3);
    }
  }
  .option:active .thumb {
    transform: scale(0.96);
  }
  .option[aria-pressed='true'] {
    color: var(--ink);
    font-weight: 600;
  }
  .option[aria-pressed='true'] .thumb {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .option:focus-visible {
    outline: none;
  }
  .option:focus-visible .thumb {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .t,
  .l {
    fill: none;
    stroke-width: 3;
  }
  .t {
    stroke: var(--rule-strong);
  }
  .l {
    stroke: var(--accent);
    stroke-linecap: round;
  }
  .t0 {
    fill: var(--rule-strong);
  }
  .f0 {
    fill: var(--accent);
  }
  .f {
    fill: color-mix(in srgb, var(--accent) 30%, transparent);
  }
  text {
    fill: var(--ink);
    font: 500 19px var(--font-mono);
  }
</style>
