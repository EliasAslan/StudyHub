/**
 * Lightweight, prefers-reduced-motion-aware GSAP choreography helpers.
 * Strictly animates composite-only properties (transform, opacity, subtle blur <= 4px).
 * Every helper kills in-flight tweens on re-trigger and returns a cleanup handle.
 */
import gsap from 'gsap';

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

function resolveTargets(container, selectors) {
  if (!container) return [];
  if (Array.isArray(selectors)) {
    const out = [];
    for (const entry of selectors) {
      if (!entry) continue;
      if (typeof entry === 'string') {
        out.push(...container.querySelectorAll(entry));
      } else if (entry instanceof Element) {
        out.push(entry);
      }
    }
    return out;
  }
  if (typeof selectors === 'string' && selectors.trim()) {
    return [...container.querySelectorAll(selectors)];
  }
  return [...container.children];
}

/**
 * Restrained non-uniform lead/support entrance wave (total <= 280ms).
 * Never blocks interaction; clears inline styles on settle.
 */
export function animateEntrance(container, selectors = null, opts = {}) {
  const targets = resolveTargets(container, selectors);
  if (!targets.length) return () => {};

  gsap.killTweensOf(targets);

  if (prefersReducedMotion()) {
    const tween = gsap.fromTo(
      targets,
      { opacity: 0 },
      {
        opacity: 1,
        duration: 0.14,
        ease: 'power2.out',
        clearProps: 'opacity',
      },
    );
    return () => {
      tween.kill();
      gsap.set(targets, { clearProps: 'opacity' });
    };
  }

  const maxAnimated = opts.maxAnimated ?? 6;
  const active = targets.slice(0, maxAnimated);
  const rest = targets.slice(maxAnimated);
  const tl = gsap.timeline({
    defaults: { ease: 'power3.out' },
  });

  // Non-uniform shrinking delays so the group reads as a wave, not a metronome.
  const offsets = [0, 0.04, 0.072, 0.096, 0.114, 0.128];

  active.forEach((el, index) => {
    const isLead = index === 0;
    const y = isLead ? (opts.leadY ?? 10) : (opts.supportY ?? 6);
    const duration = isLead ? 0.22 : 0.18;
    const at = offsets[index] ?? 0.128;
    tl.fromTo(
      el,
      { opacity: 0, y },
      { opacity: 1, y: 0, duration, clearProps: 'transform,opacity' },
      at,
    );
  });

  if (rest.length) {
    tl.fromTo(
      rest,
      { opacity: 0 },
      { opacity: 1, duration: 0.16, clearProps: 'opacity' },
      0.12,
    );
  }

  return () => {
    tl.kill();
    gsap.set(targets, { clearProps: 'transform,opacity' });
  };
}

/**
 * Crisp directional + subtle blur cross-morph for state swaps inside a container.
 * dir: 1 (forward), -1 (back), 0 (in-place cross-morph).
 */
export function morphSwap(el, dir = 1, opts = {}) {
  if (!el) return () => {};
  gsap.killTweensOf(el);

  if (prefersReducedMotion()) {
    const tween = gsap.fromTo(
      el,
      { opacity: 0 },
      { opacity: 1, duration: 0.14, ease: 'power2.out', clearProps: 'opacity' },
    );
    return () => {
      tween.kill();
      gsap.set(el, { clearProps: 'opacity' });
    };
  }

  const distance = opts.distance ?? 10;
  const blur = Math.min(4, opts.blur ?? 3);
  const tween = gsap.fromTo(
    el,
    {
      opacity: 0,
      x: dir * distance,
      scale: 0.985,
      filter: blur > 0 ? `blur(${blur}px)` : 'none',
    },
    {
      opacity: 1,
      x: 0,
      scale: 1,
      filter: 'blur(0px)',
      duration: opts.duration ?? 0.22,
      ease: 'power3.out',
      clearProps: 'transform,opacity,filter',
    },
  );

  return () => {
    tween.kill();
    gsap.set(el, { clearProps: 'transform,opacity,filter' });
  };
}

/**
 * Smooth spring-like power3.out reveal for inline trays and popovers.
 * Starts from scale(0.97) + y(6) + opacity(0) — never scale(0).
 */
export function trayReveal(el, opts = {}) {
  if (!el) return () => {};
  gsap.killTweensOf(el);

  if (prefersReducedMotion()) {
    const tween = gsap.fromTo(
      el,
      { opacity: 0 },
      { opacity: 1, duration: 0.14, ease: 'power2.out', clearProps: 'opacity' },
    );
    return () => {
      tween.kill();
      gsap.set(el, { clearProps: 'opacity' });
    };
  }

  const tween = gsap.fromTo(
    el,
    {
      opacity: 0,
      y: opts.y ?? 6,
      scale: opts.scale ?? 0.97,
    },
    {
      opacity: 1,
      y: 0,
      scale: 1,
      duration: opts.duration ?? 0.22,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    },
  );

  return () => {
    tween.kill();
    gsap.set(el, { clearProps: 'transform,opacity' });
  };
}

/**
 * Tactile commit/completion stamp pop (scale 0.9 -> 1.06 -> 1).
 */
export function stampPop(el, opts = {}) {
  if (!el || prefersReducedMotion()) return () => {};
  gsap.killTweensOf(el);

  const tl = gsap.timeline();
  tl.fromTo(
    el,
    { scale: opts.from ?? 0.9 },
    { scale: opts.peak ?? 1.06, duration: 0.11, ease: 'power2.out' },
  ).to(el, {
    scale: 1,
    duration: 0.16,
    ease: 'power3.out',
    clearProps: 'transform',
  });

  return () => {
    tl.kill();
    gsap.set(el, { clearProps: 'transform' });
  };
}
