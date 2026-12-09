/**
 * The Budget page's sums, moved out of the page so every client shows the
 * same figures: the Summary ("Your plan", "So far this cycle") and the
 * "Budgets by category" tree. Held to `fixtures/money.json` (`budgetPage`).
 *
 * `categories` is every category, archived included, so spending on an
 * archived item still finds its group; `active` is the user's active ones,
 * which decide what is budgeted and what is shown. `txs` are the cycle's.
 */

import type { Category, Transaction } from "./types.ts";
import type { CycleRange } from "./cycle.ts";
import { effectiveCatBudget } from "./budget.ts";
import { isUsedUp } from "./budgetHeadline.ts";
import { isOwnExpense, ownShare, sumEarnedIncome } from "./income.ts";

export type BudgetPlan = {
  /** Earned income logged this cycle ("Received"). */
  actualIncome: number;
  /** The user's expected income lines added up ("Expected"). */
  forecastIncome: number;
  /** Your own share of every expense this cycle. */
  totalSpent: number;
  /** Every active item's budget for the cycle ("Set aside in budgets"). */
  totalBudgeted: number;
  /** Spent on items and groups with no budget, or no known category. */
  unbudgeted: number;
  /** How far items went past their budgets, added up. */
  overBudget: number;
};

export type BudgetLine = { id: string; name: string; budget: number; spent: number };

export type BudgetGroup = BudgetLine & {
  /** Spent on this group's items that have a budget: what its bar measures. */
  budgetedSpent: number;
  /** Items with a budget or spending, in the user's order. */
  items: BudgetLine[];
  /** Ids of the items spent to the last sen, folded away by default. */
  usedUp: string[];
};

export type BudgetRoot = BudgetLine & { type: string | null; groups: BudgetGroup[] };

const ROOT_ORDER: Record<string, number> = { needs: 0, wants: 1, savings: 2 };

function maps(categories: Category[], active: Category[], txs: Transaction[], range: CycleRange) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const itemSpent = new Map<string, number>();
  const groupSpent = new Map<string, number>();
  for (const t of txs) {
    if (!isOwnExpense(t) || !t.categoryId) continue;
    const own = ownShare(t);
    let c = byId.get(t.categoryId);
    if (c?.level === 3) itemSpent.set(c.id, (itemSpent.get(c.id) ?? 0) + own);
    while (c && c.level !== 2 && c.parentId) c = byId.get(c.parentId);
    if (c?.level === 2) groupSpent.set(c.id, (groupSpent.get(c.id) ?? 0) + own);
  }
  // Archived items stop counting toward their group's budget: a budget you
  // have retired is not money you have set aside.
  const groupBudget = new Map<string, number>();
  for (const g of active) {
    if (g.level !== 2) continue;
    groupBudget.set(
      g.id,
      active
        .filter((c) => c.level === 3 && c.parentId === g.id)
        .reduce((s, c) => s + effectiveCatBudget(c, range), 0),
    );
  }
  return { byId, itemSpent, groupSpent, groupBudget };
}

export function budgetPlan(
  categories: Category[],
  active: Category[],
  txs: Transaction[],
  range: CycleRange,
  forecast: { amount: number }[],
): BudgetPlan {
  const { byId, itemSpent, groupBudget } = maps(categories, active, txs, range);
  let unbudgeted = 0;
  for (const t of txs) {
    if (!isOwnExpense(t) || !t.categoryId) continue;
    const c = byId.get(t.categoryId);
    if (!c) unbudgeted += ownShare(t);
    else if (c.level === 3 && effectiveCatBudget(c, range) === 0) unbudgeted += ownShare(t);
    else if (c.level === 2 && (groupBudget.get(c.id) ?? 0) === 0) unbudgeted += ownShare(t);
  }
  let overBudget = 0;
  for (const c of active) {
    if (c.level !== 3) continue;
    const budget = effectiveCatBudget(c, range);
    const spent = itemSpent.get(c.id) ?? 0;
    if (budget > 0 && spent > budget) overBudget += spent - budget;
  }
  return {
    actualIncome: sumEarnedIncome(txs),
    forecastIncome: forecast.reduce((s, i) => s + i.amount, 0),
    totalSpent: txs.reduce((s, t) => s + ownShare(t), 0),
    totalBudgeted: [...groupBudget.values()].reduce((s, v) => s + v, 0),
    unbudgeted,
    overBudget,
  };
}

/** "Left to budget": income with no plan yet. Negative means over-planned. */
export function leftToBudget(p: BudgetPlan, income: number): number {
  return income - p.totalBudgeted - p.unbudgeted - p.overBudget;
}

/**
 * Received or Expected, before the user has picked: someone who listed
 * expected income but hasn't been paid yet this cycle would otherwise land on
 * RM 0 income and a page of negatives.
 */
export function defaultIncomeMode(p: BudgetPlan, forecastCount: number): "actual" | "forecast" {
  return p.actualIncome === 0 && forecastCount > 0 ? "forecast" : "actual";
}

const byOrder = (a: Category, b: Category) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

export function budgetTree(
  categories: Category[],
  active: Category[],
  txs: Transaction[],
  range: CycleRange,
): BudgetRoot[] {
  const { itemSpent, groupSpent, groupBudget } = maps(categories, active, txs, range);
  const roots = categories
    .filter((c) => c.level === 1)
    .sort((a, b) => (ROOT_ORDER[a.type ?? ""] ?? 9) - (ROOT_ORDER[b.type ?? ""] ?? 9));
  const out: BudgetRoot[] = [];
  for (const r of roots) {
    const groups: BudgetGroup[] = [];
    for (const g of active.filter((c) => c.level === 2 && c.parentId === r.id).sort(byOrder)) {
      const budget = groupBudget.get(g.id) ?? 0;
      const spent = groupSpent.get(g.id) ?? 0;
      if (budget <= 0 && spent <= 0) continue;
      const lines = active
        .filter((c) => c.level === 3 && c.parentId === g.id)
        .sort(byOrder)
        .map((c) => ({
          id: c.id,
          name: c.name,
          budget: effectiveCatBudget(c, range),
          spent: itemSpent.get(c.id) ?? 0,
        }));
      const items = lines.filter((l) => l.budget > 0 || l.spent > 0);
      groups.push({
        id: g.id,
        name: g.name,
        budget,
        spent,
        budgetedSpent: lines.reduce((s, l) => (l.budget > 0 ? s + l.spent : s), 0),
        items,
        usedUp: items.filter((l) => isUsedUp(l.budget, l.spent)).map((l) => l.id),
      });
    }
    if (groups.length === 0) continue;
    out.push({
      id: r.id,
      name: r.name,
      type: r.type ?? null,
      budget: groups.reduce((s, g) => s + g.budget, 0),
      spent: groups.reduce((s, g) => s + g.spent, 0),
      groups,
    });
  }
  return out;
}

/** The root opened by default: the most spent, a tie to the earlier one. */
export function largestRoot(tree: BudgetRoot[]): string | null {
  let best: BudgetRoot | null = null;
  for (const r of tree) if (r.spent > 0 && (!best || r.spent > best.spent)) best = r;
  return best?.id ?? null;
}
