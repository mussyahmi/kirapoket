import type { Category, IncomeSource, Transaction } from "@/lib/types";
import {
  INCOME_SOURCES,
  incomeSourceMeta,
  incomeSourceOf,
  othersShare,
  ownShare,
} from "@/lib/income";

export type TxFilterType = "all" | "expense" | "income" | "transfer";
/** Who an expense was for. "self" is what budgets and spending totals count. */
export type TxPaidFor = "any" | "self" | "others";

/** Everything that narrows the transaction list. "" dates mean open-ended. */
export interface TxFilters {
  type: TxFilterType;
  account: string; // account id, or "all"
  category: string; // category id at any level, or "all"
  sources: string[]; // income sources; empty = any
  paidFor: TxPaidFor; // expenses only
  from: string;
  to: string;
  q: string; // free-text search
}

export const TX_TYPES: { value: TxFilterType; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
];

/** Only expenses carry a category; only income carries a source. */
export const showsCategory = (t: TxFilterType) =>
  t === "all" || t === "expense";
export const showsSource = (t: TxFilterType) => t === "income";
export const showsPaidFor = (t: TxFilterType) => t === "expense";

export const PAID_FOR: { value: TxPaidFor; label: string; pill: string }[] = [
  // Worded like the form's "Whose money?" so one choice reads one way.
  { value: "any", label: "Any", pill: "" },
  { value: "self", label: "Mine", pill: "My money" },
  { value: "others", label: "Someone else's", pill: "Someone else's money" },
];

/**
 * Changing the type drops whichever filter the new type no longer shows, so
 * nothing keeps narrowing the list from somewhere the user can't see.
 */
export function withType(f: TxFilters, type: TxFilterType): TxFilters {
  return {
    ...f,
    type,
    category: showsCategory(type) ? f.category : "all",
    sources: showsSource(type) ? f.sources : [],
    paidFor: showsPaidFor(type) ? f.paidFor : "any",
  };
}

const sourceList = (pred: (s: (typeof INCOME_SOURCES)[number]) => boolean) =>
  INCOME_SOURCES.filter(pred).map((s) => s.value);

/** Ready-made source combinations: whether the money counts towards income. */
export const SOURCE_GROUPS: { label: string; sources: IncomeSource[] }[] = [
  { label: "Counts as income", sources: sourceList((s) => s.isIncome) },
  { label: "Not counted as income", sources: sourceList((s) => !s.isIncome) },
];

/** Sources in INCOME_SOURCES order, so two spellings of one set compare equal. */
export function normalizeSources(sources: string[]): IncomeSource[] {
  return INCOME_SOURCES.map((s) => s.value).filter((v) => sources.includes(v));
}

export const sameSources = (a: string[], b: string[]) =>
  normalizeSources(a).join(",") === normalizeSources(b).join(",");

export function sourcesLabel(sources: string[]): string {
  const norm = normalizeSources(sources);
  if (norm.length === 0) return "All sources";
  const group = SOURCE_GROUPS.find((g) => sameSources(g.sources, norm));
  if (group) return group.label;
  return norm.map((s) => incomeSourceMeta(s).label).join(" + ");
}

/** The category and every descendant, at any depth. */
export function categoryWithDescendants(
  categories: Category[],
  id: string,
): Set<string> {
  const ids = new Set<string>([id]);
  let added = true;
  while (added) {
    added = false;
    for (const c of categories) {
      if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
        ids.add(c.id);
        added = true;
      }
    }
  }
  return ids;
}

/** Root-first chain of ids from a category up to its L1. */
export function categoryPathIds(
  categoryMap: Record<string, Category>,
  id: string,
): string[] {
  const out: string[] = [];
  let cur: Category | undefined = categoryMap[id];
  while (cur) {
    out.unshift(cur.id);
    cur = cur.parentId ? categoryMap[cur.parentId] : undefined;
  }
  return out;
}

/** Builds a predicate for the given filters. Build once, apply per row. */
export function makeTxMatcher(
  f: TxFilters,
  categories: Category[],
  categoryMap: Record<string, Category>,
): (t: Transaction) => boolean {
  // Transactions are tagged on a leaf, so a parent pick has to match its
  // whole subtree, or picking "Needs" comes back empty.
  const catIds =
    f.category === "all"
      ? null
      : categoryMap[f.category]
        ? categoryWithDescendants(categories, f.category)
        : new Set<string>();
  const q = f.q.trim().toLowerCase();

  return (t) => {
    if (f.type !== "all" && t.type !== f.type) return false;
    if (f.sources.length > 0) {
      if (t.type !== "income") return false;
      if (!f.sources.includes(incomeSourceOf(t))) return false;
    }
    if (f.paidFor !== "any") {
      if (t.type !== "expense") return false;
      // A split expense is both: part of it was yours, part theirs.
      const part = f.paidFor === "others" ? othersShare(t) : ownShare(t);
      if (part <= 0) return false;
    }
    if (
      f.account !== "all" &&
      t.accountId !== f.account &&
      t.toAccountId !== f.account
    )
      return false;
    if (catIds && (!t.categoryId || !catIds.has(t.categoryId))) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (q) {
      const hay = [
        t.note ?? "",
        t.categoryId ? (categoryMap[t.categoryId]?.name ?? "") : "",
        t.amount.toFixed(2),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };
}
