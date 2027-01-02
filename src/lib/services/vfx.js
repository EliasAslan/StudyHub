/**
 * Lightweight, compositor-only micro-VFX, haptics, and subtle tactile audio.
 * Strictly respects prefers-reduced-motion and cleans up DOM nodes immediately.
 */

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

let audioCtx = null;
function getAudio() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

/** Whisper-quiet warm paper/wood tap when capturing an item or snapping a chip. */
export function playTactilePop() {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    /* ignore audio restrictions */
  }
}

/** Gentle, warm two-note harmonic chime when completing a task. */
export function playCompleteChime() {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25]; // C5 -> E5 warm major third
    notes.forEach((freq, i) => {
      const start = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  } catch {
    /* ignore audio restrictions */
  }
}

/**
 * Spawn a restrained ink-ring + 6 matte dots burst at viewport coordinates (x, y).
 * Radiates 16-24px and fades out in 380ms.
 */
export function spawnCompletionBurst(x, y, color = 'var(--accent)') {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;

  const host = document.createElement('div');
  host.style.cssText =
    `position:fixed;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:9999;`;
  document.body.appendChild(host);

  const animations = [];

  // Crisp expanding ink ring
  const ring = document.createElement('span');
  ring.style.cssText =
    `position:absolute;left:-10px;top:-10px;width:20px;height:20px;border-radius:50%;border:1.5px solid ${color};will-change:transform,opacity;`;
  host.appendChild(ring);
  if (typeof ring.animate === 'function') {
    const ringAnim = ring.animate(
      [
        { transform: 'scale(0.65)', opacity: 0.7 },
        { transform: 'scale(1.65)', opacity: 0 },
      ],
      { duration: 300, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' },
    );
    animations.push(ringAnim.finished.catch(() => {}));
  }

  const count = 6;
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
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 0.9 },
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.4)`, opacity: 0 },
        ],
        { duration: 320, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' },
      );
      animations.push(anim.finished.catch(() => {}));
    }
  }

  Promise.all(animations).finally(() => host.remove());
  setTimeout(() => host.remove(), 500);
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

/** Tactile commit pulse when creating/saving an entry. */
export function hapticCommit() {
  hapticTap([10, 18, 8]);
}

/** Gentle double-pulse haptic for completing a task or session. */
export function hapticSuccess() {
  hapticTap([10, 28, 12]);
}

