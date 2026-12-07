import { test } from "node:test";
import assert from "node:assert/strict";
import { debtSummary, groupDebts } from "./debtSummary.ts";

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

const row = (id: string, personName: string, date: string, settled = false, settledDate?: string) => ({
  id, personName, date, settled, settledDate,
});

test("open debts group by person, newest debt first, people by their newest", () => {
  const g = groupDebts(
    [row("1", "Aiman", "2026-09-12"), row("2", "sofea", "2026-11-18"), row("3", "Aiman ", "2026-11-20"), row("4", "Hafiz", "2026-11-03"), row("5", "Bob", "2026-01-01", true)],
    false,
  );
  assert.deepEqual(g.map((x) => [x.key, x.displayName, x.debts.map((d) => d.id)]), [
    ["aiman", "Aiman ", ["3", "1"]],
    ["sofea", "sofea", ["2"]],
    ["hafiz", "Hafiz", ["4"]],
  ]);
});

test("settled debts order people by when they last settled", () => {
  const g = groupDebts(
    [row("1", "A", "2026-12-01", true, "2026-12-02"), row("2", "B", "2026-10-01", true, "2026-12-05"), row("3", "C", "2026-11-01", true)],
    true,
  );
  assert.deepEqual(g.map((x) => x.key), ["b", "a", "c"]);
});
