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

test("everything under 80%: on track, naming the closest", () => {
  const h = budgetHeadline([i("a", 100, 50), i("b", 100, 70)]);
  assert.deepEqual(h, { state: "ok", lead: i("b", 100, 70), others: 0 });
});

test("exactly at budget is running low, not over", () => {
  assert.equal(budgetHeadline([i("a", 100, 100)])?.state, "low");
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
