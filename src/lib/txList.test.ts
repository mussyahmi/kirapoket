import { test } from "node:test";
import assert from "node:assert/strict";
import { itemSummary, lastAdded, relativeDay, repeatedNotes } from "./txList.ts";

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

test("a note typed twice or more is offered again, most used first", () => {
  const t = (note: string, date: string, categoryId = "groceries", time?: string) => ({ note, date, time, categoryId });
  const txs = [
    t("Monthly groceries", "2026-11-01"),
    t("monthly  groceries ", "2026-11-20"),
    t("Monthly groceries", "2026-12-01"),
    t("Pasar malam", "2026-11-05"),
    t("Pasar malam", "2026-11-25"),
    t("Giant", "2026-11-10"),
    t("Lunch money", "2026-12-02", "lunch"),
    t("Lunch money", "2026-12-03", "lunch"),
    t("", "2026-12-03"),
  ];
  // Grouped ignoring case and spacing, shown as last written; once is not enough.
  assert.deepEqual(repeatedNotes(txs, "groceries", ""), ["Monthly groceries", "Pasar malam"]);
  // No category picked: every note.
  assert.deepEqual(repeatedNotes(txs, null, ""), ["Monthly groceries", "Lunch money", "Pasar malam"]);
  // Narrowed by what is typed; gone once it matches exactly.
  assert.deepEqual(repeatedNotes(txs, null, "mo"), ["Monthly groceries", "Lunch money"]);
  assert.deepEqual(repeatedNotes(txs, null, " lunch MONEY"), []);
  assert.deepEqual(repeatedNotes(txs, "nothing", ""), []);
  // A tie on count goes to the one used most recently.
  const tie = [t("A", "2026-11-01"), t("A", "2026-11-02"), t("B", "2026-11-02", "groceries", "09:00"), t("B", "2026-11-01")];
  assert.deepEqual(repeatedNotes(tie, null, ""), ["B", "A"]);
  // At most four.
  const many = ["a", "b", "c", "d", "e"].flatMap((n) => [t(n, "2026-11-01"), t(n, "2026-11-02")]);
  assert.equal(repeatedNotes(many, null, "").length, 4);
});
