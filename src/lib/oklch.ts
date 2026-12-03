/**
 * OKLCH to sRGB.
 *
 * The web client's palette is authored in OKLCH, which is why its shades hold
 * their richness when lightness moves (see the Systems block in globals.css).
 * Android has no OKLCH: Compose wants a packed ARGB int. So the colours have
 * to be converted exactly once, by a generator, rather than eyeballed into a
 * second palette that drifts.
 *
 * The conversion is the standard one: OKLCH to OKLab to LMS to linear sRGB to
 * gamma-encoded sRGB. Coefficients from Björn Ottosson's original derivation.
 */

export type Oklch = {
  /** Perceptual lightness, 0 to 1. */
  l: number;
  /** Chroma, 0 to about 0.4 in practice. */
  c: number;
  /** Hue in degrees. */
  h: number;
  /** 0 to 1. */
  alpha: number;
};

/**
 * Parses the CSS forms this codebase actually uses:
 * `oklch(0.58 0.207 35)` and `oklch(1 0 0 / 10%)`.
 *
 * Returns null for anything else, including `rgb(...)` and `calc(...)`, so a
 * caller can skip a property rather than emit a wrong colour. A silent
 * fallback to black would be worse than a missing token: the build would
 * stay green and the app would render wrong.
 */
export function parseOklch(value: string): Oklch | null {
  const m = value
    .trim()
    .match(
      /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+%?)\s*)?\)$/i,
    );
  if (!m) return null;

  const num = (raw: string): number =>
    raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw);

  const l = num(m[1]);
  const c = Number(m[2]);
  const h = Number(m[3]);
  const alpha = m[4] === undefined ? 1 : num(m[4]);

  if ([l, c, h, alpha].some((n) => !Number.isFinite(n))) return null;
  return { l, c, h, alpha };
}

/** Gamma-encodes one linear-light channel. */
function encodeSrgb(channel: number): number {
  return channel <= 0.0031308
    ? 12.92 * channel
    : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
}

export type Srgb = {
  r: number;
  g: number;
  b: number;
  alpha: number;
  /**
   * True when a channel fell outside 0..1 before clamping, meaning the colour
   * is outside the sRGB gamut and what comes back is an approximation.
   * Reported rather than hidden so the generator can refuse to ship a palette
   * that quietly shifted.
   */
  clipped: boolean;
  /**
   * How far outside 0..1 a channel went, in gamma-encoded units.
   *
   * A gamut flag, not a severity score. Encoding stretches values near zero,
   * so a linear channel that is barely negative reads as a large distance
   * here while being perceptually invisible. For "how different does it
   * actually look", compare in OKLab, which is what `gamutMapToSrgb` does.
   */
  clipDistance: number;
};

/** Converts to sRGB, clamping out-of-gamut channels and saying so. */
export function oklchToSrgb(color: Oklch): Srgb {
  const hRad = (color.h * Math.PI) / 180;
  const a = color.c * Math.cos(hRad);
  const bb = color.c * Math.sin(hRad);

  const lPrime = color.l + 0.3963377774 * a + 0.2158037573 * bb;
  const mPrime = color.l - 0.1055613458 * a - 0.0638541728 * bb;
  const sPrime = color.l - 0.089484178 * a - 1.291485548 * bb;

  const lLms = lPrime ** 3;
  const mLms = mPrime ** 3;
  const sLms = sPrime ** 3;

  const linear = [
    4.0767416621 * lLms - 3.3077115913 * mLms + 0.2309699292 * sLms,
    -1.2684380046 * lLms + 2.6097574011 * mLms - 0.3413193965 * sLms,
    -0.0041960863 * lLms - 0.7034186147 * mLms + 1.707614701 * sLms,
  ];

  let clipDistance = 0;
  const channels = linear.map((lin) => {
    const encoded = encodeSrgb(lin);
    if (encoded < 0) clipDistance = Math.max(clipDistance, -encoded);
    if (encoded > 1) clipDistance = Math.max(clipDistance, encoded - 1);
    return Math.min(1, Math.max(0, encoded));
  });

  return {
    r: Math.round(channels[0] * 255),
    g: Math.round(channels[1] * 255),
    b: Math.round(channels[2] * 255),
    alpha: color.alpha,
    clipped: clipDistance > 0,
    clipDistance,
  };
}

/** sRGB back to OKLab, needed to measure how far a clipped colour moved. */
function srgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const decode = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const [lr, lg, lb] = [decode(r), decode(g), decode(b)];

  const l = Math.cbrt(
    0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb,
  );
  const m = Math.cbrt(
    0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb,
  );
  const s = Math.cbrt(
    0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb,
  );

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Perceptual distance in OKLab. Below ~0.02 is not a visible difference. */
function deltaEOk(a: [number, number, number], b: [number, number, number]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export type MappedSrgb = Srgb & {
  /** Chroma actually used, after any reduction. */
  chroma: number;
  /** How much chroma the mapping gave up, in OKLCH chroma units. */
  chromaLost: number;
};

/**
 * Converts to sRGB the way a browser does.
 *
 * Seventeen of this palette's colours are outside sRGB, which is normal for
 * OKLCH authoring: on a wide-gamut display the browser shows them in P3, and
 * on an sRGB one it gamut-maps them.
 *
 * This is the CSS Color 4 algorithm: hold lightness and hue, binary-search
 * chroma down until the clipped result is within a just-noticeable difference
 * of the reduced colour.
 *
 * Worth knowing before anyone "simplifies" this into a clamp: for this
 * particular palette the two agree to within one unit in one channel, because
 * the out-of-gamut excursions are tiny in linear light even where
 * `clipDistance` looks large. The algorithm is here because it is the one
 * browsers run, so a future colour with real chroma behind it is handled the
 * same way on both clients. It is not here because today's palette needs it.
 */
export function gamutMapToSrgb(color: Oklch): MappedSrgb {
  const JND = 0.02;
  const EPSILON = 0.0001;

  const at = (c: number) => oklchToSrgb({ ...color, c });
  const labOf = (s: Srgb) => srgbToOklab(s.r / 255, s.g / 255, s.b / 255);
  const result = (s: Srgb, chroma: number): MappedSrgb => ({
    ...s,
    chroma,
    chromaLost: color.c - chroma,
  });

  if (color.l >= 1) {
    return result(
      { r: 255, g: 255, b: 255, alpha: color.alpha, clipped: false, clipDistance: 0 },
      0,
    );
  }
  if (color.l <= 0) {
    return result(
      { r: 0, g: 0, b: 0, alpha: color.alpha, clipped: false, clipDistance: 0 },
      0,
    );
  }

  const direct = at(color.c);
  if (!direct.clipped) return result(direct, color.c);

  // The clipped original is good enough when it is perceptually identical.
  const targetLab = (c: number) => {
    const hRad = (color.h * Math.PI) / 180;
    const a = c * Math.cos(hRad);
    const b = c * Math.sin(hRad);
    return [color.l, a, b] as [number, number, number];
  };
  if (deltaEOk(labOf(direct), targetLab(color.c)) < JND) {
    return result(direct, color.c);
  }

  let min = 0;
  let max = color.c;
  let minInGamut = true;
  let best = at(0);
  let bestChroma = 0;

  while (max - min > EPSILON) {
    const chroma = (min + max) / 2;
    const candidate = at(chroma);

    if (minInGamut && !candidate.clipped) {
      min = chroma;
      best = candidate;
      bestChroma = chroma;
      continue;
    }

    const distance = deltaEOk(labOf(candidate), targetLab(chroma));
    if (distance < JND) {
      best = candidate;
      bestChroma = chroma;
      if (JND - distance < EPSILON) break;
      minInGamut = false;
      min = chroma;
    } else {
      max = chroma;
    }
  }

  return result(best, bestChroma);
}

/**
 * `#AARRGGBB`, the order Compose's `Color(0xAARRGGBB)` expects. Always eight
 * digits, including a fully opaque `FF`, so the Kotlin side has one shape to
 * parse rather than two.
 */
export function toArgbHex(c: Srgb): string {
  const hex = (n: number) =>
    Math.round(n).toString(16).toUpperCase().padStart(2, "0");
  return `#${hex(c.alpha * 255)}${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}
