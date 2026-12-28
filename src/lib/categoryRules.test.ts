import { test } from "node:test";
import assert from "node:assert/strict";
import type { Category } from "./types.ts";
import {
  categoryActions,
  categoryCreateFields,
  categoryEditFields,
  categorySubtotals,
  deleteBlockReason,
  validateCategoryForm,
  type CategoryForm,
} from "./categoryRules.ts";
import { countWeekdays } from "./budget.ts";

const range = { start: new Date(2026, 2, 25), end: new Date(2026, 3, 24) };
const cat = (c: Partial<Category> & { id: string }): Category =>
  ({ userId: "u", name: c.id, level: 3, parentId: null, ...c }) as Category;

const form = (f: Partial<CategoryForm> = {}): CategoryForm => ({
  name: "Lunch",
  budgetType: "cycle",
  budget: "",
  budgetWeekdays: [0, 1, 2, 3, 4, 5, 6],
  dueDay: "",
  note: "",
  links: [],
  color: "",
  ...f,
});

test("categoryActions: roots lock, system groups lock, Money Lent has no Add item", () => {
  const none = { addItem: false, rename: false, archive: false, delete: false };
  assert.deepEqual(categoryActions(cat({ id: "n", name: "Needs", level: 1 })), none);
  assert.deepEqual(categoryActions(cat({ id: "d", name: "Debt Repayment", level: 2 })), {
    addItem: true, rename: false, archive: false, delete: false,
  });
  assert.deepEqual(categoryActions(cat({ id: "m", name: "Money Lent", level: 2 })), none);
  assert.deepEqual(categoryActions(cat({ id: "g", name: "Groceries", level: 2 })), {
    addItem: true, rename: true, archive: true, delete: true,
  });
  assert.deepEqual(categoryActions(cat({ id: "i", name: "Rice", level: 3 })), {
    addItem: false, rename: true, archive: true, delete: true,
  });
});

test("deleteBlockReason: the website's sentences", () => {
  const all = [
    cat({ id: "ml", name: "Money Lent", level: 2 }),
    cat({ id: "g1", name: "One", level: 2 }),
    cat({ id: "a", parentId: "g1" }),
    cat({ id: "g2", name: "Two", level: 2 }),
    cat({ id: "b", parentId: "g2" }),
    cat({ id: "c", parentId: "g2", archived: true }),
    cat({ id: "g3", name: "Empty", level: 2 }),
  ];
  const by = (id: string) => all.find((c) => c.id === id)!;
  assert.equal(deleteBlockReason(by("ml"), all, 0), "This is a system category and cannot be deleted.");
  assert.equal(deleteBlockReason(by("g1"), all, 0), "This subcategory has 1 item inside it. Delete all items first.");
  assert.equal(deleteBlockReason(by("g2"), all, 0), "This subcategory has 2 items inside it. Delete all items first.");
  assert.equal(deleteBlockReason(by("g3"), all, 0), null);
  assert.equal(deleteBlockReason(by("a"), all, 1), "1 transaction is linked to this item. Reassign or delete them first.");
  assert.equal(deleteBlockReason(by("a"), all, 3), "3 transactions are linked to this item. Reassign or delete them first.");
  assert.equal(deleteBlockReason(by("a"), all, 0), null);
});

test("categorySubtotals: archived groups and items leave the sums", () => {
  const all = [
    cat({ id: "needs", level: 1, type: "needs" }),
    cat({ id: "food", level: 2, parentId: "needs" }),
    cat({ id: "rice", parentId: "food", budget: 100, budgetType: "cycle" }),
    cat({ id: "lunch", parentId: "food", budget: 10, budgetType: "daily", budgetWeekdays: [1, 2, 3, 4, 5] }),
    cat({ id: "old", parentId: "food", budget: 30, budgetType: "cycle", archived: true }),
    cat({ id: "gone", level: 2, parentId: "needs", archived: true }),
    cat({ id: "x", parentId: "gone", budget: 50, budgetType: "cycle" }),
  ];
  const s = categorySubtotals(all, range);
  const lunch = 10 * countWeekdays([1, 2, 3, 4, 5], range);
  assert.equal(s.food, 100 + lunch);
  assert.equal(s.gone, 50);
  assert.equal(s.needs, 100 + lunch);
});

test("validateCategoryForm: the website's messages, in order", () => {
  assert.equal(validateCategoryForm(form({ name: "  " })), "Category name is required.");
  assert.equal(validateCategoryForm(form({ budget: "12,50" })), "Please enter a valid budget amount.");
  assert.equal(validateCategoryForm(form({ budget: "-1" })), "Please enter a valid budget amount.");
  for (const d of ["0", "32", "1.5", "x"])
    assert.equal(validateCategoryForm(form({ dueDay: d })), "Due day must be a day of the month, 1 to 31.");
  assert.equal(
    validateCategoryForm(form({ budget: "10", budgetType: "daily", budgetWeekdays: [] })),
    "Pick at least one day for this budget.",
  );
  assert.equal(validateCategoryForm(form({ budgetType: "daily", budgetWeekdays: [] })), null);
  assert.equal(validateCategoryForm(form({ budget: "12.5", dueDay: "15" })), null);
});

test("categoryEditFields: per-day sorted and counted; cleared fields are null", () => {
  const daily = categoryEditFields(form({ budget: "15", budgetType: "daily", budgetWeekdays: [5, 1, 3] }), range);
  assert.deepEqual(daily, {
    name: "Lunch",
    budget: 15,
    budgetType: "daily",
    budgetDays: countWeekdays([1, 3, 5], range),
    budgetWeekdays: [1, 3, 5],
    budgetSelectedDates: null,
    dueDay: null,
    note: null,
    links: null,
    color: null,
  });
  const cleared = categoryEditFields(
    form({ name: " Rent ", budgetType: "daily", dueDay: "7", note: " pay early ", links: [" ", "https://x.my"], color: "#fff" }),
    range,
  );
  assert.deepEqual(cleared, {
    name: "Rent",
    budget: null,
    budgetType: null,
    budgetDays: null,
    budgetWeekdays: null,
    budgetSelectedDates: null,
    dueDay: 7,
    note: "pay early",
    links: ["https://x.my"],
    color: "#fff",
  });
});

test("categoryCreateFields: no null keys, carries where it goes", () => {
  assert.deepEqual(
    categoryCreateFields(form({ budget: "400" }), { level: 3, parentId: "food", type: "needs" }, range),
    { name: "Lunch", level: 3, parentId: "food", type: "needs", budget: 400, budgetType: "cycle" },
  );
  assert.deepEqual(categoryCreateFields(form({ name: "Fun" }), { level: 2, parentId: "wants", type: "wants" }, range), {
    name: "Fun", level: 2, parentId: "wants", type: "wants",
  });
});
