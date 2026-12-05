/**
 * How the transaction list orders, groups and words its rows.
 *
 * Extracted from the transactions page and AppContext so the Android client
 * lists the same rows under the same headings with the same words; pinned by
 * the `list` cases in `fixtures/balance.json`.
 */

import { whoseMoneyLabel } from "./income.ts";
import type { Category, Transaction } from "./types.ts";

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
