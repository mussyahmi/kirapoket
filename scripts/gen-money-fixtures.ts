/**
 * Regenerates `fixtures/money.json` from the current implementation.
 *
 *   npm run fixtures
 *
 * The companion to `fixtures/cycle.json`. Where that one pins where a cycle
 * begins and ends, this one pins what the numbers inside it come to: whose
 * money an expense was, what a budget resolves to for a cycle, and whether a
 * bill counts as paid.
 *
 * These are the figures a user checks against their bank app, so they are the
 * figures three clients have to agree on to the sen. Generated rather than
 * hand-written so they pin the behaviour that actually shipped, and read as a
 * diff: a changed expectation here means someone's totals moved.
 */

import type { Category, Transaction } from "../src/lib/types.ts";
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
} from "../src/lib/income.ts";
import {
  categorySubtreeIds,
  computeBudgetImpact,
  countWeekdays,
  dailyBudgetDays,
  effectiveCatBudget,
} from "../src/lib/budget.ts";
import {
  amountDueNow,
  dueDateInCycle,
  dueThisCycle,
  outstandingBeforePayday,
} from "../src/lib/dueDates.ts";

// ── The scenario ──────────────────────────────────────────────────────────
// One cycle, one set of categories, one ledger. Fixed dates, because a
// fixture that depends on today is not a fixture.

/** Salary day 25, so the cycle straddles two calendar months as a real one does. */
const CYCLE = { start: "2026-03-25", end: "2026-04-24" };
/** Partway through the cycle, so a due date can be behind it and ahead of it. */
const TODAY = "2026-04-05";

const d = (s: string) => {
  const [y, m, day] = s.split("-").map(Number);
  return new Date(y, m - 1, day);
};

const cat = (c: Partial<Category> & { id: string; name: string }): Category => ({
  userId: "u1",
  level: 2,
  parentId: null,
  ...c,
}) as Category;

/**
 * A three-level tree, because a transaction can be tagged at any level and
 * the budget rollup has to find it either way.
 *
 *   Needs
 *     Utilities        budget 300 / cycle
 *       CelcomDigi     budget  80 / cycle, due 15th
 *     Home Loan        budget 2079 / cycle, due 1st
 *     Rent             budget 1200 / cycle, due 31st
 *     Food             budget  30 / day, weekdays Mon-Fri
 *       Groceries      no budget
 *     Pocket           budget  10 / day (30 saved days), due 20th
 *   Wants              no budget
 */
const categories: Category[] = [
  cat({ id: "needs", name: "Needs", level: 1, type: "needs" }),
  cat({
    id: "util",
    name: "Utilities",
    parentId: "needs",
    budget: 300,
    budgetType: "cycle",
  }),
  cat({
    id: "celcom",
    name: "CelcomDigi",
    level: 3,
    parentId: "util",
    budget: 80,
    budgetType: "cycle",
    dueDay: 15,
  }),
  cat({
    id: "loan",
    name: "Home Loan",
    parentId: "needs",
    budget: 2079,
    budgetType: "cycle",
    dueDay: 1,
  }),
  cat({
    id: "rent",
    name: "Rent",
    parentId: "needs",
    budget: 1200,
    budgetType: "cycle",
    // Day 31 exists in March but not in April. The cycle contains 31 March.
    dueDay: 31,
  }),
  cat({
    id: "food",
    name: "Food",
    parentId: "needs",
    budget: 30,
    budgetType: "daily",
    budgetWeekdays: [1, 2, 3, 4, 5],
  }),
  cat({ id: "groceries", name: "Groceries", level: 3, parentId: "food" }),
  cat({
    id: "pocket",
    name: "Pocket",
    parentId: "needs",
    budget: 10,
    budgetType: "daily",
    budgetDays: 30,
    // A per-day allowance with a due day. It must NOT stand in as a bill.
    dueDay: 20,
  }),
  cat({
    id: "internet",
    name: "Internet",
    parentId: "needs",
    budget: 150,
    budgetType: "cycle",
    // Still ahead of today, so an incomplete payment reads as partial rather
    // than overdue. Without a bill in this position the `partial` state is
    // unreachable, because a passed date outranks it.
    dueDay: 22,
  }),
  cat({
    id: "insurance",
    name: "Insurance",
    parentId: "needs",
    budget: 100,
    budgetType: "cycle",
    dueDay: 23,
  }),
  cat({ id: "wants", name: "Wants", level: 1, type: "wants" }),
];

const tx = (t: Partial<Transaction> & { id: string }): Transaction => ({
  userId: "u1",
  type: "expense",
  amount: 0,
  date: CYCLE.start,
  accountId: "a1",
  createdAt: "2026-03-25T00:00:00.000Z",
  ...t,
}) as Transaction;

const transactions: Transaction[] = [
  // The phone bill, paid in full with own money: settles its category.
  tx({ id: "t1", amount: 80, date: "2026-04-15", categoryId: "celcom" }),
  // Part of the home loan only: partial, and still owing.
  tx({ id: "t2", amount: 1000, date: "2026-04-01", categoryId: "loan" }),
  // A split expense: RM20 of the RM50 was someone else's money.
  tx({
    id: "t3",
    amount: 50,
    date: "2026-03-28",
    categoryId: "food",
    othersAmount: 20,
  }),
  // Entirely someone else's money: moves an account, never your spending.
  tx({
    id: "t4",
    amount: 60,
    date: "2026-03-30",
    categoryId: "groceries",
    forOthers: true,
  }),
  // Tagged at the parent rather than a leaf, so the rollup has to catch it.
  tx({ id: "t5", amount: 25, date: "2026-04-02", categoryId: "util" }),
  // Part of the internet bill, with its due date still ahead: partial.
  tx({ id: "t6", amount: 50, date: "2026-04-03", categoryId: "internet" }),
  // The insurance bill paid in full from the account, but RM60 of the RM100
  // was someone else's money, so only RM40 of it is yours. See
  // `splitBillNote` below: the bill reads as partly paid, not settled.
  tx({
    id: "t7",
    amount: 100,
    date: "2026-04-04",
    categoryId: "insurance",
    othersAmount: 60,
  }),
  // Income, one of every source, so the "what counts as income" split is pinned.
  tx({ id: "i1", type: "income", amount: 5000, date: "2026-03-25", source: "earned" }),
  tx({ id: "i2", type: "income", amount: 200, date: "2026-03-26", source: "gift" }),
  tx({ id: "i3", type: "income", amount: 100, date: "2026-03-27", source: "returned" }),
  tx({ id: "i4", type: "income", amount: 1500, date: "2026-03-27", source: "borrowed" }),
  tx({ id: "i5", type: "income", amount: 300, date: "2026-03-28", source: "withdrawn" }),
  tx({ id: "i6", type: "income", amount: 400, date: "2026-03-29", source: "held" }),
  // Logged before `source` existed: must read as earned, not as nothing.
  tx({ id: "i7", type: "income", amount: 75, date: "2026-03-30" }),
  // A transfer is neither income nor spending and must fall out of every total.
  tx({
    id: "x1",
    type: "transfer",
    amount: 900,
    date: "2026-04-03",
    toAccountId: "a2",
  }),
];

// ── Whose money was it ────────────────────────────────────────────────────
// `othersAmount` arrives from a number input, so it is pinned at the edges:
// rounded to the sen, and clamped into [0, amount] rather than trusted.

const SHARE_CASES: { name: string; why: string; tx: Transaction }[] = [
  {
    name: "all mine",
    why: "The default and the common case: no tag, no split.",
    tx: tx({ id: "s1", amount: 42.5 }),
  },
  {
    name: "all theirs",
    why: "forOthers moves the account balance but is none of your spending.",
    tx: tx({ id: "s2", amount: 60, forOthers: true }),
  },
  {
    name: "split down the middle",
    why: "The ordinary split.",
    tx: tx({ id: "s3", amount: 50, othersAmount: 25 }),
  },
  {
    name: "split that does not divide into sen",
    why: "A third of RM10 is not a payable amount. Both parts round to the sen and must still add back to the whole.",
    tx: tx({ id: "s4", amount: 10, othersAmount: 3.333 }),
  },
  {
    name: "others amount larger than the expense",
    why: "A typo in the form must not produce a negative own share.",
    tx: tx({ id: "s5", amount: 10, othersAmount: 50 }),
  },
  {
    name: "negative others amount",
    why: "Clamped to zero rather than inflating your own share past the expense.",
    tx: tx({ id: "s6", amount: 10, othersAmount: -5 }),
  },
  {
    name: "others amount equal to the expense",
    why: "A split of everything is all theirs, so it is not your spending at all.",
    tx: tx({ id: "s7", amount: 10, othersAmount: 10 }),
  },
  {
    name: "binary floating point trap",
    why: "0.3 - 0.1 is 0.19999999999999998 in IEEE 754. The sen rounding is what keeps it off the screen.",
    tx: tx({ id: "s8", amount: 0.3, othersAmount: 0.1 }),
  },
  {
    name: "forOthers wins over a stated split",
    why: "Both fields set is contradictory data; forOthers is the one the form last wrote.",
    tx: tx({ id: "s9", amount: 80, forOthers: true, othersAmount: 10 }),
  },
  {
    name: "income is never a share",
    why: "Summing ownShare over a mixed list must not pick up income.",
    tx: tx({ id: "s10", type: "income", amount: 500, source: "earned" }),
  },
  {
    name: "transfer is never a share",
    why: "Same, for the third transaction type.",
    tx: tx({ id: "s11", type: "transfer", amount: 900, toAccountId: "a2" }),
  },
];

// ── A budget resolved for a cycle ─────────────────────────────────────────

const BUDGET_CASES: {
  name: string;
  why: string;
  categoryId: string;
  range?: { start: string; end: string };
}[] = [
  {
    name: "cycle budget is taken as it stands",
    why: "A per-cycle budget does not depend on the cycle's length.",
    categoryId: "util",
    range: CYCLE,
  },
  {
    name: "weekday budget counts this cycle's own weekdays",
    why: "RM30 a day Monday to Friday is a different total in a 31-day cycle than in a 28-day one. Counted from the dates, not from a saved number.",
    categoryId: "food",
    range: CYCLE,
  },
  {
    name: "weekday budget with no cycle to count falls back",
    why: "Called without a range, it has to use the saved day count rather than return nothing.",
    categoryId: "food",
  },
  {
    name: "daily budget saved before weekdays existed",
    why: "No budgetWeekdays, so the count it was saved with stands.",
    categoryId: "pocket",
    range: CYCLE,
  },
  {
    name: "no budget set",
    why: "Zero, so it can be summed over a subtree without a guard at every call.",
    categoryId: "groceries",
    range: CYCLE,
  },
];

const IMPACT_CASES: {
  name: string;
  why: string;
  categoryId: string;
  amount: number;
  excludeTransactionId?: string;
}[] = [
  {
    name: "adding to a leaf with its own budget",
    why: "The simple case: one category, one budget, one total.",
    categoryId: "celcom",
    amount: 15,
  },
  {
    name: "adding to a parent rolls up the whole subtree",
    why: "Utilities budgets 300 and CelcomDigi another 80, and spending tagged at either level counts against the pair.",
    categoryId: "util",
    amount: 10,
  },
  {
    name: "a split expense counts only your own part",
    why: "RM50 with RM20 of someone else's money is RM30 of spending. Summing `amount` here would overstate the budget.",
    categoryId: "food",
    amount: 0,
  },
  {
    name: "editing excludes the row being changed",
    why: "Without this the transaction under edit is counted twice: once as it was, once as it will be.",
    categoryId: "celcom",
    amount: 95,
    excludeTransactionId: "t1",
  },
  {
    name: "no budget anywhere in the subtree",
    why: "Null rather than a zero budget, so the caller shows nothing instead of showing everything as overspent.",
    categoryId: "wants",
    amount: 40,
  },
  {
    name: "unknown category",
    why: "Null rather than a throw: a transaction can point at a category that has since been deleted.",
    categoryId: "nope",
    amount: 40,
  },
];

// ── Bills due in the cycle ────────────────────────────────────────────────

const DUE_DATE_CASES: {
  name: string;
  why: string;
  dueDay: number;
  range?: { start: string; end: string };
}[] = [
  {
    name: "due day in the cycle's first month",
    why: "The 31st falls in March, inside a cycle that starts on the 25th.",
    dueDay: 31,
  },
  {
    name: "due day in the cycle's second month",
    why: "The 15th only exists inside this cycle as 15 April.",
    dueDay: 15,
  },
  {
    name: "due day on the cycle's first date",
    why: "The boundary day belongs to the cycle it opens.",
    dueDay: 25,
  },
  {
    name: "due day on the cycle's last date",
    why: "The other boundary, which an exclusive comparison would drop.",
    dueDay: 24,
  },
  {
    name: "due day past the end of the cycle's only month",
    why: "A cycle wholly inside April, on a bill due the 31st. Clamped to the 30th, which is in range, rather than rolling into May and vanishing.",
    dueDay: 31,
    range: { start: "2026-04-01", end: "2026-04-30" },
  },
  {
    name: "due day outside a short cycle",
    why: "An override can shorten a cycle to less than a month, and then some due days genuinely are not in it. Null, so the bill is simply not listed rather than listed on a date outside the cycle. Note that on a full 25th-to-24th cycle every day 1-31 is present, so absence can only be shown here.",
    dueDay: 5,
    range: { start: "2026-03-10", end: "2026-03-20" },
  },
];

const DEBT_CASES: {
  name: string;
  why: string;
  debt: { amount: number; installmentAmount?: number };
}[] = [
  {
    name: "debt with no instalment",
    why: "The whole balance is what falls due.",
    debt: { amount: 450 },
  },
  {
    name: "debt repaid in instalments",
    why: "A car loan of RM12,000 does not fall due before payday. RM400 of it does.",
    debt: { amount: 12000, installmentAmount: 400 },
  },
  {
    name: "final instalment is capped at what is left",
    why: "The last payment on a loan is the remainder, not a full instalment.",
    debt: { amount: 150, installmentAmount: 400 },
  },
  {
    name: "instalment of zero is no instalment",
    why: "A zero would otherwise make nothing ever fall due.",
    debt: { amount: 450, installmentAmount: 0 },
  },
];

// ── Build it ──────────────────────────────────────────────────────────────

const range = { start: d(CYCLE.start), end: d(CYCLE.end) };
const iso = (x: Date) =>
  `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(
    x.getDate(),
  ).padStart(2, "0")}`;

const due = dueThisCycle(
  categories,
  transactions,
  range.start,
  range.end,
  d(TODAY),
);

const out = {
  $comment:
    "Generated by scripts/gen-money-fixtures.ts. Shared contract for every " +
    "client: any implementation of the money maths must reproduce these " +
    "exactly, to the sen. A changed expectation means users' totals moved.",
  generatedFrom: "src/lib/income.ts, src/lib/budget.ts, src/lib/dueDates.ts",
  version: 1,
  scenario: { cycle: CYCLE, today: TODAY, categories, transactions },

  shares: SHARE_CASES.map((c) => ({
    name: c.name,
    why: c.why,
    tx: c.tx,
    expect: {
      own: ownShare(c.tx),
      others: othersShare(c.tx),
      isOwnExpense: isOwnExpense(c.tx),
      isSplit: isSplitExpense(c.tx),
    },
  })),

  incomeTotals: {
    why: "Only earned and gift are income. Borrowed and withdrawn are reported apart so a cycle you borrowed through does not read as a cycle you earned through.",
    expect: {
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
  },

  weekdayCounts: {
    why: "A per-day budget is multiplied by this, so an off-by-one here is an off-by-one-day's-budget on screen.",
    expect: {
      everyDay: countWeekdays([0, 1, 2, 3, 4, 5, 6], range),
      monToFri: countWeekdays([1, 2, 3, 4, 5], range),
      weekendsOnly: countWeekdays([0, 6], range),
      none: countWeekdays([], range),
    },
  },

  budgets: BUDGET_CASES.map((c) => {
    const category = categories.find((x) => x.id === c.categoryId)!;
    const r = c.range ? { start: d(c.range.start), end: d(c.range.end) } : undefined;
    return {
      name: c.name,
      why: c.why,
      categoryId: c.categoryId,
      range: c.range ?? null,
      expect: {
        effectiveBudget: effectiveCatBudget(category, r),
        dailyDays: dailyBudgetDays(category, r),
      },
    };
  }),

  subtrees: ["needs", "util", "food", "groceries", "wants"].map((id) => ({
    rootId: id,
    why: "A transaction tagged at any level has to roll up to the category the budget sits on.",
    expect: [...categorySubtreeIds(categories, id)].sort(),
  })),

  impacts: IMPACT_CASES.map((c) => ({
    name: c.name,
    why: c.why,
    categoryId: c.categoryId,
    amount: c.amount,
    excludeTransactionId: c.excludeTransactionId ?? null,
    expect: computeBudgetImpact({
      categories,
      transactions,
      categoryId: c.categoryId,
      amount: c.amount,
      cycleStartStr: CYCLE.start,
      cycleEndStr: CYCLE.end,
      excludeTransactionId: c.excludeTransactionId,
    }),
  })),

  dueDates: DUE_DATE_CASES.map((c) => {
    const r = c.range
      ? { start: d(c.range.start), end: d(c.range.end) }
      : range;
    const date = dueDateInCycle(c.dueDay, r.start, r.end);
    return {
      name: c.name,
      why: c.why,
      dueDay: c.dueDay,
      range: c.range ?? CYCLE,
      expect: date ? iso(date) : null,
    };
  }),

  dueThisCycle: {
    why: "Paid state is derived from the ledger, never stored, so it cannot disagree with the transactions it describes.",
    expect: due.map((s) => ({
      categoryId: s.category.id,
      state: s.state,
      paid: s.paid,
      expected: s.expected ?? null,
      outstanding: s.outstanding ?? null,
      date: iso(s.date),
      daysAway: s.daysAway,
    })),
    outstandingBeforePayday: outstandingBeforePayday(due),
  },

  splitBillNote: {
    why: "A bill settled partly with someone else's money counts only your own share, in the bill's paid state and in the budget alike. RM100 paid with RM60 of their money is RM40 of yours, so the bill still shows RM60 outstanding: that part is money you are holding for them, not a commitment you have met. Both figures come from the same place on purpose, because one transaction producing two answers is exactly what a third client would have to guess at.",
    transactionId: "t7",
    expect: {
      amount: 100,
      yourShare: ownShare(transactions.find((t) => t.id === "t7")!),
      creditedToTheBill: due.find((s) => s.category.id === "insurance")?.paid ?? null,
      stillOutstanding:
        due.find((s) => s.category.id === "insurance")?.outstanding ?? null,
      billState: due.find((s) => s.category.id === "insurance")?.state ?? null,
      countedAgainstTheBudget: computeBudgetImpact({
        categories,
        transactions,
        categoryId: "insurance",
        amount: 0,
        cycleStartStr: CYCLE.start,
        cycleEndStr: CYCLE.end,
      })?.spent ?? null,
    },
  },

  debts: DEBT_CASES.map((c) => ({
    name: c.name,
    why: c.why,
    debt: c.debt,
    expect: amountDueNow(c.debt),
  })),
};

process.stdout.write(JSON.stringify(out, null, 2) + "\n");
