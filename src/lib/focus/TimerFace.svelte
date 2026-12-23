<script context="module">
  export const FACES = [
    { id: 'ring', label: 'Ring' },
    { id: 'digits', label: 'Grosse Ziffern' },
    { id: 'wave', label: 'Welle' },
    { id: 'square', label: 'Quadrat' },
    { id: 'bar', label: 'Balken' },
    { id: 'calm', label: 'Ruhige Fläche' },
  ];
</script>

<script>
  /** The clock in one of its forms. `calm` tints the card itself (Focus.svelte). */
  export let face = 'ring';
  export let clock = '25:00';
  export let label = '';
  export let progress = 0;
  export let isBreak = false;

  const uid = `face-${Math.random().toString(36).slice(2, 8)}`;
  const SWELL = 'M0 0 Q30 -9 60 0 T120 0 T180 0 T240 0 T300 0 T360 0 V260 H0 Z';
  $: framed = face === 'ring' || face === 'wave' || face === 'square';
</script>

<div class="face face-{face}" class:framed class:is-break={isBreak} style:--part={progress / 100}>
  {#if framed}
    <svg viewBox="0 0 240 240" aria-hidden="true">
      {#if face === 'square'}
        <path class="track" d="M120 12 H196 A32 32 0 0 1 228 44 V196 A32 32 0 0 1 196 228 H44 A32 32 0 0 1 12 196 V44 A32 32 0 0 1 44 12 Z" />
        <path class="line" class:empty={progress <= 0} pathLength="100" d="M120 12 H196 A32 32 0 0 1 228 44 V196 A32 32 0 0 1 196 228 H44 A32 32 0 0 1 12 196 V44 A32 32 0 0 1 44 12 Z" />
      {:else if face === 'wave'}
        <clipPath id={uid}><circle cx="120" cy="120" r="107" /></clipPath>
        <g clip-path="url(#{uid})">
          <g class="level">
            <path class="swell back" d={SWELL} />
            <path class="swell" d={SWELL} />
          </g>
        </g>
        <circle class="track" cx="120" cy="120" r="109" />
      {:else}
        <circle class="track" cx="120" cy="120" r="108" />
        <circle class="line" class:empty={progress <= 0} pathLength="100" cx="120" cy="120" r="108" transform="rotate(-90 120 120)" />
      {/if}
    </svg>
  {/if}
  <div class="reading">
    <span class="clock mono" class:long={clock.length > 5} role="timer" aria-live="off" aria-label={`${clock} verbleibend`}>{clock}</span>
    {#if face === 'digits' || face === 'bar'}<span class="bar" aria-hidden="true"><i></i></span>{/if}
    {#if label}<span class="clock-label">{label}</span>{/if}
  </div>
</div>

<style>
  .face {
    --face-colour: var(--accent);
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    container-type: inline-size;
  }
  .face.is-break {
    --face-colour: var(--ok);
  }
  .framed {
    aspect-ratio: 1;
  }
  .face > * {
    grid-area: 1 / 1;
  }
  svg {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .track,
  .line {
    fill: none;
    stroke-width: 5;
  }
  .track {
    stroke: color-mix(in srgb, var(--ink) 11%, transparent);
  }
  .line {
    stroke: var(--face-colour);
    stroke-linecap: round;
    stroke-dasharray: 100;
    stroke-dashoffset: calc(100 * (1 - var(--part)));
    transition: stroke-dashoffset 900ms var(--ease-out);
  }
  .line.empty {
    opacity: 0;
  }
  /* The water rises from the bottom of the circle to its top. */
  .level {
    transform: translateY(calc(238px - 222px * var(--part)));
    transition: transform 1s linear;
  }
  .swell {
    fill: color-mix(in srgb, var(--face-colour) 24%, transparent);
    animation: swell 9s linear infinite;
  }
  .swell.back {
    fill: color-mix(in srgb, var(--face-colour) 14%, transparent);
    animation-duration: 14s;
    animation-direction: reverse;
  }
  @keyframes swell {
    to {
      transform: translateX(-120px);
    }
  }
  .reading {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
  }
  /* The size follows the face, so the digits never touch its edge. */
  .clock {
    font-family: var(--font-mono);
    font-size: 21cqw;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .clock.long {
    font-size: 17cqw;
  }
  .face-digits .clock,
  .face-calm .clock {
    font-size: min(27cqw, 12rem);
  }
  .face-digits .clock.long,
  .face-calm .clock.long {
    font-size: min(22cqw, 10rem);
  }
  .face-calm .clock {
    font-weight: 300;
  }
  .face-bar .clock {
    font-size: min(16cqw, 7rem);
  }
  .bar {
    width: min(260px, 70%);
    height: 3px;
    margin-top: 18px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--ink) 11%, transparent);
    overflow: hidden;
  }
  .face-bar .bar {
    width: 100%;
    height: 14px;
    margin-top: 24px;
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--face-colour);
    transform: translateX(calc(-100% + 100% * var(--part)));
    transition: transform 1s linear;
  }
  .clock-label {
    margin-top: 12px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-weight: 500;
  }
  @media (prefers-reduced-motion: reduce) {
    .line,
    .level,
    .bar i {
      transition: none;
    }
    .swell {
      animation: none;
    }
  }
</style>
