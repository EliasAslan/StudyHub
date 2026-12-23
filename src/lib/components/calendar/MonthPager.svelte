<script>
  /**
   * Months side by side. The month follows the fingers one to one (trackpad,
   * touch, or the mouse on an empty spot), the next one comes in beside it, and
   * letting go snaps to whole months. One gesture turns one page at most.
   * The months left and right exist only while something moves.
   */
  import { createEventDispatcher, onMount, onDestroy, tick } from 'svelte';
  import { dateKey, startOfWeek } from '../../data/dates.js';
  import { hapticTap } from '../../services/vfx.js';
  import SpatialMonthGrid from './SpatialMonthGrid.svelte';
  import { easeOutCubic, isDiscreteMouseWheel, normalizeWheelDelta } from './wheelPhysics.js';
  import { pagerTarget, rubberband } from './spatialCalendar.js';

  export let year;
  export let month;
  export let weekdayLabels = [];
  export let selected = '';
  export let appStateData = null;
  export let entriesForFn = () => [];
  export let dayMenuFn = () => ({ label: '', items: () => [] });

  const dispatch = createEventDispatcher();
  let viewport;
  let track;
  let moving = false;
  let pos = 0;
  let raf = 0;
  let going = 0; // page the running animation leads to: -1 | 0 | 1
  let wheelTimer = 0;
  // The rest of a flick after its page has turned: ignored until it dies down.
  let swallow = false;
  let swallowTimer = 0;
  let lastWheel = 0;
  let samples = [];
  let pointer = null;

  $: pages = (moving ? [-1, 0, 1] : [0]).map((offset) => {
    const first = new Date(year, month + offset, 1);
    return { offset, year: first.getFullYear(), month: first.getMonth(), key: `${first.getFullYear()}-${first.getMonth()}`, start: dateKey(startOfWeek(first)) };
  });

  const width = () => viewport?.clientWidth || 1;
  const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function setPos(px) {
    pos = px;
    if (track) track.style.transform = px ? `translate3d(${px}px, 0, 0)` : '';
  }

  function wake() {
    if (!moving) moving = true;
  }

  function follow(px) {
    wake();
    const w = width();
    // Past the neighbour there is nothing yet: it gives way a little and stops.
    setPos(Math.abs(px) <= w ? px : Math.sign(px) * w + rubberband(px - Math.sign(px) * w, w * 0.2));
    samples = [...samples.slice(-5), { at: performance.now(), px }];
  }

  /** Pixels per millisecond over the last moment of the gesture. */
  function speed() {
    const now = performance.now();
    const recent = samples.filter((s) => now - s.at < 110);
    if (recent.length < 2) return 0;
    const a = recent[0];
    const b = recent[recent.length - 1];
    return b.at > a.at ? (b.px - a.px) / (b.at - a.at) : 0;
  }

  function settle() {
    slideTo(pagerTarget(pos, width(), speed()));
  }

  function slideTo(page) {
    cancelAnimationFrame(raf);
    samples = [];
    going = page;
    const from = pos;
    const to = -page * width();
    if (page) hapticTap(6);
    if (reduced() || from === to) return arrive();
    wake();
    const duration = Math.max(190, Math.min(380, (Math.abs(to - from) / width()) * 420));
    const start = performance.now();
    const frame = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setPos(from + (to - from) * easeOutCubic(t));
      if (t < 1) raf = requestAnimationFrame(frame);
      else arrive();
    };
    raf = requestAnimationFrame(frame);
  }

  async function arrive() {
    cancelAnimationFrame(raf);
    raf = 0;
    const page = going;
    going = 0;
    if (page) dispatch('turn', page);
    // New month in the middle and the track back at 0 land in the same picture.
    moving = false;
    await tick();
    if (!moving) setPos(0);
  }

  /** For arrows, keys and buttons. A second call while sliding goes one further. */
  export async function turn(page) {
    if (raf) await arrive();
    wake();
    await tick();
    slideTo(page);
  }

  function onWheel(event) {
    if (event.ctrlKey || event.metaKey) return; // zoom, CalendarWorkspace.svelte
    event.preventDefault();
    event.stopPropagation();
    const primary = Math.abs(event.deltaX) >= Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!primary) return;
    if (isDiscreteMouseWheel(event, primary)) {
      if (!raf) turn(primary > 0 ? 1 : -1);
      return;
    }
    const delta = normalizeWheelDelta(event, primary);
    const size = Math.abs(delta);
    if (swallow) {
      const pushedAgain = size > lastWheel * 1.8 + 6 && !raf;
      lastWheel = size;
      clearTimeout(swallowTimer);
      swallowTimer = setTimeout(() => (swallow = false), 90);
      if (!pushedAgain) return;
      swallow = false;
    }
    if (raf) {
      if (going) return;
      cancelAnimationFrame(raf); // caught while springing back
      raf = 0;
    }
    follow(pos - delta);
    clearTimeout(wheelTimer);
    // Half way over: the page turns at once, the rest of the flick is spent.
    if (Math.abs(pos) > width() * 0.42 || (size < lastWheel * 0.8 && pagerTarget(pos, width(), speed()))) {
      swallow = true;
      swallowTimer = setTimeout(() => (swallow = false), 90);
      settle();
    } else wheelTimer = setTimeout(settle, 90);
    lastWheel = size;
  }

  function onPointerDown(event) {
    if (pointer || (event.pointerType !== 'touch' && event.button !== 0)) return;
    if (event.pointerType !== 'touch' && event.target.closest?.('button, .entry')) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, from: 0, held: false };
  }

  function onPointerMove(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.held) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        pointer = null;
        return;
      }
      if (Math.abs(dx) < 8 || going) return;
      cancelAnimationFrame(raf);
      raf = 0;
      pointer = { ...pointer, held: true, x: event.clientX, from: pos };
      viewport.setPointerCapture?.(event.pointerId);
      window.getSelection?.()?.removeAllRanges();
      return;
    }
    follow(pointer.from + dx);
  }

  function onPointerUp(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const { held } = pointer;
    pointer = null;
    if (!held) return;
    // The click that ends a drag must not open anything.
    const stop = (e) => {
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 60);
    settle();
  }

  onMount(() => viewport.addEventListener('wheel', onWheel, { passive: false }));
  onDestroy(() => {
    cancelAnimationFrame(raf);
    clearTimeout(wheelTimer);
    clearTimeout(swallowTimer);
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="pager"
  class:held={pointer?.held}
  bind:this={viewport}
  on:pointerdown={onPointerDown}
  on:pointermove={onPointerMove}
  on:pointerup={onPointerUp}
  on:pointercancel={onPointerUp}
>
  <div class="track" class:moving bind:this={track}>
    {#each pages as page (page.key)}
      <div class="page" style:left="{page.offset * 100}%" inert={page.offset !== 0 || undefined} aria-hidden={page.offset !== 0 || undefined}>
        <SpatialMonthGrid
          fixed
          firstWeekStart={page.start}
          year={page.year}
          month={page.month}
          {weekdayLabels}
          {selected}
          {appStateData}
          {entriesForFn}
          {dayMenuFn}
          on:select
          on:entryClick
          on:dayClick
          on:openDay
          on:openWeek
        />
      </div>
    {/each}
  </div>
</div>

<style>
  .pager {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    touch-action: pan-y;
  }
  .track {
    position: absolute;
    inset: 0;
  }
  .track.moving {
    will-change: transform;
  }
  .page {
    position: absolute;
    top: 0;
    bottom: 0;
    display: flex;
    width: 100%;
    border-right: 1px solid var(--rule-strong);
  }
  .held {
    cursor: grabbing;
  }
  .held .page {
    pointer-events: none;
  }
</style>
