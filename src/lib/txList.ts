/**
 * How the transaction list orders, groups and words its rows.
 *
 * Extracted from the transactions page and AppContext so the Android client
 * lists the same rows under the same headings with the same words; pinned by
 * the `list` cases in `fixtures/balance.json`.
 */

import { DEFAULT_INCOME_SOURCE, whoseMoneyLabel } from "./income.ts";
import type { Category, IncomeSource, Transaction } from "./types.ts";

/** Ringgit as the web prints them everywhere: "RM 1,234.50", "-RM 12.00". */
export function formatRinggit(n: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
  }).format(n);
}

/** Newest first: by date, then by time, a missing time counting as midnight. */
export function sortTransactions<T extends Pick<Transaction, "date" | "time">>(
  txs: T[],
): T[] {
  return [...txs].sort((a, b) => {
    const dateCompare = b.date.localeCompare(a.date);
    if (dateCompare !== 0) return dateCompare;
    return (b.time ?? "00:00").localeCompare(a.time ?? "00:00");
  });
}

/**
 * Rows grouped by day, newest day first. Rows keep the order they came in,
 * so pass them through [sortTransactions] first.
 */
export function groupByDate<T extends Pick<Transaction, "date">>(
  txs: T[],
): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const t of txs) {
    if (!map.has(t.date)) map.set(t.date, []);
    map.get(t.date)!.push(t);
  }
  return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
}

/**
 * A day's net, as its heading shows it: income in, expenses out, transfers
 * neither. Whole amounts, not your share: this is money that moved, not a
 * spending total.
 */
export function dayNet(txs: Pick<Transaction, "type" | "amount">[]): number {
  return txs.reduce((sum, t) => {
    if (t.type === "income") return sum + t.amount;
    if (t.type === "expense") return sum - t.amount;
    return sum;
  }, 0);
}

/**
 * The line over the list: "14 transactions · RM 1,909.10 out · RM 4,500.00 in".
 * Whole amounts, like a day's net, and transfers in neither total. A side
 * with nothing in it is left out rather than shown as RM 0.00.
 */
export function listSummary(txs: Pick<Transaction, "type" | "amount">[]): string {
  let out = 0;
  let inn = 0;
  for (const t of txs) {
    if (t.type === "expense") out += t.amount;
    else if (t.type === "income") inn += t.amount;
  }
  return (
    `${txs.length} transaction${txs.length === 1 ? "" : "s"}` +
    (out > 0 ? ` · ${formatRinggit(out)} out` : "") +
    (inn > 0 ? ` · ${formatRinggit(inn)} in` : "")
  );
}

/** The row's first line. */
export function txRowTitle(
  tx: Transaction,
  categoryMap: Record<string, Category>,
): string {
  if (tx.type === "expense") {
    return (tx.categoryId ? categoryMap[tx.categoryId]?.name : undefined) ?? "Expense";
  }
  if (tx.type === "income") {
    return tx.note ? tx.note.charAt(0).toUpperCase() + tx.note.slice(1) : "Income";
  }
  return "Transfer";
}

/** Shown where an account id no longer matches an account, usually one that was deleted. */
export const UNKNOWN_ACCOUNT = "Unknown account";

/** The row's second line. [accountName] answers undefined for an unknown id. */
export function txRowSubtitle(
  tx: Transaction,
  accountName: (id: string) => string | undefined,
): string {
  const from = accountName(tx.accountId);
  if (tx.type === "transfer") {
    const to = tx.toAccountId ? accountName(tx.toAccountId) : undefined;
    return `${from ?? UNKNOWN_ACCOUNT} → ${to ?? UNKNOWN_ACCOUNT}${tx.note ? ` · ${tx.note}` : ""}`;
  }
  if (tx.type === "income") return from ?? "";
  return [from, whoseMoneyLabel(tx, formatRinggit), tx.note]
    .filter(Boolean)
    .join(" · ");
}

/** The row's amount: signed for money in or out, bare for a transfer. */
export function txRowAmount(tx: Pick<Transaction, "type" | "amount">): string {
  const formatted = formatRinggit(tx.amount);
  if (tx.type === "income") return `+${formatted}`;
  if (tx.type === "expense") return `-${formatted}`;
  return formatted;
}

/** A day heading's figure: "+RM 50.00", "-RM 12.50", or "RM 0.00". */
export function dayNetLabel(net: number): string {
  const formatted = formatRinggit(Math.abs(net));
  return net > 0 ? `+${formatted}` : net < 0 ? `-${formatted}` : formatted;
}

/**
 * "Today" or "Yesterday" for a day heading, or null so each client keeps its
 * own date wording for older days. Dates are the list's own "YYYY-MM-DD";
 * `today` is passed in, so the answer never depends on a clock here.
 */
export function relativeDay(date: string, today: string): "Today" | "Yesterday" | null {
  if (date === today) return "Today";
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return date === d.toISOString().slice(0, 10) ? "Yesterday" : null;
}

/** The headline when the list is narrowed to one thing: what it cost you, how often. */
export interface ItemSummary {
  /** Expenses that cost you something. */
  count: number;
  /** Your share, as budgets count it: someone else's part left out. */
  total: number;
  average: number;
  /** "6 times · RM 57.50 on average", or "Once". */
  label: string;
}

/**
 * What a filtered list cost you: "RM 345.00", then "6 times · RM 57.50 on
 * average". Your share, so it agrees with the budget for the same item; an
 * expense paid entirely with someone else's money is left out of the count
 * too. Income and transfers are not spending. Null when nothing counts.
 */
export function itemSummary(
  txs: Pick<Transaction, "type" | "amount" | "forOthers" | "othersAmount">[],
): ItemSummary | null {
  let count = 0;
  let total = 0;
  for (const t of txs) {
    if (t.type !== "expense" || t.forOthers) continue;
    const share = t.amount - (t.othersAmount ?? 0);
    if (share <= 0) continue;
    count += 1;
    total += share;
  }
  if (count === 0) return null;
  total = Math.round(total * 100) / 100;
  const average = Math.round((total / count) * 100) / 100;
  const label = count === 1 ? "Once" : `${count} times · ${formatRinggit(average)} on average`;
  return { count, total, average, label };
}

/**
 * The transaction entered most recently, whatever date it was for, so you can
 * see where you left off. `createdMs` is when it was saved; rows without one
 * (older data) are skipped. The first wins a tie. Null when none has a time.
 */
export function lastAdded<T>(txs: T[], createdMs: (t: T) => number | undefined): T | null {
  let best: T | null = null;
  let bestMs = -Infinity;
  for (const t of txs) {
    const ms = createdMs(t);
    if (ms === undefined || !(ms > bestMs)) continue;
    best = t;
    bestMs = ms;
  }
  return best;
}

/** A note as compared: trimmed, lower case, runs of spaces as one. */
function noteKey(note: string): string {
  return note.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * What a note is offered for: the form's type, its picked category (null
 * when none is picked, or for income and transfers, which have none) and,
 * for income, its source.
 */
export type NoteMatch = {
  type: Transaction["type"];
  categoryId: string | null;
  source?: IncomeSource;
};

/**
 * Notes worth offering again under the note field: written twice or more,
 * on the same type of transaction, in the picked category (any, when none
 * is picked) and for income from the same source (missing is earned), so a
 * salary is never offered the mamak. Narrowed to what is typed so far and
 * dropped once the typed note already matches. Most used first, then most
 * recently used; each shown as it was last written.
 */
export function repeatedNotes(
  txs: (Pick<Transaction, "note" | "categoryId" | "date" | "time" | "source"> & {
    type?: Transaction["type"];
  })[],
  match: NoteMatch,
  typed: string,
  limit = 4,
): string[] {
  const { type, categoryId } = match;
  const source = match.source ?? DEFAULT_INCOME_SOURCE;
  const groups = new Map<string, { count: number; last: string; text: string }>();
  for (const tx of txs) {
    if ((tx.type ?? "expense") !== type) continue;
    if (categoryId && tx.categoryId !== categoryId) continue;
    if (type === "income" && (tx.source ?? DEFAULT_INCOME_SOURCE) !== source) continue;
    const key = noteKey(tx.note ?? "");
    if (!key) continue;
    const when = `${tx.date}T${tx.time ?? "00:00"}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { count: 1, last: when, text: tx.note!.trim() });
    else {
      g.count += 1;
      if (when > g.last) {
        g.last = when;
        g.text = tx.note!.trim();
      }
    }
  }
  const want = noteKey(typed);
  return [...groups.entries()]
    .filter(([key, g]) => g.count >= 2 && key !== want && key.includes(want))
    .sort(([ka, a], [kb, b]) =>
      b.count - a.count || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) || (ka < kb ? -1 : ka > kb ? 1 : 0),
    )
    .slice(0, limit)
    .map(([, g]) => g.text);
}
