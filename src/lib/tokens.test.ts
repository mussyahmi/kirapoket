import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Guards on `fixtures/tokens.json`.
 *
 * The Kotlin side pins the exact values; these are the properties that have
 * to hold for any palette at all, so that a regeneration which quietly
 * dropped half the colours, or an edit that broke the spacing ramp's own
 * rule, fails here rather than on a screen.
 */

type ColorToken = { argb: string; source: string; gamutMapped: boolean };
type Tokens = {
  note: string;
  colors: { light: Record<string, ColorToken>; dark: Record<string, ColorToken> };
  spacing: number[];
  typeScale: Record<string, number>;
  opacity: number[];
  radius: Record<string, number>;
  containerWidths: Record<string, number>;
  divergences: Record<string, unknown>;
};

const tokens: Tokens = JSON.parse(readFileSync("fixtures/tokens.json", "utf8"));

describe("tokens fixture", () => {
  test("carries a palette worth having", () => {
    // 53 at the time of writing. The floor only catches a collapse.
    assert.ok(
      Object.keys(tokens.colors.light).length >= 40,
      "the light palette looks truncated",
    );
  });

  test("light and dark define exactly the same names", () => {
    assert.deepEqual(
      Object.keys(tokens.colors.light).sort(),
      Object.keys(tokens.colors.dark).sort(),
    );
  });

  test("every colour is eight hex digits in ARGB order", () => {
    for (const [theme, palette] of Object.entries(tokens.colors)) {
      for (const [name, token] of Object.entries(palette)) {
        assert.match(
          token.argb,
          /^#[0-9A-F]{8}$/,
          `${theme}.${name} is not #AARRGGBB: ${token.argb}`,
        );
      }
    }
  });

  test("the colours the brand depends on are present in both themes", () => {
    for (const name of [
      "background",
      "foreground",
      "primary",
      "destructive",
      "success",
      "danger",
      "warning",
      "info",
      "cat-needs",
      "cat-wants",
      "cat-savings",
    ]) {
      assert.ok(name in tokens.colors.light, `light is missing --${name}`);
      assert.ok(name in tokens.colors.dark, `dark is missing --${name}`);
    }
  });

  test("light and dark are actually different", () => {
    assert.notEqual(
      tokens.colors.light.background.argb,
      tokens.colors.dark.background.argb,
    );
  });

  test("the spacing ramp keeps its own 25% rule", () => {
    // The rule the Systems block states: no two adjacent steps within ~25%,
    // so choosing between them carries meaning.
    for (let i = 1; i < tokens.spacing.length; i++) {
      const previous = tokens.spacing[i - 1];
      const current = tokens.spacing[i];
      assert.ok(current > previous, `spacing is not ascending at index ${i}`);
      assert.ok(
        current / previous >= 1.25,
        `${previous} and ${current} are within 25% of each other`,
      );
    }
  });

  test("the type scale ascends and covers the documented range", () => {
    const sizes = Object.values(tokens.typeScale);
    assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b));
    assert.equal(sizes[0], 12);
    assert.equal(sizes[sizes.length - 1], 36);
  });

  test("the opacity scale ascends and stays a percentage", () => {
    for (let i = 1; i < tokens.opacity.length; i++) {
      assert.ok(tokens.opacity[i] > tokens.opacity[i - 1]);
    }
    assert.ok(tokens.opacity.every((o) => o > 0 && o <= 100));
  });

  test("radius roles ascend from none", () => {
    const order = ["none", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl"];
    const present = order.filter((r) => r in tokens.radius);
    assert.ok(present.length >= 5, "most radius roles went missing");
    for (let i = 1; i < present.length; i++) {
      assert.ok(
        tokens.radius[present[i]] > tokens.radius[present[i - 1]],
        `radius ${present[i]} is not larger than ${present[i - 1]}`,
      );
    }
  });

  test("the two content measures survived", () => {
    assert.equal(tokens.containerWidths.content, 672);
    assert.equal(tokens.containerWidths.form, 512);
  });

  test("divergences stay documented rather than becoming silent", () => {
    for (const value of Object.values(tokens.divergences)) {
      assert.ok(
        typeof (value as { why?: string }).why === "string",
        "a divergence lost its explanation",
      );
    }
  });
});

describe("role radii", () => {
  test("field, card, panel and sheet ascend at MariSolat's sizes", () => {
    assert.deepEqual(
      ["field", "card", "panel", "sheet"].map((r) => tokens.radius[r]),
      [16, 24, 28, 32],
    );
  });
});
