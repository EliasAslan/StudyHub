<script>
  /**
   * One canvas for a focus scene. It draws at most 30 pictures a second, stops
   * in a hidden tab, lowers its resolution on a slow device, and shows a single
   * still picture when motion is reduced or `still` is set (previews).
   */
  import { onMount } from 'svelte';
  import { createScene, SCENE_COLOURS } from './scenes.js';

  export let scene = 'none';
  export let still = false;
  /** The round is paused: everything slows down. */
  export let slow = false;

  const FRAME = 1000 / 30;
  let canvas;
  let ready = false;
  let dark = false;
  let calm = false;
  let drawing = null;
  let size = { w: 0, h: 0 };
  let scale = 1;
  let frame = 0;
  let last = 0;
  let time = 0;
  let speed = 1;
  let costs = [];

  $: if (ready) setup(scene, dark, still || calm);

  /** Previews look the same every time, a running scene does not. */
  function seeded() {
    let seed = 7;
    return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  }

  function setup() {
    cancelAnimationFrame(frame);
    const colours = SCENE_COLOURS[scene]?.[dark ? 'dark' : 'light'];
    const box = canvas.getBoundingClientRect();
    if (!colours || !box.width) {
      drawing = null;
      return;
    }
    // A preview is a small window onto the full picture.
    const zoom = still ? 4 : 1;
    size = { w: box.width * zoom, h: box.height * zoom };
    const dots = Math.min(window.devicePixelRatio || 1, still ? 2 : 1.5) * scale;
    canvas.width = Math.round(box.width * dots);
    canvas.height = Math.round(box.height * dots);
    canvas.getContext('2d').setTransform(dots / zoom, 0, 0, dots / zoom, 0, 0);
    drawing = createScene(scene, size, colours.ink, still ? seeded() : Math.random);
    paint(0);
    if (!still && !calm) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  function paint(dt) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size.w, size.h);
    drawing.draw(ctx, time, dt);
  }

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const passed = now - last;
    if (passed < FRAME - 3) return;
    last = now;
    speed += ((slow ? 0.18 : 1) - speed) * 0.05;
    const dt = Math.min(passed, 100) / 1000 * speed;
    time += dt;
    const start = performance.now();
    paint(dt);
    watchCost(performance.now() - start);
  }

  /** Drawing takes too long: half the resolution first, then a still picture. */
  function watchCost(ms) {
    costs.push(ms);
    if (costs.length < 45) return;
    const mean = costs.reduce((a, b) => a + b, 0) / costs.length;
    costs = [];
    if (mean < 14) return;
    if (scale === 1) {
      scale = 0.5;
      setup();
    } else calm = true;
  }

  function touch(event) {
    if (!drawing?.touch || still || calm) return;
    if (event.target?.closest?.('button, a, input, select, textarea, .look-panel')) return;
    drawing.touch(event.clientX / size.w, event.clientY / size.h, time);
  }

  onMount(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const readMotion = () => (calm = !!motion?.matches);
    const readTheme = () => (dark = document.documentElement.dataset.theme === 'dark');
    readMotion();
    readTheme();
    ready = true;
    motion?.addEventListener?.('change', readMotion);
    const themes = new MutationObserver(readTheme);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const sizes = new ResizeObserver(() => {
      const box = canvas.getBoundingClientRect();
      if (Math.abs(box.width - size.w) > 1 || Math.abs(box.height - size.h) > 1) setup();
    });
    if (!still) sizes.observe(canvas);
    const visibility = () => {
      cancelAnimationFrame(frame);
      if (document.hidden || still || calm || !drawing) return;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(frame);
      motion?.removeEventListener?.('change', readMotion);
      themes.disconnect();
      sizes.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    };
  });
</script>

<svelte:window on:pointerdown={touch} />

<canvas bind:this={canvas} class="scene" aria-hidden="true" style:background={SCENE_COLOURS[scene]?.[dark ? 'dark' : 'light'].bg}></canvas>

<style>
  .scene {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
    animation: scene-in 260ms var(--ease-out);
  }
  @keyframes scene-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .scene {
      animation: none;
    }
  }
</style>
