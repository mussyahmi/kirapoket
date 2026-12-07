/**
 * The top of Budget, answering "which category is running out?" (DESIGN.md).
 * Budgets are set on items (level 3), so the answer names an item.
 *
 * - **over**: some item has spent past its budget; the furthest over leads.
 * - **low**: none over, but one has used 80% or more; the most used leads.
 * - **ok**: everything under 80%; the closest still leads, so the card always
 *   says which one to watch.
 *
 * `others` counts the rest in the same state, for "and 2 more".
 */

import type { Category, Transaction } from "./types.ts";
import type { CycleRange } from "./cycle.ts";
import { effectiveCatBudget } from "./budget.ts";
import { isOwnExpense, ownShare } from "./income.ts";

export type BudgetItem = { id: string; budget: number; spent: number };

/**
 * Every item (level 3) with its budget for the cycle and your own share spent
 * on it, in the order given. `categories` are the active ones and `txs` the
 * cycle's: the Budget page's card and Home's Budget card both read this.
 */
export function budgetItems<C extends Category>(
  categories: C[],
  txs: Transaction[],
  range: CycleRange,
): (BudgetItem & { cat: C })[] {
  const spent: Record<string, number> = {};
  for (const t of txs) {
    if (!isOwnExpense(t) || !t.categoryId) continue;
    spent[t.categoryId] = (spent[t.categoryId] ?? 0) + ownShare(t);
  }
  return categories
    .filter((c) => c.level === 3)
    .map((c) => ({
      id: c.id,
      cat: c,
      budget: effectiveCatBudget(c, range),
      spent: spent[c.id] ?? 0,
    }));
}

export type BudgetHeadline = {
  state: "over" | "low" | "ok";
  lead: BudgetItem;
  others: number;
};

/** Used from here on counts as running low. */
export const RUNNING_LOW = 0.8;

export function budgetHeadline<T extends BudgetItem>(
  items: T[],
): { state: BudgetHeadline["state"]; lead: T; others: number } | null {
  const budgeted = items.filter((i) => i.budget > 0);
  if (budgeted.length === 0) return null;

  const used = (i: BudgetItem) => i.spent / i.budget;
  const stateOf = (i: BudgetItem) =>
    i.spent > i.budget ? "over" : used(i) >= RUNNING_LOW ? "low" : "ok";

  // Most used first; a tie goes to the bigger amount past the budget, then
  // to the order given (sort is stable).
  const ranked = [...budgeted].sort(
    (a, b) => used(b) - used(a) || b.spent - b.budget - (a.spent - a.budget),
  );
  const lead = ranked[0];
  const state = stateOf(lead);
  const others =
    state === "ok" ? 0 : ranked.slice(1).filter((i) => stateOf(i) === state).length;
  return { state, lead, others };
}
