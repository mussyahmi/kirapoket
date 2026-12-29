import assert from "node:assert/strict";
import { test } from "node:test";
import { payAllPlan } from "./payAll.ts";

const fire = { id: "f", amount: 40.95, dueDate: "2026-12-28" };
const tax = { id: "t", amount: 90.6, dueDate: "2026-12-28" };
const upkeep = { id: "m", amount: 107.69, installmentAmount: 53.85, dueDate: "2026-12-28" };

test("this month pays one instalment and settles the rest, as the due card counts it", () => {
  const p = payAllPlan([fire, tax, upkeep], "month");
  assert.equal(p.total, 185.4);
  assert.deepEqual(p.settledIds, ["f", "t"]);
  assert.deepEqual(p.updates, [
    { id: "f", amount: 0, settled: true },
    { id: "t", amount: 0, settled: true },
    { id: "m", amount: 53.84, settled: false, dueDate: "2027-01-28" },
  ]);
});

test("in full settles every entry", () => {
  const p = payAllPlan([fire, tax, upkeep], "full");
  assert.equal(p.total, 239.24);
  assert.deepEqual(p.settledIds, ["f", "t", "m"]);
  assert.ok(p.updates.every((u) => u.settled && u.amount === 0));
});

test("the last instalment is capped at what is left and settles it", () => {
  const p = payAllPlan([{ id: "m", amount: 53.84, installmentAmount: 53.85, dueDate: "2027-01-28" }], "month");
  assert.equal(p.total, 53.84);
  assert.deepEqual(p.settledIds, ["m"]);
});

test("an instalment debt with no due date keeps none", () => {
  const p = payAllPlan([{ id: "m", amount: 100, installmentAmount: 25 }], "month");
  assert.deepEqual(p.updates, [{ id: "m", amount: 75, settled: false }]);
});

test("the plan records what each entry was paid, settled or not, for the transaction", () => {
  const p = payAllPlan([fire, tax, upkeep], "month");
  assert.deepEqual(p.paid, [
    { id: "f", amount: 40.95 },
    { id: "t", amount: 90.6 },
    { id: "m", amount: 53.85 },
  ]);
  assert.equal(
    p.paid.reduce((s, x) => s + x.amount, 0).toFixed(2),
    p.total.toFixed(2),
  );
});
