// Card colours derived from a photo's average colour. Pure functions.

export const MIN_CONTRAST = 4.5;

// Used as is when the photo has no colour.
const DUSK = {
  photo: '#3f4a6b',
  glass: 'rgba(30, 36, 62, 0.76)',
  solid: 'rgb(30, 36, 62)',
  border: 'rgba(214, 205, 232, 0.28)',
  shadow: 'rgba(16, 20, 44, 0.45)',
  text: '#ffffff',
  muted: '#d6d9ea',
  ribbon: '#f4a981',
  button: '#f8dcc9',
  buttonText: '#1e243e',
};

export function parseHex(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex ?? '');
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function toHsl([r, g, b]) {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h, s, l) {
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [channel(0), channel(8), channel(4)];
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** What `rgb` at `alpha` looks like in front of `behind`. */
export const blend = (rgb, alpha, behind) => rgb.map((v, i) => v * alpha + behind[i] * (1 - alpha));

const css = (rgb, alpha) => (alpha === undefined ? `rgb(${rgb.join(', ')})` : `rgba(${rgb.join(', ')}, ${alpha})`);

export function themeFor(photoColour) {
  const photo = parseHex(photoColour);
  if (!photo) return { ...DUSK };

  const [h, s] = toHsl(photo);
  const pale = luminance(photo) > 0.4;
  const tone = (saturation, l) => fromHsl(h, Math.min(s * 1.2, saturation), l);
  // A warm accent stands out on dark glass; pale glass uses the photo's own hue.
  const accent = h >= 70 && h < 170 ? 45 : 24;

  const c = pale
    ? {
        glass: tone(0.3, 0.955), border: [255, 255, 255], shadow: tone(0.36, 0.23),
        text: tone(0.45, 0.13), muted: tone(0.24, 0.27),
        ribbon: tone(0.5, 0.35), button: tone(0.57, 0.18), buttonText: [255, 255, 255],
      }
    : {
        glass: tone(0.36, 0.17), border: tone(0.36, 0.86), shadow: tone(0.47, 0.11),
        text: [255, 255, 255], muted: tone(0.32, 0.88),
        ribbon: fromHsl(accent, 0.82, 0.73), button: fromHsl(accent, 0.75, 0.88), buttonText: tone(0.36, 0.17),
      };

  // The photo's colour says nothing about the corner behind the card, so check
  // against the worst thing that could be there: white behind dark glass, black
  // behind pale glass. Thicken the glass until the weaker text still passes.
  const worst = pale ? [0, 0, 0] : [255, 255, 255];
  let alpha = 0.76;
  while (alpha < 1 && contrast(c.muted, blend(c.glass, alpha, worst)) < MIN_CONTRAST) {
    alpha = Math.min(1, Math.round((alpha + 0.02) * 100) / 100);
  }

  return {
    photo: css(photo),
    glass: css(c.glass, alpha),
    solid: css(c.glass),
    border: css(c.border, pale ? 0.8 : 0.28),
    shadow: css(c.shadow, pale ? 0.28 : 0.45),
    text: css(c.text),
    muted: css(c.muted),
    ribbon: css(c.ribbon),
    button: css(c.button),
    buttonText: css(c.buttonText),
  };
}
