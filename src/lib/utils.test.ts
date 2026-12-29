import { test } from "node:test";
import assert from "node:assert/strict";
import { cn } from "./utils.ts";

test("cn knows the radius roles, so the later corner wins", () => {
  assert.equal(cn("rounded-lg", "rounded-field"), "rounded-field");
  assert.equal(cn("rounded-field", "rounded-full"), "rounded-full");
  assert.equal(cn("rounded-card", "rounded-panel"), "rounded-panel");
  assert.equal(cn("rounded-t-card", "rounded-t-sheet"), "rounded-t-sheet");
});
