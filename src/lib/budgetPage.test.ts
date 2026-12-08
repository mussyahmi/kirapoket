import { test } from "node:test";
import assert from "node:assert/strict";
import type { Category, Transaction } from "./types.ts";
import {
  budgetPlan,
  budgetTree,
  defaultIncomeMode,
  largestRoot,
  leftToBudget,
} from "./budgetPage.ts";

const range = { start: new Date(2026, 2, 25), end: new Date(2026, 3, 24) };
const cat = (c: Partial<Category> & { id: string }): Category =>
  ({ userId: "u", name: c.id, level: 3, parentId: null, ...c }) as Category;
const tx = (t: Partial<Transaction> & { id: string }): Transaction =>
  ({ userId: "u", type: "expense", amount: 0, date: "2026-04-01", accountId: "a", ...t }) as Transaction;

const all = [
  cat({ id: "needs", level: 1, type: "needs" }),
  cat({ id: "wants", level: 1, type: "wants" }),
  cat({ id: "food", level: 2, parentId: "needs", sortOrder: 1 }),
  cat({ id: "bills", level: 2, parentId: "needs", sortOrder: 0 }),
  cat({ id: "rice", parentId: "food", budget: 100, budgetType: "cycle", sortOrder: 1 }),
  cat({ id: "veg", parentId: "food", budget: 50, budgetType: "cycle", sortOrder: 0 }),
  cat({ id: "salt", parentId: "food", sortOrder: 2 }),
  cat({ id: "gym", parentId: "food", budget: 60, budgetType: "cycle" }),
  cat({ id: "phone", parentId: "bills", budget: 80, budgetType: "cycle" }),
  cat({ id: "fun", level: 2, parentId: "wants" }),
  cat({ id: "game", parentId: "fun", budget: 40, budgetType: "cycle" }),
];
const active = all.filter((c) => c.id !== "gym");
const txs = [
  tx({ id: "1", amount: 130, categoryId: "rice" }), // 30 over
  tx({ id: "2", amount: 50, categoryId: "veg" }), // used up
  tx({ id: "3", amount: 9, categoryId: "salt" }), // no budget
  tx({ id: "4", amount: 15, categoryId: "gym" }), // archived item
  tx({ id: "5", amount: 7, categoryId: "food" }), // tagged at the group
  tx({ id: "6", amount: 3, categoryId: "ghost" }), // unknown category
  tx({ id: "7", amount: 4, categoryId: "needs" }), // tagged at the root
  tx({ id: "8", amount: 20, categoryId: "phone", othersAmount: 5 }),
  tx({ id: "i", type: "income", amount: 1000, source: "earned" }),
];

test("the plan adds up as the Budget page always has", () => {
  const p = budgetPlan(all, active, txs, range, [{ amount: 900 }, { amount: 300 }]);
  assert.deepEqual(p, {
    actualIncome: 1000,
    forecastIncome: 1200,
    totalSpent: 233,
    totalBudgeted: 270,
    unbudgeted: 12, // salt 9 + ghost 3; food has a budget, gym had one
    overBudget: 30,
  });
  assert.equal(leftToBudget(p, p.actualIncome), 1000 - 270 - 12 - 30);
});

test("income mode defaults to Expected only when nothing is received yet", () => {
  const p = budgetPlan(all, active, [], range, [{ amount: 900 }]);
  assert.equal(defaultIncomeMode(p, 1), "forecast");
  assert.equal(defaultIncomeMode(p, 0), "actual");
  assert.equal(defaultIncomeMode(budgetPlan(all, active, txs, range, []), 1), "actual");
});

test("the tree keeps only groups and items with a budget or spending", () => {
  const t = budgetTree(all, active, txs, range);
  assert.deepEqual(t.map((r) => r.id), ["needs", "wants"]);
  const needs = t[0];
  assert.deepEqual(needs.groups.map((g) => g.id), ["bills", "food"]);
  const food = needs.groups[1];
  assert.equal(food.budget, 150);
  assert.equal(food.spent, 130 + 50 + 9 + 15 + 7);
  assert.equal(food.budgetedSpent, 180);
  assert.deepEqual(food.items.map((i) => i.id), ["veg", "rice", "salt"]);
  assert.deepEqual(food.usedUp, ["veg"]);
  assert.equal(needs.budget, 230);
  assert.equal(needs.spent, 15 + 211);
  // Wants has a budget but nothing spent: still shown.
  assert.deepEqual(t[1].groups.map((g) => g.id), ["fun"]);
});

test("the root opened first is the one with the most spent", () => {
  assert.equal(largestRoot(budgetTree(all, active, txs, range)), "needs");
  assert.equal(largestRoot(budgetTree(all, active, [], range)), null);
});
