import { test } from "node:test";
import assert from "node:assert/strict";
import { itemSummary, lastAdded, relativeDay } from "./txList.ts";

test("day headings say Today and Yesterday, across month and year ends", () => {
  assert.equal(relativeDay("2026-12-06", "2026-12-06"), "Today");
  assert.equal(relativeDay("2026-11-30", "2026-12-01"), "Yesterday");
  assert.equal(relativeDay("2025-12-31", "2026-01-01"), "Yesterday");
  assert.equal(relativeDay("2026-12-04", "2026-12-06"), null);
});

test("a filtered list's headline counts your share of expenses only", () => {
  assert.equal(itemSummary([]), null);
  assert.equal(itemSummary([{ type: "income", amount: 4500 }]), null);
  assert.equal(itemSummary([{ type: "expense", amount: 15 }])?.label, "Once");
  const three = itemSummary([
    { type: "expense", amount: 15 },
    { type: "expense", amount: 15 },
    { type: "expense", amount: 20 },
  ]);
  assert.equal(three?.count, 3);
  assert.equal(three?.total, 50);
  assert.equal(three?.average, 16.67);
  const shared = itemSummary([
    { type: "expense", amount: 100, othersAmount: 60 },
    { type: "expense", amount: 30, forOthers: true },
  ]);
  assert.deepEqual([shared?.count, shared?.total], [1, 40]);
});

test("last added is the newest save, whatever date it was for", () => {
  const ms = (t: { id: string; createdMs?: number }) => t.createdMs;
  assert.equal(lastAdded([], ms), null);
  assert.equal(lastAdded([{ id: "a" }], ms), null);
  assert.equal(
    lastAdded([{ id: "a", createdMs: 1 }, { id: "b", createdMs: 3 }, { id: "c", createdMs: 2 }], ms)?.id,
    "b",
  );
  assert.equal(lastAdded([{ id: "a", createdMs: 3 }, { id: "b", createdMs: 3 }], ms)?.id, "a");
});
