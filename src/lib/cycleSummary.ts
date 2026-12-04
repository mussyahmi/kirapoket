/**
 * The cycle summary card's figures and wording, out of the component so the
 * Android client can be held to them by `fixtures/summary.json`.
 *
 * Everything the card prints that is not a plain prop lives here: the hero
 * figure, the meter's two labels, the "vs last cycle" pill, the deltas under
 * Income and Expenses, and the footer lines. The component only lays it out.
 */
import {
  heldForOthersBalance,
  nonIncomeInflowBreakdown,
  ownShare,
  sumEarnedIncome,
  sumGiftIncome,
} from "./income.ts";
import type { Transaction } from "./types.ts";

/**
 * Ringgit as the card prints them: rounded to the sen first, so a sum that
 * lands on -0.0000001 prints "RM 0.00" rather than "-RM 0.00".
 */
export function summaryMoney(n: number): string {
  const v = parseFloat(n.toFixed(2));
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
  }).format(v === 0 ? 0 : v);
}

/** One cycle's figures, from its transactions. */
export interface CycleFigures {
  /** Earned income and gifts; loans and withdrawals are not income. */
  income: number;
  /** Your own share of what was spent. */
  expenses: number;
  remaining: number;
  /** Loans taken and savings withdrawn: money in that isn't income. */
  borrowed: number;
  borrowedLabel: string;
  gifts: number;
  held: { held: number; paid: number; left: number };
}

export function cycleFigures(txs: Transaction[]): CycleFigures {
  const income = sumEarnedIncome(txs);
  const expenses = txs.reduce((s, t) => s + ownShare(t), 0);
  const nonIncome = nonIncomeInflowBreakdown(txs);
  return {
    income,
    expenses,
    remaining: income - expenses,
    borrowed: nonIncome.total,
    borrowedLabel:
      nonIncome.borrowed > 0 && nonIncome.withdrawn > 0
        ? "Borrowed or withdrawn this cycle"
        : nonIncome.borrowed > 0
          ? "Borrowed this cycle"
          : "Withdrawn from savings this cycle",
    gifts: sumGiftIncome(txs),
    held: heldForOthersBalance(txs),
  };
}

/**
 * The meter under the hero. Null when there is nothing to measure against.
 * Never rounds a non-zero remainder away: "0% left" under "RM 16.97
 * remaining" reads as a contradiction, and going over says so.
 */
export interface SpendMeterView {
  /** Bar fill, 0 to 100. */
  fill: number;
  spentLabel: string;
  leftLabel: string;
  over: boolean;
}

export function spendMeterView(
  spent: number,
  total: number,
  remaining: number,
): SpendMeterView | null {
  if (!(total > 0)) return null;
  const pct = (spent / total) * 100;
  const leftPct = 100 - pct;
  const over = remaining < 0;
  return {
    fill: Math.min(Math.max(pct, 0), 100),
    spentLabel: `${pct >= 99.5 && pct < 100 ? "~100" : Math.round(pct)}% spent`,
    leftLabel: over
      ? "over budget"
      : remaining > 0 && leftPct < 0.5
        ? "<1% left"
        : `${Math.max(0, Math.round(leftPct))}% left`,
    over,
  };
}

/** The pill under the hero: "RM 120.00 vs last cycle", or null for none. */
export function heroDelta(
  remaining: number,
  prevRemaining: number | undefined,
  hasPrev: boolean,
): { up: boolean; label: string } | null {
  const diff = prevRemaining === undefined ? 0 : remaining - prevRemaining;
  if (!hasPrev || Math.abs(diff) < 0.01) return null;
  return { up: diff > 0, label: `${summaryMoney(Math.abs(diff))} vs last cycle` };
}

/**
 * The line under Income or Expenses, and beside each category. "new" when
 * last cycle had none of it; "same as last" (only with [showZero]) within a
 * sen; otherwise an arrow and the difference, good when spending fell or
 * income rose. [money] prints the difference: the summary card rounds with
 * [summaryMoney], the category list prints with plain `formatRinggit`.
 */
export type DeltaView =
  | { kind: "new" }
  | { kind: "same" }
  | { kind: "change"; up: boolean; good: boolean; amount: string };

export function deltaView(
  current: number,
  prev: number | undefined,
  direction: "expense" | "income" = "expense",
  showZero = false,
  money: (n: number) => string = summaryMoney,
): DeltaView | null {
  if ((prev === undefined || prev === 0) && current > 0) return { kind: "new" };
  if (prev === undefined) return null;
  const diff = current - prev;
  if (Math.abs(diff) < 0.01) return showZero ? { kind: "same" } : null;
  const up = diff > 0;
  return {
    kind: "change",
    up,
    good: direction === "expense" ? !up : up,
    amount: money(Math.abs(diff)),
  };
}

/**
 * The held-for-others footer line, shown whenever anything was held,
 * including once it is all spent: a balance that vanishes at zero looks
 * like a bug.
 */
export function heldLine(
  held: { held: number; left: number } | undefined,
): { label: string; amount: string; overpaid: boolean } | null {
  if (!held || !(held.held > 0)) return null;
  const overpaid = held.left < -0.005;
  return {
    label:
      held.left > 0.005
        ? "Still holding for others"
        : overpaid
          ? "Paid for others beyond what you held"
          : "All of what you held has been paid out",
    amount: summaryMoney(Math.abs(held.left)),
    overpaid,
  };
}
