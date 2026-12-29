/**
 * Regenerates `fixtures/tokens.json` from `src/app/globals.css`.
 *
 *   npm run fixtures
 *
 * The third fixture, and the first that is not about money. `cycle.json` and
 * `money.json` pin what the clients must compute; this one pins what they
 * must look like.
 *
 * The web client is the author. Its palette is written in OKLCH, which
 * Android cannot read, and its ramps are written in a comment, which nothing
 * can read. Rather than retype either into Kotlin and let the two drift, both
 * are extracted here and converted once.
 *
 * Deliberately NOT generated:
 *
 *   - Shadows. The web composes two shadows per level; Compose takes a single
 *     elevation in dp. A dp ladder is emitted instead, as a decision rather
 *     than a conversion, and it is listed in the divergences section so the
 *     difference is on the record.
 *   - Arrangement. Which component goes where is `docs/ui-patterns.md`, and
 *     it is prose because the answer differs per platform.
 */

import { readFileSync } from "node:fs";
import {
  parseOklch,
  gamutMapToSrgb,
  oklchToSrgb,
  toArgbHex,
} from "../src/lib/oklch.ts";

const CSS_PATH = "src/app/globals.css";
const css = readFileSync(CSS_PATH, "utf8");

/** Stops the build. A generator that guesses is worse than one that stops. */
function fail(what: string): never {
  throw new Error(
    `Could not read ${what} from ${CSS_PATH}. The generator reads that file's ` +
      `structure directly, so a rewrite there needs a matching change here.`,
  );
}

/** Fails loudly rather than letting an absent token become undefined. */
function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) fail(what);
  return value;
}

/** The body of a top-level block such as `:root { … }`. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) fail(`the ${selector} block`);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}") {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  fail(`the end of the ${selector} block`);
}

// ── Colours ────────────────────────────────────────────────────────────────

type ColorToken = {
  argb: string;
  /** The OKLCH this came from, so a diff shows the authored value too. */
  source: string;
  /** True when the authored colour is outside sRGB and was mapped. */
  gamutMapped: boolean;
};

function colorsFrom(selector: string): Record<string, ColorToken> {
  const body = block(selector);
  const out: Record<string, ColorToken> = {};

  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    const name = m[1].slice(2);
    const raw = m[2].trim();
    const parsed = parseOklch(raw);
    if (!parsed) continue; // shadows, calc(), rgb() — not colour tokens

    const mapped = gamutMapToSrgb(parsed);
    out[name] = {
      argb: toArgbHex(mapped),
      source: raw,
      gamutMapped: oklchToSrgb(parsed).clipped,
    };
  }

  if (Object.keys(out).length === 0) fail(`colours in ${selector}`);
  return out;
}

const light = colorsFrom(":root");
const dark = colorsFrom(".dark");

// Both themes must define the same names, or Android gets a theme with holes
// that only shows up when someone switches to dark at runtime.
const missingInDark = Object.keys(light).filter((k) => !(k in dark));
const missingInLight = Object.keys(dark).filter((k) => !(k in light));
if (missingInDark.length || missingInLight.length) {
  throw new Error(
    `Light and dark palettes disagree.\n` +
      `  only in :root → ${missingInDark.join(", ") || "none"}\n` +
      `  only in .dark → ${missingInLight.join(", ") || "none"}\n` +
      `Every colour needs both, or the Android theme has a hole in one mode.`,
  );
}

// ── Ramps, read from the Systems comment ───────────────────────────────────
//
// These are documented in prose rather than declared as custom properties, so
// the comment is the source and is parsed. If someone rewords it, this throws
// rather than silently shipping last week's ramp.

const systems = need(
  css.match(/── Systems ─+\s*([\s\S]*?)─{10,}\s*\*\//)?.[1],
  "the Systems comment block",
);

const spacingPx = need(
  systems.match(/=\s*([\d\s]+)px\./)?.[1],
  "the spacing ramp",
)
  .trim()
  .split(/\s+/)
  .map(Number);

const typeMatch = need(
  systems.match(/Type scale:\s*text-([a-z0-9\s]+?)\s*\(([\d\s]+)\)/),
  "the type scale",
);
const typeNames = typeMatch[1].trim().split(/\s+/);
const typeSizes = typeMatch[2].trim().split(/\s+/).map(Number);
if (typeNames.length !== typeSizes.length) {
  throw new Error(
    `The type scale lists ${typeNames.length} names but ${typeSizes.length} sizes.`,
  );
}

const opacity = need(systems.match(/Opacity:\s*([\d\s]+)\./)?.[1], "the opacity scale")
  .trim()
  .split(/\s+/)
  .map(Number);

// ── Radius and widths, read from @theme ────────────────────────────────────

const rootBody = block(":root");
const radiusBase =
  Number(need(rootBody.match(/--radius:\s*([\d.]+)rem/)?.[1], "--radius")) * 16;

const themeBody = block("@theme inline");
const radius: Record<string, number> = { none: 0 };
for (const m of themeBody.matchAll(
  /--radius-([a-z0-9]+):\s*(?:calc\(var\(--radius\)\s*\*\s*([\d.]+)\)|var\(--radius\)|([\d.]+)rem)/gi,
)) {
  // A plain rem value stands on its own; the rest scale --radius.
  const px = m[3] ? Number(m[3]) * 16 : radiusBase * (m[2] ? Number(m[2]) : 1);
  radius[m[1]] = Number(px.toFixed(2));
}
if (Object.keys(radius).length < 3) fail("the radius roles");

const containers: Record<string, number> = {};
for (const m of themeBody.matchAll(/--container-([a-z]+):\s*([\d.]+)rem/gi)) {
  containers[m[1]] = Number(m[2]) * 16;
}

// ── Output ─────────────────────────────────────────────────────────────────

const out = {
  note:
    "Generated from src/app/globals.css by scripts/gen-token-fixtures.ts. " +
    "Do not edit. Colours are #AARRGGBB, the order Compose's Color() reads. " +
    "Sizes are CSS pixels, which map 1:1 onto Android dp.",

  colors: { light, dark },

  spacing: spacingPx,
  typeScale: Object.fromEntries(typeNames.map((n, i) => [n, typeSizes[i]])),
  opacity,
  radius,
  containerWidths: containers,

  divergences: {
    elevation: {
      why:
        "The web pairs a soft cast shadow with a tighter ambient-occlusion " +
        "shadow at each level. Compose takes one elevation in dp and draws " +
        "its own shadow, so this is a judged equivalent, not a conversion. " +
        "Pick by z-position exactly as on the web.",
      dp: { e1: 1, e2: 3, e3: 6, e4: 12, e5: 24 },
    },
    touchTargetDp: {
      why:
        "The web enforces a 44px floor via pointer-coarse. Android's own " +
        "guidance is 48dp, and Compose's defaults assume it. The larger " +
        "floor wins on Android rather than importing the smaller one.",
      value: 48,
    },
  },
};

process.stdout.write(JSON.stringify(out, null, 2) + "\n");
