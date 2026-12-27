/**
 * The user's own accent colour. Any colour is allowed; what the app draws with
 * is a readable version of it. Lightness moves until text on the button and
 * coloured text on the page both keep their contrast, for light and for dark.
 */
export const CUSTOM_ACCENT_ID = 'custom';
export const isCustomAccent = (value) => /^#[0-9a-f]{6}$/i.test(String(value || ''));

function toRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function toHex(rgb) {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

export function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `share` of `a` (0 to 1), the rest `b`. */
export function mix(a, b, share) {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex(x.map((v, i) => v * share + y[i] * (1 - share)));
}

/** Move towards `pole` in small steps until the colour has `target` contrast to `ground`. */
function until(hex, pole, ground, target) {
  for (let share = 1; share >= 0; share -= 0.02) {
    const next = mix(hex, pole, share);
    if (contrast(next, ground) >= target) return next;
  }
  return pole;
}

/** The four accent tokens for light and dark, always readable. */
export function accentTokens(hex) {
  const accent = until(hex, '#000000', '#ffffff', 5);
  const soft = mix(accent, '#ffffff', 0.09);
  const darkAccent = until(hex, '#ffffff', '#1e1e1b', 7);
  const darkSoft = mix(darkAccent, '#1a1a18', 0.15);
  return {
    light: { accent, strong: until(accent, '#000000', soft, 7), soft, ink: '#ffffff' },
    dark: { accent: darkAccent, strong: until(darkAccent, '#ffffff', darkSoft, 8), soft: darkSoft, ink: mix(darkAccent, '#000000', 0.1) },
  };
}

/** The same tokens as a style sheet, so previews with data-accent="custom" work too. */
export function accentCss(hex) {
  const block = (selector, t) =>
    `${selector}{--accent:${t.accent};--accent-strong:${t.strong};--accent-soft:${t.soft};--accent-ink:${t.ink}}`;
  const { light, dark } = accentTokens(hex);
  return block(`[data-accent="${CUSTOM_ACCENT_ID}"]`, light) + block(`[data-theme="dark"][data-accent="${CUSTOM_ACCENT_ID}"]`, dark);
}
