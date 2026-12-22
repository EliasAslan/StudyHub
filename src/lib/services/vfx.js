/**
 * Lightweight, compositor-only micro-VFX utilities (Web Animations API).
 * Strictly respects prefers-reduced-motion and cleans up DOM nodes immediately.
 */

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Spawn a restrained 6-particle completion burst at viewport coordinates (x, y).
 * Matte dots radiate 14-20px and fade out in 360ms.
 */
export function spawnCompletionBurst(x, y, color = 'var(--accent)') {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;

  const host = document.createElement('div');
  host.style.cssText =
    `position:fixed;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:9999;`;
  document.body.appendChild(host);

  const count = 6;
  const animations = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.2 : -0.15);
    const dist = 14 + (i % 3) * 4;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;

    const dot = document.createElement('span');
    dot.style.cssText =
      `position:absolute;left:-2px;top:-2px;width:4px;height:4px;border-radius:50%;background:${color};will-change:transform,opacity;`;
    host.appendChild(dot);

    if (typeof dot.animate === 'function') {
      const anim = dot.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 0.95 },
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.35)`, opacity: 0 },
        ],
        { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
      );
      animations.push(anim.finished.catch(() => {}));
    }
  }

  Promise.all(animations).finally(() => host.remove());
  // Safety fallback cleanup
  setTimeout(() => host.remove(), 480);
}

/** Subtle silent micro-haptic tap on supported touch/laptop hardware. */
export function hapticTap(pattern = 8) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* ignore unsupported hardware */
  }
}

/** Gentle double-pulse haptic for completing a task or session. */
export function hapticSuccess() {
  hapticTap([10, 28, 12]);
}

