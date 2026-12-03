import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  parseOklch,
  oklchToSrgb,
  gamutMapToSrgb,
  toArgbHex,
} from "./oklch.ts";

/**
 * The anchors here are sRGB primaries whose OKLCH coordinates are published,
 * not values this implementation produced. Asserting against its own output
 * would only prove it is consistent with itself.
 */

const parse = (css: string) => {
  const parsed = parseOklch(css);
  assert.ok(parsed, `failed to parse ${css}`);
  return parsed;
};

const rgb = (css: string) => {
  const { r, g, b } = oklchToSrgb(parse(css));
  return [r, g, b];
};

/** Channels are integers 0-255, so a tolerance of 1 is a rounding step. */
const close = (actual: number[], expected: number[], tolerance = 2) => {
  actual.forEach((v, i) => {
    assert.ok(
      Math.abs(v - expected[i]) <= tolerance,
      `channel ${i}: got ${v}, expected within ${tolerance} of ${expected[i]}`,
    );
  });
};

describe("parseOklch", () => {
  test("reads the three-component form", () => {
    assert.deepEqual(parse("oklch(0.58 0.207 35)"), {
      l: 0.58,
      c: 0.207,
      h: 35,
      alpha: 1,
    });
  });

  test("reads a percentage alpha, as the dark borders use", () => {
    assert.equal(parse("oklch(1 0 0 / 10%)").alpha, 0.1);
  });

  test("reads a decimal alpha, as the shadows use", () => {
    assert.equal(parse("oklch(0.15 0.02 55 / 0.1)").alpha, 0.1);
  });

  test("tolerates the whitespace a formatter may introduce", () => {
    assert.deepEqual(parse("  oklch(  0.5   0.1   200  /  50%  )  "), {
      l: 0.5,
      c: 0.1,
      h: 200,
      alpha: 0.5,
    });
  });

  test("returns null rather than guessing at a form it does not know", () => {
    for (const css of [
      "rgb(255 255 255 / 0.55)",
      "var(--primary)",
      "calc(var(--radius) * 1.4)",
      "oklch()",
      "#ffffff",
      "",
    ]) {
      assert.equal(parseOklch(css), null, `should not have parsed ${css}`);
    }
  });
});

describe("oklchToSrgb", () => {
  test("white and black are exact", () => {
    close(rgb("oklch(1 0 0)"), [255, 255, 255], 0);
    close(rgb("oklch(0 0 0)"), [0, 0, 0], 0);
  });

  test("zero chroma is always neutral, at every lightness", () => {
    for (let l = 0; l <= 1.0001; l += 0.05) {
      const [r, g, b] = rgb(`oklch(${l.toFixed(2)} 0 0)`);
      assert.equal(r, g, `L=${l.toFixed(2)} is not neutral`);
      assert.equal(g, b, `L=${l.toFixed(2)} is not neutral`);
    }
  });

  test("the sRGB primaries land where the published coordinates say", () => {
    close(rgb("oklch(0.62796 0.25768 29.234)"), [255, 0, 0]);
    close(rgb("oklch(0.86644 0.29483 142.495)"), [0, 255, 0]);
    close(rgb("oklch(0.45201 0.31321 264.052)"), [0, 0, 255]);
  });

  test("lightness is monotonic at fixed hue and chroma", () => {
    let previous = -1;
    for (let l = 0.1; l <= 0.9; l += 0.05) {
      const [r, g, b] = rgb(`oklch(${l.toFixed(2)} 0.05 35)`);
      const luma = r + g + b;
      assert.ok(luma > previous, `L=${l.toFixed(2)} did not get lighter`);
      previous = luma;
    }
  });

  test("an in-gamut colour is not reported as clipped", () => {
    assert.equal(oklchToSrgb(parse("oklch(0.96 0.008 75)")).clipped, false);
  });

  test("an impossible colour is reported rather than silently clamped", () => {
    const result = oklchToSrgb(parse("oklch(0.9 0.4 145)"));
    assert.equal(result.clipped, true);
    assert.ok(result.clipDistance > 0);
  });

  test("alpha passes through untouched", () => {
    assert.equal(oklchToSrgb(parse("oklch(0.5 0.1 200 / 25%)")).alpha, 0.25);
  });
});

describe("gamutMapToSrgb", () => {
  const map = (css: string) => gamutMapToSrgb(parse(css));

  test("leaves an in-gamut colour exactly alone", () => {
    const css = "oklch(0.96 0.008 75)";
    const direct = oklchToSrgb(parse(css));
    const mapped = map(css);
    assert.deepEqual(
      [mapped.r, mapped.g, mapped.b],
      [direct.r, direct.g, direct.b],
    );
    assert.equal(mapped.chromaLost, 0);
  });

  test("every out-of-gamut palette colour comes back renderable", () => {
    for (const css of [
      "oklch(0.62 0.14 225)", // --chart-4
      "oklch(0.5 0.12 220)", // --acct-bank
      "oklch(0.45 0.15 245)", // --info-strong
      "oklch(0.5 0.22 18)", // --destructive
      "oklch(0.66 0.15 70)", // --warning
    ]) {
      const mapped = map(css);
      assert.ok(mapped.chroma >= 0, `${css} produced a negative chroma`);
      assert.ok(
        mapped.chromaLost >= 0,
        `${css} gained chroma, which is not a thing mapping may do`,
      );
      for (const channel of [mapped.r, mapped.g, mapped.b]) {
        assert.ok(
          Number.isInteger(channel) && channel >= 0 && channel <= 255,
          `${css} produced an out-of-range channel`,
        );
      }
    }
  });

  test("a colour far outside the gamut really does lose chroma", () => {
    // The current palette sits close enough to sRGB that mapping and clamping
    // agree; this is the case that proves the search runs at all, so that a
    // future colour with real chroma behind it is handled rather than clamped.
    const mapped = map("oklch(0.6 0.4 145)");
    assert.ok(
      mapped.chromaLost > 0.1,
      `expected substantial chroma reduction, lost ${mapped.chromaLost}`,
    );
    assert.ok(mapped.g > mapped.r && mapped.g > mapped.b, "it stopped being green");
  });

  test("the hue family survives mapping", () => {
    const blue = map("oklch(0.62 0.14 225)");
    assert.ok(blue.b > blue.g && blue.g > blue.r, "the blue stopped being blue");
    const red = map("oklch(0.5 0.22 18)");
    assert.ok(red.r > red.g && red.r > red.b, "the red stopped being red");
  });

  test("white and black short-circuit rather than searching", () => {
    assert.deepEqual(
      [map("oklch(1 0 0)").r, map("oklch(1 0 0)").g, map("oklch(1 0 0)").b],
      [255, 255, 255],
    );
    assert.deepEqual(
      [map("oklch(0 0 0)").r, map("oklch(0 0 0)").g, map("oklch(0 0 0)").b],
      [0, 0, 0],
    );
  });

  test("alpha survives the search", () => {
    assert.equal(map("oklch(0.62 0.14 225 / 40%)").alpha, 0.4);
  });
});

describe("toArgbHex", () => {
  test("packs in the order Compose reads", () => {
    assert.equal(toArgbHex(oklchToSrgb(parse("oklch(1 0 0)"))), "#FFFFFFFF");
    assert.equal(toArgbHex(oklchToSrgb(parse("oklch(0 0 0)"))), "#FF000000");
  });

  test("a translucent colour keeps eight digits", () => {
    const hex = toArgbHex(oklchToSrgb(parse("oklch(1 0 0 / 10%)")));
    assert.equal(hex, "#1AFFFFFF");
    assert.equal(hex.length, 9);
  });
});
