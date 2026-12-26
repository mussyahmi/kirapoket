/**
 * A failed save says "check your connection" only when the connection is the
 * likely cause. A debt edit that Firestore refused for an undefined field told
 * the user to check a connection that was fine.
 *
 *   npm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { saveFailedMessage } from "./saveError.ts";

const lead = "Couldn't save the debt. Nothing was changed.";

test("a network failure asks the user to check their connection", () => {
  for (const code of [
    "unavailable",
    "deadline-exceeded",
    "auth/network-request-failed",
  ]) {
    assert.equal(
      saveFailedMessage({ code }, lead),
      `${lead} Check your connection and try again.`,
    );
  }
  assert.equal(
    saveFailedMessage(new TypeError("Failed to fetch"), lead),
    `${lead} Check your connection and try again.`,
  );
});

test("any other failure does not blame the connection", () => {
  const refused = Object.assign(
    new Error(
      "Unsupported field value: undefined (found in field installmentAmount)",
    ),
    { code: "invalid-argument" },
  );
  assert.equal(saveFailedMessage(refused, lead), `${lead} Please try again.`);
  assert.equal(
    saveFailedMessage({ code: "permission-denied" }, lead),
    `${lead} Please try again.`,
  );
  assert.equal(saveFailedMessage(undefined, lead), `${lead} Please try again.`);
});
