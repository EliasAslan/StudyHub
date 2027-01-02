/**
 * The surroundings of the focus fullscreen: quiet, slow, drawn on one canvas.
 * A scene knows nothing about the timer. `create` returns draw(time, dt); time
 * is in seconds and stands still when the scene should (FocusScene.svelte).
 */
export const SCENES = [
  { id: 'none', label: 'Ohne' },
  { id: 'water', label: 'Wasser' },
  { id: 'waves', label: 'Wellen' },
  { id: 'leaves', label: 'Blätter' },
  { id: 'particles', label: 'Lichtpunkte' },
];

/** Background and drawing colour ("r g b") per scene, harmonized with warm paper & charcoal ink. */
export const SCENE_COLOURS = {
  water: { light: { bg: '#eef2f1', ink: '45 96 92' }, dark: { bg: '#111818', ink: '132 184 178' } },
  waves: { light: { bg: '#eff1f4', ink: '58 88 122' }, dark: { bg: '#12161c', ink: '132 162 198' } },
  leaves: { light: { bg: '#f1f2ec', ink: '74 106 72' }, dark: { bg: '#141713', ink: '150 182 146' } },
  particles: { light: { bg: '#f4f2ec', ink: '122 104 74' }, dark: { bg: '#151412', ink: '206 188 156' } },
};

const TAU = Math.PI * 2;

export function createScene(id, size, ink, random = Math.random) {
  return (BUILDERS[id] || (() => null))(size, (alpha) => `rgb(${ink} / ${alpha})`, random);
}

const BUILDERS = { water, waves, leaves, particles };

/** Drops fall on still water; every drop sends out a few rings that thin out. */
function water(size, colour, random) {
  const LIFE = 11;
  let drops = [];
  let next = 0;
  const add = (x, y, born, strength = 1) => drops.push({ x, y, born, strength });
  // The still picture (and the first second) already shows rings on their way.
  for (const [x, y, age] of [[0.22, 0.68, 3], [0.78, 0.3, 5.5], [0.62, 0.86, 1.4]]) add(x, y, -age);
  return {
    touch: (x, y, time) => add(x, y, time, 1.3),
    draw(ctx, time) {
      if (time > next) {
        add(0.06 + random() * 0.88, 0.08 + random() * 0.86, time, 0.7 + random() * 0.4);
        next = time + 2.4 + random() * 2.6;
      }
      drops = drops.filter((d) => time - d.born < LIFE).slice(-9);
      const reach = Math.max(size.w, size.h) * 0.34;
      for (const drop of drops) {
        const age = time - drop.born;
        for (let ring = 0; ring < 4; ring += 1) {
          const own = age - ring * 0.75;
          if (own <= 0) continue;
          const part = own / LIFE;
          const radius = reach * (1 - (1 - part) ** 1.7);
          const alpha = 0.34 * drop.strength * (1 - part) ** 2.2 * (1 - ring * 0.2);
          if (alpha < 0.004) continue;
          ctx.beginPath();
          ctx.ellipse(drop.x * size.w, drop.y * size.h, radius, radius * 0.62, 0, 0, TAU);
          ctx.lineWidth = 0.8 + 2.4 * (1 - part);
          ctx.strokeStyle = colour(alpha);
          ctx.stroke();
        }
      }
    },
  };
}

/** Layers of long swells, the near ones lower, faster and a little stronger. */
function waves(size, colour) {
  const layers = [0, 1, 2, 3, 4];
  return {
    draw(ctx, time) {
      const step = Math.max(10, size.w / 90);
      for (const i of layers) {
        const base = size.h * (0.6 + i * 0.085) + Math.sin(time * 0.16 + i) * size.h * 0.008;
        const height = size.h * (0.02 + i * 0.004);
        const length = size.w * (0.62 - i * 0.055);
        const shift = time * (9 + i * 5) * (i % 2 ? -1 : 1);
        ctx.beginPath();
        ctx.moveTo(0, size.h);
        for (let x = 0; x <= size.w + step; x += step) {
          const a = ((x + shift) / length) * TAU;
          ctx.lineTo(x, base + Math.sin(a + i * 1.7) * height + Math.sin(a * 0.43 + i) * height * 0.8);
        }
        ctx.lineTo(size.w, size.h);
        ctx.closePath();
        ctx.fillStyle = colour(0.07 + i * 0.022);
        ctx.fill();
      }
    },
  };
}

/** Leaves cross the picture in a wind that swells and dies down again. */
function leaves(size, colour, random) {
  const count = Math.round(Math.min(26, 10 + size.w / 90));
  const items = Array.from({ length: count }, () => {
    const depth = 0.35 + random() * 0.65;
    return { x: random(), y: random(), depth, turn: random() * TAU, spin: (random() - 0.5) * 0.5, sway: random() * TAU };
  }).sort((a, b) => a.depth - b.depth);
  return {
    draw(ctx, time, dt) {
      const wind = 0.55 + 0.45 * Math.sin(time * 0.21) * Math.sin(time * 0.083 + 1);
      for (const leaf of items) {
        leaf.x += dt * leaf.depth * (0.012 + 0.026 * wind);
        leaf.y += dt * leaf.depth * (0.016 + 0.006 * Math.sin(time * 0.7 + leaf.sway));
        leaf.turn += dt * leaf.spin * (0.5 + wind);
        if (leaf.x > 1.06) leaf.x = -0.06;
        if (leaf.y > 1.06) {
          leaf.y = -0.06;
          leaf.x = random();
        }
        const long = 13 + 19 * leaf.depth;
        // Turning around its long axis makes the leaf narrower for a moment.
        const wide = long * 0.42 * (0.35 + 0.65 * Math.abs(Math.cos(time * 0.45 + leaf.sway)));
        ctx.save();
        ctx.translate(leaf.x * size.w + Math.sin(time * 0.6 + leaf.sway) * 14, leaf.y * size.h);
        ctx.rotate(leaf.turn);
        ctx.beginPath();
        ctx.moveTo(-long, 0);
        ctx.quadraticCurveTo(-long * 0.1, -wide * 1.5, long, 0);
        ctx.quadraticCurveTo(-long * 0.1, wide * 1.5, -long, 0);
        ctx.fillStyle = colour(0.1 + 0.26 * leaf.depth);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-long * 1.25, 0);
        ctx.lineTo(long * 0.8, 0);
        ctx.lineWidth = 1;
        ctx.strokeStyle = colour(0.16 + 0.2 * leaf.depth);
        ctx.stroke();
        ctx.restore();
      }
    },
  };
}

/** Quiet, matte sunlit dust motes drifting slowly upward — no artificial glow halos. */
function particles(size, colour, random) {
  const count = Math.round(Math.min(54, 18 + (size.w * size.h) / 36000));
  const items = Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    r: 0.9 + random() ** 2 * 1.9,
    speed: 0.003 + random() * 0.006,
    phase: random() * TAU,
    baseAlpha: 0.12 + random() * 0.18,
  }));
  return {
    draw(ctx, time, dt) {
      for (const dot of items) {
        dot.y -= dt * dot.speed;
        if (dot.y < -0.03) dot.y = 1.03;
        const x = dot.x * size.w + Math.sin(time * 0.14 + dot.phase) * 18;
        const y = dot.y * size.h;
        const drift = 0.75 + 0.25 * Math.sin(time * 0.35 + dot.phase);
        ctx.beginPath();
        ctx.arc(x, y, dot.r, 0, TAU);
        ctx.fillStyle = colour(dot.baseAlpha * drift);
        ctx.fill();
      }
    },
  };
}
