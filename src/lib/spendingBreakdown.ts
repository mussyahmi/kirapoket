/**
 * Home's "Spending by Category" card: your own share of this cycle's
 * spending, rolled up Needs / Wants / Savings → subcategory → item, the bar
 * across the top, each line's change against last cycle, and which root
 * opens by default.
 *
 * Out of the page so the Android client can be held to it by
 * `fixtures/money.json` (`spendingBreakdown`).
 */
import { formatRinggit } from "./txList.ts";
import { deltaView, type DeltaView } from "./cycleSummary.ts";
import { isOwnExpense, ownShare } from "./income.ts";
import type { Category, Transaction } from "./types.ts";

export interface SpendNode {
  id: string;
  name: string;
  spent: number;
  /** Against last cycle; null when there is no last cycle or nothing to say. */
  delta: DeltaView | null;
  children: SpendNode[];
}

export interface SpendRoot extends SpendNode {
  /** needs, wants or savings: picks the root's colour. */
  type: string;
}

export interface SpendingBreakdown {
  /** The card shows only with level-1 roots and something spent. */
  show: boolean;
  /** The bar's segments and legend, roots with spending only, in root order. */
  bar: { id: string; name: string; type: string; share: number; label: string }[];
  /** Roots with spending, Needs, Wants, Savings first. */
  roots: SpendRoot[];
  /** The biggest root, open until the user picks their own. */
  openByDefault: string | null;
}

const ROOT_ORDER: Record<string, number> = { needs: 0, wants: 1, savings: 2 };

/** Own spending per category at one level, each transaction rolled up to it. */
function spendingAt(
  txs: Transaction[],
  byId: Record<string, Category>,
  level: 1 | 2 | 3,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const t of txs) {
    if (!isOwnExpense(t) || !t.categoryId) continue;
    let cat: Category | undefined = byId[t.categoryId];
    // An item rolls up to its subcategory and root; level 3 takes it as is.
    if (level < 3) {
      while (cat && cat.level !== level && cat.parentId) cat = byId[cat.parentId];
    }
    if (cat?.level === level) result[cat.id] = (result[cat.id] ?? 0) + ownShare(t);
  }
  return result;
}

/**
 * [prevTxs] is last cycle's transactions, or null when it had none: no
 * comparison is drawn then, not even "new".
 */
export function spendingBreakdown(
  txs: Transaction[],
  prevTxs: Transaction[] | null,
  categories: Category[],
): SpendingBreakdown {
  const byId: Record<string, Category> = Object.fromEntries(categories.map((c) => [c.id, c]));
  const roots = categories
    .filter((c) => c.level === 1)
    .sort((a, b) => (ROOT_ORDER[a.type ?? ""] ?? 9) - (ROOT_ORDER[b.type ?? ""] ?? 9));
  const bySortOrder = (a: Category, b: Category) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

  const now = { 1: spendingAt(txs, byId, 1), 2: spendingAt(txs, byId, 2), 3: spendingAt(txs, byId, 3) };
  const prev = prevTxs
    ? { 1: spendingAt(prevTxs, byId, 1), 2: spendingAt(prevTxs, byId, 2), 3: spendingAt(prevTxs, byId, 3) }
    : null;
  const delta = (level: 1 | 2 | 3, id: string, spent: number) =>
    prev ? deltaView(spent, prev[level][id], "expense", false, formatRinggit) : null;

  const node = (c: Category, level: 2 | 3): SpendNode => {
    const spent = now[level][c.id] ?? 0;
    return {
      id: c.id,
      name: c.name,
      spent,
      delta: delta(level, c.id, spent),
      children:
        level === 2
          ? categories
              .filter((k) => k.level === 3 && k.parentId === c.id)
              .sort(bySortOrder)
              .filter((k) => (now[3][k.id] ?? 0) > 0)
              .map((k) => node(k, 3))
          : [],
    };
  };

  const shown: SpendRoot[] = roots
    .filter((r) => (now[1][r.id] ?? 0) !== 0)
    .map((r) => {
      const spent = now[1][r.id] ?? 0;
      return {
        id: r.id,
        name: r.name,
        type: r.type ?? "",
        spent,
        delta: delta(1, r.id, spent),
        children: categories
          .filter((c) => c.level === 2 && c.parentId === r.id)
          .sort(bySortOrder)
          .filter((c) => (now[2][c.id] ?? 0) > 0)
          .map((c) => node(c, 2)),
      };
    });

  const slices = roots
    .map((r) => ({ id: r.id, name: r.name, type: r.type ?? "", value: now[1][r.id] ?? 0 }))
    .filter((s) => s.value > 0);
  const total = slices.reduce((s, d) => s + d.value, 0);

  // The biggest root by spending, first in the order spending was met on a tie.
  let openByDefault: string | null = null;
  let max = -1;
  for (const [id, v] of Object.entries(now[1])) {
    if (v > max) {
      max = v;
      openByDefault = id;
    }
  }

  return {
    show: roots.length > 0 && txs.reduce((s, t) => s + ownShare(t), 0) > 0,
    bar: slices.map((s) => {
      const share = total > 0 ? (s.value / total) * 100 : 0;
      return {
        id: s.id,
        name: s.name,
        type: s.type,
        share,
        label: `${s.name} ${total > 0 ? share.toFixed(0) : 0}%`,
      };
    }),
    roots: shown,
    openByDefault,
  };
}
