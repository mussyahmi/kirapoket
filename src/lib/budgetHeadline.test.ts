import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetHeadline } from "./budgetHeadline.ts";

const i = (id: string, budget: number, spent: number) => ({ id, budget, spent });

test("an item over its budget leads, the furthest over first", () => {
  const h = budgetHeadline([i("food", 600, 485), i("rest", 150, 235), i("fuel", 100, 130)]);
  assert.equal(h?.state, "over");
  assert.equal(h?.lead.id, "rest");
  assert.equal(h?.others, 1); // fuel is also over
});

test("nothing over: the most used item at 80% or more is running low", () => {
  const h = budgetHeadline([i("food", 600, 485), i("health", 200, 190), i("fun", 200, 20)]);
  assert.equal(h?.state, "low");
  assert.equal(h?.lead.id, "health");
  assert.equal(h?.others, 1); // food is at 81%
});

test("rest: the others in the lead's state, most urgent first", () => {
  const over = budgetHeadline([i("fuel", 100, 130), i("food", 600, 485), i("rest", 150, 235), i("gym", 50, 60)]);
  assert.deepEqual(over?.rest.map((x) => x.id), ["fuel", "gym"]); // 130% then 120%; food (81%) is low, not over
  const low = budgetHeadline([i("food", 600, 485), i("health", 200, 190), i("fun", 200, 20)]);
  assert.deepEqual(low?.rest.map((x) => x.id), ["food"]);
  assert.equal(low?.others, low?.rest.length);
  assert.deepEqual(budgetHeadline([i("a", 100, 50)])?.rest, []);
});

test("everything under 80%: on track, naming the closest", () => {
  const h = budgetHeadline([i("a", 100, 50), i("b", 100, 70)]);
  assert.deepEqual(h, { state: "ok", lead: i("b", 100, 70), others: 0, rest: [] });
});

test("spent to the exact sen is used up, done: it never leads or counts", () => {
  // Rent paid in full is not running low; Groceries with RM5 left is.
  const h = budgetHeadline([i("rent", 1200, 1200), i("groc", 350, 345), i("fuel", 250, 165)]);
  assert.equal(h?.state, "low");
  assert.equal(h?.lead.id, "groc");
  assert.equal(h?.others, 0);
  // Binary noise in a sum of sen still counts as exact.
  assert.equal(budgetHeadline([i("rent", 0.3, 0.1 + 0.2), i("b", 100, 10)])?.lead.id, "b");
  // A sen past the budget is over, not used up.
  assert.equal(budgetHeadline([i("a", 100, 100.01)])?.state, "over");
});

test("everything budgeted is used up: no headline", () => {
  assert.equal(budgetHeadline([i("rent", 1200, 1200), i("a", 0, 50)]), null);
});

test("items with no budget are left out; none budgeted, no headline", () => {
  assert.equal(budgetHeadline([i("a", 0, 50)]), null);
  assert.equal(budgetHeadline([]), null);
  assert.equal(budgetHeadline([i("a", 0, 500), i("b", 100, 10)])?.lead.id, "b");
});

test("a tie goes to the bigger amount over, then the first listed", () => {
  const h = budgetHeadline([i("a", 100, 150), i("b", 200, 300), i("c", 200, 300)]);
  assert.equal(h?.lead.id, "b");
});

test("budgetItems: items only, own share, per-day budgets over the cycle", async () => {
  const { budgetItems } = await import("./budgetHeadline.ts");
  const range = { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30) };
  const cats = [
    { id: "food", name: "Food", level: 2, parentId: "needs" },
    { id: "lunch", name: "Lunch", level: 3, parentId: "food", budget: 10, budgetType: "daily", budgetWeekdays: [1, 2, 3, 4, 5] },
    { id: "groc", name: "Groceries", level: 3, parentId: "food", budget: 400 },
  ];
  const txs = [
    { id: "1", type: "expense", amount: 30, categoryId: "groc", date: "2026-11-02" },
    { id: "2", type: "expense", amount: 40, categoryId: "groc", date: "2026-11-03", othersAmount: 20 },
    { id: "3", type: "expense", amount: 99, categoryId: "food", date: "2026-11-03" },
    { id: "4", type: "income", amount: 500, categoryId: "groc", date: "2026-11-03" },
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = budgetItems(cats as any, txs as any, range);
  assert.deepEqual(items.map((x) => [x.id, x.budget, x.spent]), [["lunch", 210, 0], ["groc", 400, 50]]);
});
