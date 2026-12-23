type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** on-surface and surface-container in tokens.css. */
const DARK_TEXT: Rgb = [27, 28, 28];
const DARKEST_LIGHT_SURFACE: Rgb = [239, 237, 237];

/** WCAG AA for text. */
const READABLE = 4.5;

export interface AccentTokens {
  '--color-primary': string;
  '--color-on-primary': string;
  '--color-primary-container': string;
  '--color-on-primary-container': string;
  '--color-primary-tint': string;
  '--color-on-primary-tint': string;
  '--color-primary-strong': string;
}

/**
 * Turns the accent colour of a business into every token that depends on it.
 * All pairs are readable, whatever colour the business picks.
 */
export function accentTokens(hex: string): AccentTokens {
  const accent = parse(hex);
  // White text if it is readable, otherwise dark text. A few mid tones work with
  // neither, so those are darkened a little until white does.
  const light = contrast(accent, WHITE) < READABLE && contrast(accent, DARK_TEXT) >= READABLE;
  const onPrimary = light ? DARK_TEXT : WHITE;
  const primary = light ? accent : darkenUntil(accent, WHITE, READABLE);

  const lighter = mix(primary, WHITE, 0.1);
  const hover =
    contrast(lighter, onPrimary) >= READABLE ? lighter : mix(primary, BLACK, light ? 0.05 : 0.1);

  const tint = mix(primary, WHITE, 0.9);
  return {
    '--color-primary': format(primary),
    '--color-on-primary': format(onPrimary),
    '--color-primary-container': format(hover),
    '--color-on-primary-container': format(onPrimary),
    '--color-primary-tint': format(tint),
    '--color-on-primary-tint': format(darkenUntil(primary, tint, 7)),
    '--color-primary-strong': format(darkenUntil(primary, DARKEST_LIGHT_SURFACE, READABLE)),
  };
}

export function contrastRatio(a: string, b: string): number {
  return contrast(parse(a), parse(b));
}

function parse(hex: string): Rgb {
  // Strict, because the result ends up in a style tag.
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error('An accent colour looks like #005136');
  const [, r = '', g = '', b = ''] = match;
  return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)];
}

const format = (color: Rgb) =>
  `#${color.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;

function mix(color: Rgb, other: Rgb, amount: number): Rgb {
  const part = (index: 0 | 1 | 2) =>
    Math.round(color[index] + (other[index] - color[index]) * amount);
  return [part(0), part(1), part(2)];
}

function darkenUntil(color: Rgb, background: Rgb, ratio: number): Rgb {
  for (let amount = 0; amount < 1; amount += 0.02) {
    const darker = mix(color, BLACK, amount);
    if (contrast(darker, background) >= ratio) return darker;
  }
  return BLACK;
}

function luminance(color: Rgb): number {
  const [r = 0, g = 0, b = 0] = color.map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
