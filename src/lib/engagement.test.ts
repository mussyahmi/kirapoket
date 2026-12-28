/**
 * The admin funnel, from the activity log: who has ever logged, who did
 * anything in the window, each user's last action, and the active users
 * split by the client they used.
 *
 *   npm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { summariseEngagement } from "./engagement.ts";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 28);
const cutoff = now - 30 * DAY;

test("active users are split by the platform their activity came from", () => {
  const s = summariseEngagement(
    [
      { userId: "a", type: "transaction_add", platform: "web", ms: now },
      { userId: "b", type: "transaction_add", platform: "android", ms: now },
      { userId: "c", type: "category_archive", platform: "ios", ms: now },
    ],
    cutoff,
  );
  assert.deepEqual([...s.activeByPlatform.web], ["a"]);
  assert.deepEqual([...s.activeByPlatform.android], ["b"]);
  assert.deepEqual([...s.activeByPlatform.ios], ["c"]);
  assert.equal(s.activeByPlatform.unknown.size, 0);
  assert.equal(s.active.size, 3);
});

test("someone on two platforms counts once in MAU and once in each platform", () => {
  const s = summariseEngagement(
    [
      { userId: "a", type: "transaction_add", platform: "ios", ms: now },
      { userId: "a", type: "transaction_add", platform: "web", ms: now - DAY },
    ],
    cutoff,
  );
  assert.equal(s.active.size, 1);
  assert.ok(s.activeByPlatform.ios.has("a"));
  assert.ok(s.activeByPlatform.web.has("a"));
});

test("an entry written before the field existed counts as not recorded", () => {
  const s = summariseEngagement(
    [{ userId: "old", type: "transaction_add", ms: now }],
    cutoff,
  );
  assert.ok(s.activeByPlatform.unknown.has("old"));
  assert.ok(s.active.has("old"));
});

test("activity before the window is neither active nor split", () => {
  const s = summariseEngagement(
    [{ userId: "a", type: "transaction_add", platform: "web", ms: cutoff - 1 }],
    cutoff,
  );
  assert.equal(s.active.size, 0);
  assert.equal(s.activeByPlatform.web.size, 0);
  assert.ok(s.everLogged.has("a"), "still counted as having logged");
});

test("the first row per user is their last action (rows come newest first)", () => {
  const s = summariseEngagement(
    [
      { userId: "a", type: "debt_add", platform: "web", ms: now },
      { userId: "a", type: "transaction_add", platform: "web", ms: now - DAY },
    ],
    cutoff,
  );
  assert.equal(s.lastAction.a, "debt_add");
});
