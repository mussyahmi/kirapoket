import { addMonths, format, parseISO } from "date-fns";
import { amountDueNow } from "./dueDates.ts";

/**
 * Paying a person's whole group at once. "month" pays what is due now on
 * each entry, as the Due before payday card adds it up: one instalment on an
 * instalment debt, the whole of anything else. "full" settles everything.
 *
 * Same per-entry rules as paying one entry: what reaches zero settles, and an
 * instalment debt that is still open moves its due date on a month, since
 * its due date is the next payment.
 */
export type PayAllMode = "month" | "full";

export interface PayAllDebt {
  id: string;
  amount: number;
  installmentAmount?: number;
  dueDate?: string;
}

/** One entry of a Pay all and what was paid on it, kept on the transaction. */
export interface PaidDebt {
  id: string;
  amount: number;
}

export interface PayAllUpdate {
  id: string;
  amount: number;
  settled: boolean;
  dueDate?: string;
}

const sen = (n: number) => Math.round(n * 100) / 100;

export function payAllPlan(
  debts: PayAllDebt[],
  mode: PayAllMode,
): { total: number; updates: PayAllUpdate[]; settledIds: string[]; paid: PaidDebt[] } {
  let total = 0;
  const paid: PaidDebt[] = [];
  const updates: PayAllUpdate[] = debts.map((d) => {
    const pay = sen(mode === "full" ? d.amount : amountDueNow(d));
    total += pay;
    paid.push({ id: d.id, amount: pay });
    const left = sen(d.amount - pay);
    if (left <= 0) return { id: d.id, amount: 0, settled: true };
    return {
      id: d.id,
      amount: left,
      settled: false,
      ...(d.installmentAmount && d.dueDate
        ? { dueDate: format(addMonths(parseISO(d.dueDate), 1), "yyyy-MM-dd") }
        : {}),
    };
  });
  return {
    total: sen(total),
    updates,
    settledIds: updates.filter((u) => u.settled).map((u) => u.id),
    paid,
  };
}

/** True when "this month" differs from "in full", so the choice is worth showing. */
export function hasMonthlyPart(debts: PayAllDebt[]): boolean {
  return debts.some((d) => amountDueNow(d) < d.amount);
}
