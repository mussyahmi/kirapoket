/**
 * The money maths, checked against `fixtures/money.json`.
 *
 *   npm test
 *
 * Same shape as `cycle.test.ts`: the fixture cases lock the exact figures this
 * implementation produces, and the invariants state what has to be true of any
 * figures at all. The second half is the part a Kotlin or Swift port can be
 * held to without copying a table of answers.
 *
 * These are the numbers a user checks against their bank app. If Android says
 * RM2,285.92 and iOS says RM2,340.18, the bug is not in one of them: it is in
 * there being two answers.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Category, Transaction } from "./types.ts";
import {
  heldForOthersBalance,
  incomeSourceOf,
  isEarnedIncome,
  isNonIncomeInflow,
  isOwnExpense,
  isSplitExpense,
  nonIncomeInflowBreakdown,
  othersShare,
  ownShare,
  sumEarnedIncome,
  sumGiftIncome,
  sumNonIncomeInflow,
} from "./income.ts";
import {
  categorySubtreeIds,
  computeBudgetImpact,
  countWeekdays,
  dailyBudgetDays,
  effectiveCatBudget,
} from "./budget.ts";
import {
  amountDueNow,
  dueDateInCycle,
  dueThisCycle,
  outstandingBeforePayday,
} from "./dueDates.ts";

type Range = { start: string; end: string };

const fx = JSON.parse(
  readFileSync(new URL("../../fixtures/money.json", import.meta.url), "utf8"),
) as {
  scenario: {
    cycle: Range;
    today: string;
    categories: Category[];
    transactions: Transaction[];
  };
  shares: { name: string; why: string; tx: Transaction; expect: Record<string, unknown> }[];
  incomeTotals: { why: string; expect: Record<string, unknown> };
  weekdayCounts: { why: string; expect: Record<string, number> };
  budgets: {
    name: string;
    why: string;
    categoryId: string;
    range: Range | null;
    expect: { effectiveBudget: number; dailyDays: number };
  }[];
  subtrees: { rootId: string; expect: string[] }[];
  impacts: {
    name: string;
    why: string;
    categoryId: string;
    amount: number;
    excludeTransactionId: string | null;
    expect: unknown;
  }[];
  dueDates: { name: string; why: string; dueDay: number; range: Range; expect: string | null }[];
  dueThisCycle: { why: string; expect: unknown[]; outstandingBeforePayday: number };
  splitBillNote: { why: string; transactionId: string; expect: Record<string, unknown> };
  debts: {
    name: string;
    why: string;
    debt: { amount: number; installmentAmount?: number };
    expect: number;
  }[];
};

const { categories, transactions, cycle, today } = fx.scenario;

const d = (s: string) => {
  const [y, m, day] = s.split("-").map(Number);
  return new Date(y, m - 1, day);
};
const iso = (x: Date) =>
  `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(
    x.getDate(),
  ).padStart(2, "0")}`;
const asRange = (r: Range) => ({ start: d(r.start), end: d(r.end) });
const catById = (id: string) => categories.find((c) => c.id === id)!;

// ── Fixture cases ─────────────────────────────────────────────────────────

for (const c of fx.shares) {
  test(`share: ${c.name}`, () => {
    assert.deepEqual(
      {
        own: ownShare(c.tx),
        others: othersShare(c.tx),
        isOwnExpense: isOwnExpense(c.tx),
        isSplit: isSplitExpense(c.tx),
      },
      c.expect,
      c.why,
    );
  });
}

test("income totals", () => {
  assert.deepEqual(
    {
      earned: sumEarnedIncome(transactions),
      gifts: sumGiftIncome(transactions),
      nonIncomeInflow: sumNonIncomeInflow(transactions),
      breakdown: nonIncomeInflowBreakdown(transactions),
      heldForOthers: heldForOthersBalance(transactions),
      sourceOfUntagged: incomeSourceOf(
        transactions.find((t) => t.id === "i7")!,
      ),
      countedAsIncome: transactions.filter(isEarnedIncome).map((t) => t.id),
      countedAsNonIncome: transactions.filter(isNonIncomeInflow).map((t) => t.id),
      countedAsOwnSpending: transactions.filter(isOwnExpense).map((t) => t.id),
      totalOwnSpending: Number(
        transactions.reduce((s, t) => s + ownShare(t), 0).toFixed(2),
      ),
    },
    fx.incomeTotals.expect,
    fx.incomeTotals.why,
  );
});

test("weekday counts across the cycle", () => {
  const r = asRange(cycle);
  assert.deepEqual(
    {
      everyDay: countWeekdays([0, 1, 2, 3, 4, 5, 6], r),
      monToFri: countWeekdays([1, 2, 3, 4, 5], r),
      weekendsOnly: countWeekdays([0, 6], r),
      none: countWeekdays([], r),
    },
    fx.weekdayCounts.expect,
    fx.weekdayCounts.why,
  );
});

for (const c of fx.budgets) {
  test(`budget: ${c.name}`, () => {
    const category = catById(c.categoryId);
    const r = c.range ? asRange(c.range) : undefined;
    assert.deepEqual(
      {
        effectiveBudget: effectiveCatBudget(category, r),
        dailyDays: dailyBudgetDays(category, r),
      },
      c.expect,
      c.why,
    );
  });
}

for (const s of fx.subtrees) {
  test(`subtree of ${s.rootId}`, () => {
    assert.deepEqual([...categorySubtreeIds(categories, s.rootId)].sort(), s.expect);
  });
}

for (const c of fx.impacts) {
  test(`budget impact: ${c.name}`, () => {
    assert.deepEqual(
      computeBudgetImpact({
        categories,
        transactions,
        categoryId: c.categoryId,
        amount: c.amount,
        cycleStartStr: cycle.start,
        cycleEndStr: cycle.end,
        excludeTransactionId: c.excludeTransactionId ?? undefined,
      }),
      c.expect,
      c.why,
    );
  });
}

for (const c of fx.dueDates) {
  test(`due date: ${c.name}`, () => {
    const r = asRange(c.range);
    const date = dueDateInCycle(c.dueDay, r.start, r.end);
    assert.equal(date ? iso(date) : null, c.expect, c.why);
  });
}

test("bills due this cycle", () => {
  const r = asRange(cycle);
  const due = dueThisCycle(categories, transactions, r.start, r.end, d(today));
  assert.deepEqual(
    due.map((s) => ({
      categoryId: s.category.id,
      state: s.state,
      paid: s.paid,
      expected: s.expected ?? null,
      outstanding: s.outstanding ?? null,
      date: iso(s.date),
      daysAway: s.daysAway,
    })),
    fx.dueThisCycle.expect,
    fx.dueThisCycle.why,
  );
  assert.equal(
    outstandingBeforePayday(due),
    fx.dueThisCycle.outstandingBeforePayday,
  );
});

test("all four due states are actually covered by the fixtures", () => {
  // A fixture set that never produces `partial` would let a port drop the
  // state entirely and still pass.
  const states = new Set(
    (fx.dueThisCycle.expect as { state: string }[]).map((s) => s.state),
  );
  assert.deepEqual(
    [...states].sort(),
    ["due", "overdue", "paid", "partial"],
    "the scenario must exercise every DueState",
  );
});

test("a bill settled with someone else's money", () => {
  const r = asRange(cycle);
  const due = dueThisCycle(categories, transactions, r.start, r.end, d(today));
  const bill = due.find((s) => s.category.id === "insurance")!;
  const tx = transactions.find((t) => t.id === fx.splitBillNote.transactionId)!;
  assert.deepEqual(
    {
      amount: tx.amount,
      yourShare: ownShare(tx),
      creditedToTheBill: bill.paid,
      stillOutstanding: bill.outstanding,
      billState: bill.state,
      countedAgainstTheBudget: computeBudgetImpact({
        categories,
        transactions,
        categoryId: "insurance",
        amount: 0,
        cycleStartStr: cycle.start,
        cycleEndStr: cycle.end,
      })?.spent,
    },
    fx.splitBillNote.expect,
    fx.splitBillNote.why,
  );
});

for (const c of fx.debts) {
  test(`amount due now: ${c.name}`, () => {
    assert.equal(amountDueNow(c.debt), c.expect, c.why);
  });
}

// ── Invariants ────────────────────────────────────────────────────────────
// The rules a second implementation has to satisfy, beyond reproducing the
// table above.

/** Deterministic pseudo-random, so a failure is reproducible. */
function lcg(seed: number) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** Amounts and splits a form could actually produce, awkward ones included. */
function* syntheticExpenses(): Generator<Transaction> {
  const rand = lcg(7);
  const base = {
    userId: "u1",
    type: "expense" as const,
    date: "2026-04-01",
    accountId: "a1",
    createdAt: "2026-04-01T00:00:00.000Z",
  };
  for (let i = 0; i < 2000; i++) {
    // Two decimals most of the time, three sometimes, to catch sen rounding.
    const amount = Math.round(rand() * 500_00) / 100;
    const kind = i % 4;
    if (kind === 0) yield { ...base, id: `e${i}`, amount };
    else if (kind === 1) yield { ...base, id: `e${i}`, amount, forOthers: true };
    else if (kind === 2)
      yield { ...base, id: `e${i}`, amount, othersAmount: Math.round(rand() * amount * 100) / 100 };
    else
      // Deliberately out of range: above the amount, and negative.
      yield {
        ...base,
        id: `e${i}`,
        amount,
        othersAmount: Math.round((rand() * 2 - 0.5) * amount * 1000) / 1000,
      };
  }
}

test("your share and their share always add back to the amount", () => {
  for (const tx of syntheticExpenses()) {
    const own = ownShare(tx);
    const others = othersShare(tx);
    assert.ok(own >= 0, `negative own share ${own} on ${JSON.stringify(tx)}`);
    assert.ok(others >= 0, `negative others share ${others} on ${JSON.stringify(tx)}`);
    assert.ok(
      own <= tx.amount + 0.005,
      `own share ${own} exceeds amount ${tx.amount}`,
    );
    assert.ok(
      Math.abs(own + others - tx.amount) < 0.005,
      `${own} + ${others} does not make ${tx.amount} (${JSON.stringify(tx)})`,
    );
  }
});

test("shares are whole sen, never fractions of one", () => {
  for (const tx of syntheticExpenses()) {
    for (const v of [ownShare(tx), othersShare(tx)]) {
      assert.equal(
        Math.round(v * 100),
        Number((v * 100).toFixed(0)),
        `${v} is not a whole number of sen`,
      );
      assert.ok(
        Math.abs(v * 100 - Math.round(v * 100)) < 1e-6,
        `${v} is a fraction of a sen`,
      );
    }
  }
});

test("income and transfers contribute no share at all", () => {
  for (const type of ["income", "transfer"] as const) {
    const tx = {
      id: "z",
      userId: "u1",
      type,
      amount: 123.45,
      date: "2026-04-01",
      accountId: "a1",
      createdAt: "",
      othersAmount: 50,
      forOthers: true,
    } as unknown as Transaction;
    assert.equal(ownShare(tx), 0);
    assert.equal(othersShare(tx), 0);
    assert.equal(isOwnExpense(tx), false);
  }
});

test("a subtree contains its root and every descendant", () => {
  for (const c of categories) {
    const ids = categorySubtreeIds(categories, c.id);
    assert.ok(ids.has(c.id), `${c.id} is missing from its own subtree`);
    // Closed downwards: anything whose parent is in the set is in the set.
    for (const other of categories) {
      if (other.parentId && ids.has(other.parentId)) {
        assert.ok(
          ids.has(other.id),
          `${other.id} has parent ${other.parentId} in the subtree but is not in it`,
        );
      }
    }
  }
});

test("weekday subsets partition the cycle's days", () => {
  const r = asRange(cycle);
  const total = countWeekdays([0, 1, 2, 3, 4, 5, 6], r);
  // Inclusive day count, computed independently of countWeekdays.
  const days =
    Math.round((d(cycle.end).getTime() - d(cycle.start).getTime()) / 86_400_000) + 1;
  assert.equal(total, days, "every-day count must equal the cycle's length");
  for (const split of [
    [[1, 2, 3, 4, 5], [0, 6]],
    [[0], [1, 2, 3, 4, 5, 6]],
    [[0, 1, 2], [3, 4, 5, 6]],
  ]) {
    assert.equal(
      countWeekdays(split[0], r) + countWeekdays(split[1], r),
      total,
      `${JSON.stringify(split)} does not partition the cycle`,
    );
  }
});

test("a resolved due date is inside its cycle, on the clamped day", () => {
  const ranges: Range[] = [
    cycle,
    { start: "2026-04-01", end: "2026-04-30" },
    { start: "2026-02-01", end: "2026-02-28" },
    { start: "2026-01-29", end: "2026-02-27" },
    { start: "2026-03-10", end: "2026-03-20" },
  ];
  for (const r of ranges) {
    const { start, end } = asRange(r);
    for (let dueDay = 1; dueDay <= 31; dueDay++) {
      const date = dueDateInCycle(dueDay, start, end);
      if (!date) continue;
      assert.ok(
        date >= start && date <= end,
        `due day ${dueDay} resolved to ${iso(date)}, outside ${r.start}..${r.end}`,
      );
      const lastOfItsMonth = new Date(
        date.getFullYear(),
        date.getMonth() + 1,
        0,
      ).getDate();
      assert.equal(
        date.getDate(),
        Math.min(dueDay, lastOfItsMonth),
        `due day ${dueDay} should clamp to ${Math.min(dueDay, lastOfItsMonth)} in that month`,
      );
    }
  }
});

test("outstanding before payday is the unpaid bills and nothing else", () => {
  const r = asRange(cycle);
  const due = dueThisCycle(categories, transactions, r.start, r.end, d(today));
  const total = outstandingBeforePayday(due);
  assert.ok(total >= 0, "a negative amount outstanding is not a thing");
  const byHand = due
    .filter((s) => s.state !== "paid")
    .reduce((acc, s) => acc + (s.outstanding ?? 0), 0);
  assert.equal(total, byHand);
  for (const s of due) {
    if (s.expected === undefined) {
      assert.equal(s.outstanding, undefined, "no bill amount means nothing to owe");
      continue;
    }
    assert.ok(s.outstanding! >= 0, `negative outstanding on ${s.category.id}`);
    assert.equal(
      s.outstanding,
      Math.max(s.expected - s.paid, 0),
      `outstanding on ${s.category.id} is not expected minus paid`,
    );
    // A bill cannot be settled and still owe money, or unsettled and owe none.
    if (s.state === "paid") assert.equal(s.outstanding, 0);
  }
});

test("a bill is never listed on a date outside its cycle", () => {
  const r = asRange(cycle);
  const due = dueThisCycle(categories, transactions, r.start, r.end, d(today));
  for (const s of due) {
    assert.ok(
      s.date >= r.start && s.date <= r.end,
      `${s.category.id} is due ${iso(s.date)}, outside the cycle`,
    );
  }
  // Sorted soonest first, because the dashboard shows the top of this list.
  for (let i = 1; i < due.length; i++) {
    assert.ok(
      due[i - 1].date <= due[i].date,
      "bills are not sorted by date",
    );
  }
});

test("budget impact never disagrees with itself", () => {
  for (const c of categories) {
    for (const amount of [0, 1, 999.99]) {
      const impact = computeBudgetImpact({
        categories,
        transactions,
        categoryId: c.id,
        amount,
        cycleStartStr: cycle.start,
        cycleEndStr: cycle.end,
      });
      if (!impact) continue;
      assert.ok(impact.budget > 0, "a null budget should have returned null");
      assert.ok(impact.spent >= 0, `negative spend on ${c.id}`);
      assert.ok(
        Math.abs(impact.projected - (impact.spent + amount)) < 1e-9,
        `projected is not spent plus amount on ${c.id}`,
      );
      assert.equal(impact.categoryName, c.name);
    }
  }
});

test("spending outside the cycle never counts towards it", () => {
  const outside: Transaction[] = [
    { ...transactions[0], id: "before", date: "2026-03-24", amount: 500, categoryId: "celcom" },
    { ...transactions[0], id: "after", date: "2026-04-25", amount: 500, categoryId: "celcom" },
  ];
  const args = {
    categories,
    categoryId: "celcom",
    amount: 0,
    cycleStartStr: cycle.start,
    cycleEndStr: cycle.end,
  };
  assert.equal(
    computeBudgetImpact({ ...args, transactions })?.spent,
    computeBudgetImpact({ ...args, transactions: [...transactions, ...outside] })?.spent,
    "a transaction a day either side of the cycle changed the total",
  );
});

test("a debt never asks for more than is left", () => {
  for (const amount of [0, 0.5, 150, 400, 12000]) {
    for (const installmentAmount of [undefined, 0, 1, 400, 99999]) {
      const asked = amountDueNow({ amount, installmentAmount });
      assert.ok(
        asked <= amount + 1e-9,
        `asked ${asked} on a balance of ${amount} (instalment ${installmentAmount})`,
      );
      assert.ok(asked >= 0, `negative amount due on ${amount}`);
    }
  }
});
