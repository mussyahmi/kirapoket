/*
 * The bottom bar's edge lens, ported from MariSolat (lib/kaca.ts): a
 * displacement map that bends what scrolls behind the capsule's rim, as iOS
 * 26's Liquid Glass does. Chromium only; Safari and Firefox get frost.
 */

/** How far the lens pulls at the very edge, in px. */
export const LENS_PULL_PX = 9;
/** Width of the bending band inside the rim, in px. */
const LENS_BAND_PX = 16;

/**
 * A data URL for feDisplacementMap: inside the band every pixel points
 * inward (red = x, green = y, 128 = no shift), so the content at the edge
 * looks magnified and curved like a lens.
 */
export function lensMap(w: number, h: number): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  const r = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = Math.min(Math.max(x + 0.5, r), w - r);
      const vx = x + 0.5 - cx;
      const vy = y + 0.5 - r;
      const dist = Math.hypot(vx, vy) || 1;
      const inside = r - dist;
      let dx = 0;
      let dy = 0;
      if (inside > 0 && inside < LENS_BAND_PX) {
        const k = (1 - inside / LENS_BAND_PX) ** 2;
        dx = (-vx / dist) * k;
        dy = (-vy / dist) * k;
      }
      const i = (y * w + x) * 4;
      img.data[i] = Math.round(128 + 127 * dx);
      img.data[i + 1] = Math.round(128 + 127 * dy);
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

/**
 * Only Chromium paints url(#svg-filter) in backdrop-filter. Safari accepts
 * the syntax and draws nothing, so CSS.supports can't be trusted;
 * userAgentData exists only in Chromium (Chrome on Android included, Chrome
 * on iOS, which is WebKit, not).
 */
export function canLens(): boolean {
  const uad = (
    navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }
  ).userAgentData;
  return !!uad?.brands?.some((b) => b.brand === "Chromium");
}
