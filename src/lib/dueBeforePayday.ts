/**
 * Home's "Due before payday" card: unpaid category bills and debts you owe
 * that fall due by payday, as rows, in order, worded, with their total.
 *
 * Out of the page so the Android client can be held to it by
 * `fixtures/money.json` (`dueBeforePayday`). Links are left to each client:
 * a row says what it is (`categoryId` or `debtIds`), not where it goes.
 */
import { amountDueNow, type DueStatus } from "./dueDates.ts";
import { summaryMoney } from "./cycleSummary.ts";
import type { Debt } from "./types.ts";

export type DueDebt = Pick<
  Debt,
  | "id"
  | "personName"
  | "amount"
  | "installmentAmount"
  | "note"
  | "direction"
  | "dueDate"
  | "settled"
>;

export interface DueRow {
  key: string;
  /** Set for a category bill: logging a transaction in it settles it. */
  categoryId?: string;
  /** Set for debts: paying goes through the debt's own pay flow. */
  debtIds?: string[];
  name: string;
  /** Undefined when a bill has no budget, so there is no honest figure. */
  amount?: number;
  /** yyyy-MM-dd */
  date: string;
  daysAway: number;
  overdue: boolean;
  /** The line under the name: "Me · 2 days overdue · RM 300.00 left in total". */
  detail: string;
}

export interface DueBeforePayday {
  rows: DueRow[];
  total: number;
  /** Rows with no amount, which the total therefore leaves out. */
  noAmountCount: number;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Whole calendar days from [from] to [to], both yyyy-MM-dd. */
function daysBetween(from: string, to: string): number {
  const ms = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) -
    Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  return Math.round(ms / 86_400_000);
}

function when(daysAway: number, overdue: boolean): string {
  if (overdue) {
    const n = Math.abs(daysAway);
    return `${n} day${n === 1 ? "" : "s"} overdue`;
  }
  if (daysAway === 0) return "Due today";
  if (daysAway === 1) return "Due tomorrow";
  return `Due in ${daysAway} days`;
}

/**
 * [bills] is `dueThisCycle(...)` for the cycle on screen; [today] and
 * [cycleEnd] are yyyy-MM-dd. Paid bills drop out. Debts are grouped by
 * person *and* due date, never by person alone: three debts to one person
 * on three days are three facts, and merging them reports money as overdue
 * that is not due yet.
 */
export function dueBeforePayday(
  bills: DueStatus[],
  debts: DueDebt[],
  today: string,
  cycleEnd: string,
): DueBeforePayday {
  const billRows: DueRow[] = bills
    .filter((b) => b.state !== "paid")
    .map((b) => {
      const overdue = b.state === "overdue";
      const progress =
        b.state === "partial" && b.expected
          ? `${summaryMoney(b.paid)} of ${summaryMoney(b.expected)} paid`
          : null;
      return {
        key: b.category.id,
        categoryId: b.category.id,
        name: b.category.name,
        amount: b.outstanding,
        date: iso(b.date),
        daysAway: b.daysAway,
        overdue,
        detail: when(b.daysAway, overdue) + (progress ? ` · ${progress}` : ""),
      };
    });

  const byDue = new Map<
    string,
    { person: string; total: number; balance: number; count: number; note?: string; date: string; ids: string[] }
  >();
  for (const d of debts) {
    if (d.settled || d.direction !== "i_owe" || !d.dueDate || d.dueDate > cycleEnd) continue;
    const key = `${d.personName}|${d.dueDate}`;
    const seen = byDue.get(key);
    // What falls due is one instalment, not the balance behind it.
    const due = amountDueNow(d);
    if (seen) {
      seen.total += due;
      seen.balance += d.amount;
      seen.count += 1;
      seen.ids.push(d.id);
    } else {
      byDue.set(key, { person: d.personName, total: due, balance: d.amount, count: 1, note: d.note, date: d.dueDate, ids: [d.id] });
    }
  }
  const debtRows: DueRow[] = [...byDue.entries()].map(([key, v], i) => {
    // A lone debt's note names it better than the person does ("Me" names
    // nothing), so the note takes the title and the person moves below.
    const alone = v.count === 1 && !!v.note;
    const daysAway = daysBetween(today, v.date);
    const overdue = daysAway < 0;
    // An instalment shown alone reads like the whole debt, so the balance
    // behind it goes beside it.
    const progress =
      v.count > 1
        ? `${v.count} items`
        : v.balance > v.total + 0.005
          ? `${summaryMoney(v.balance)} left in total`
          : null;
    return {
      key: `debt:${key}:${i}`,
      debtIds: v.ids,
      name: alone ? v.note! : v.person,
      amount: v.total,
      date: v.date,
      daysAway,
      overdue,
      detail: (alone ? `${v.person} · ` : "") + when(daysAway, overdue) + (progress ? ` · ${progress}` : ""),
    };
  });

  // Soonest first, then biggest; rows with no amount sit last within a day.
  const rows = [...billRows, ...debtRows].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (b.amount ?? -1) - (a.amount ?? -1);
  });

  return {
    rows,
    total: rows.reduce((sum, r) => sum + (r.amount ?? 0), 0),
    noAmountCount: rows.filter((r) => r.amount === undefined).length,
  };
}
