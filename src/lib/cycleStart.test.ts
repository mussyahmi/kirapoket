import { test } from "node:test";
import assert from "node:assert/strict";
import { startChangeAction } from "./cycleStart.ts";

test("confirming the usual date when nothing is recorded records it, with no confirm", () => {
  // The bug: "Set date" kept the suggested date and nothing was saved, so
  // "Cycle start not recorded" never went away.
  assert.equal(startChangeAction(undefined, "2026-11-25", "2026-11-25"), "record");
});

test("a different date asks first, recorded or not", () => {
  assert.equal(startChangeAction(undefined, "2026-11-25", "2026-11-27"), "confirm");
  assert.equal(startChangeAction("2026-11-25", "2026-11-25", "2026-11-27"), "confirm");
});

test("the date already recorded is no change", () => {
  assert.equal(startChangeAction("2026-11-27", "2026-11-25", "2026-11-27"), "none");
  assert.equal(startChangeAction("2026-11-25", "2026-11-25", "2026-11-25"), "none");
});

test("back to the usual date: asks when something is recorded, nothing to do otherwise", () => {
  assert.equal(startChangeAction("2026-11-27", "2026-11-25", null), "confirm");
  assert.equal(startChangeAction(undefined, "2026-11-25", null), "none");
});
