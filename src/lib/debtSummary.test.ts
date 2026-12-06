import { test } from "node:test";
import assert from "node:assert/strict";
import { debtSummary } from "./debtSummary.ts";

const d = (personName: string, direction: "i_owe" | "they_owe", amount: number, settled = false) => ({
  personName,
  direction,
  amount,
  settled,
});

test("what you owe leads, naming who, the biggest first", () => {
  const s = debtSummary([d("Sofea", "they_owe", 60), d("Aiman", "i_owe", 900), d("Hafiz", "they_owe", 180)]);
  assert.deepEqual(s, {
    lead: { direction: "i_owe", total: 900, people: "to Aiman" },
    other: { direction: "they_owe", total: 240, people: "by Hafiz and Sofea" },
  });
});

test("one person with several debts is named once, their debts added up", () => {
  const s = debtSummary([d("Aiman", "i_owe", 100), d("aiman ", "i_owe", 50), d("Bob", "i_owe", 120)]);
  assert.equal(s?.lead.total, 270);
  assert.equal(s?.lead.people, "to Aiman and Bob");
});

test("three or more people: the biggest, then how many others", () => {
  const s = debtSummary([d("A", "i_owe", 10), d("B", "i_owe", 30), d("C", "i_owe", 20)]);
  assert.equal(s?.lead.people, "to B and 2 others");
});

test("owing nothing, what you are owed leads", () => {
  const s = debtSummary([d("Sofea", "they_owe", 60)]);
  assert.deepEqual(s, { lead: { direction: "they_owe", total: 60, people: "by Sofea" }, other: null });
});

test("settled debts and zero balances count for nothing", () => {
  assert.equal(debtSummary([d("A", "i_owe", 50, true), d("B", "they_owe", 0)]), null);
  assert.equal(debtSummary([]), null);
});
