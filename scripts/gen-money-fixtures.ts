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
  cycleFigures,
  deltaView,
  heldLine,
  heroDelta,
  spendMeterView,
  summaryMoney,
} from "../src/lib/cycleSummary.ts";
import { dueBeforePayday, type DueDebt } from "../src/lib/dueBeforePayday.ts";
import {
  categoryActions,
  categoryCreateFields,
  categoryEditFields,
  categorySubtotals,
  deleteBlockReason,
  validateCategoryForm,
  type CategoryForm,
} from "../src/lib/categoryRules.ts";
import {
  accountBalanceInput,
  accountDeleteState,
  accountWriteFields,
  validateAccountForm,
  type AccountForm,
} from "../src/lib/accountRules.ts";
import { spendingBreakdown } from "../src/lib/spendingBreakdown.ts";
import { budgetHeadline, budgetItems } from "../src/lib/budgetHeadline.ts";
import {
  budgetPlan,
  budgetTree,
  defaultIncomeMode,
  largestRoot,
  leftToBudget,
} from "../src/lib/budgetPage.ts";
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

// Debts for "Due before payday", against TODAY (2026-04-05) and the cycle
// ending 2026-04-24. Each one is here for one branch of the card's rules.
const DUE_DEBTS: DueDebt[] = [
  { id: "d1", personName: "Mak", amount: 300, note: "Pinjam bulan lepas", direction: "i_owe", dueDate: "2026-04-03", settled: false },
  { id: "d2", personName: "TNG", amount: 2121, installmentAmount: 707, note: "PayLater", direction: "i_owe", dueDate: "2026-04-10", settled: false },
  { id: "d3", personName: "Ali", amount: 50, direction: "i_owe", dueDate: "2026-04-12", settled: false },
  { id: "d4", personName: "Ali", amount: 20, note: "Kopi", direction: "i_owe", dueDate: "2026-04-12", settled: false },
  { id: "d5", personName: "Ali", amount: 80, direction: "i_owe", dueDate: "2026-04-20", settled: false },
  { id: "d6", personName: "Abu", amount: 99, direction: "they_owe", dueDate: "2026-04-08", settled: false },
  { id: "d7", personName: "Siti", amount: 40, direction: "i_owe", dueDate: "2026-04-06", settled: true },
  { id: "d8", personName: "Bank", amount: 500, direction: "i_owe", dueDate: "2026-05-02", settled: false },
  { id: "d9", personName: "Ah Chong", amount: 10, note: "Hari ini", direction: "i_owe", dueDate: "2026-04-05", settled: false },
  { id: "d10", personName: "Kak Long", amount: 15, note: "Esok", direction: "i_owe", dueDate: "2026-04-06", settled: false },
  { id: "d11", personName: "Mak", amount: 25, note: "Semalam", direction: "i_owe", dueDate: "2026-04-04", settled: false },
  { id: "d12", personName: "Nobody", amount: 5, direction: "i_owe", settled: false },
];

// "Spending by Category": the scenario plus one Wants expense, so there are
// two roots and a bar worth drawing, against a last cycle built so every kind
// of line appears: up (celcom), down (internet), same (loan, so no line),
// new (insurance, util, wants), and a root that fell (needs).
const expense = (id: string, amount: number, categoryId: string): Transaction => ({
  id,
  type: "expense",
  amount,
  categoryId,
  date: CYCLE.start,
  accountId: "maybank",
} as Transaction);
const BREAKDOWN_NOW: Transaction[] = [...transactions, expense("w1", 30, "wants")];
const BREAKDOWN_PREV: Transaction[] = [
  expense("p1", 60, "celcom"),
  expense("p2", 1000, "loan"),
  expense("p3", 80, "internet"),
  expense("p4", 45.5, "groceries"),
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
  generatedFrom: "src/lib/income.ts, src/lib/budget.ts, src/lib/dueDates.ts, src/lib/cycleSummary.ts",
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

  summary: {
    why: "Home's cycle summary card: the hero (earned income less your own spending), its meter, the pill against last cycle, the line under Income and Expenses, and the footer lines. What a user reads first on opening the app, so every client prints it the same.",
    figures: cycleFigures(transactions),
    borrowedLabels: [
      { name: "borrowed only", sources: ["borrowed"] },
      { name: "withdrawn only", sources: ["withdrawn"] },
      { name: "both", sources: ["borrowed", "withdrawn"] },
      { name: "neither", sources: [] },
    ].map((c) => {
      const txs = c.sources.map(
        (source, i): Transaction => ({
          id: `b${i}`,
          type: "income",
          amount: 100,
          date: CYCLE.start,
          accountId: "a",
          source: source as Transaction["source"],
        } as Transaction),
      );
      return { ...c, expect: cycleFigures(txs).borrowedLabel };
    }),
    money: [0, -0.0000001, 0.004, -0.005, 12.345, 2.675, -2.675, 1234567.891, -5].map(
      (n) => ({ n, expect: summaryMoney(n) }),
    ),
    meters: [
      { why: "a normal cycle", spent: 1909.1, total: 4500, remaining: 2590.9 },
      { why: "nothing to measure against", spent: 50, total: 0, remaining: -50 },
      { why: "just under all of it reads ~100, not 100", spent: 99.6, total: 100, remaining: 0.4 },
      { why: "a sliver left is <1%, never 0%", spent: 99.7, total: 100, remaining: 0.3 },
      { why: "exactly all of it", spent: 100, total: 100, remaining: 0 },
      { why: "over says so", spent: 130, total: 100, remaining: -30 },
      { why: "nothing spent", spent: 0, total: 100, remaining: 100 },
      { why: "rounding half up", spent: 42.5, total: 100, remaining: 57.5 },
    ].map((c) => ({ ...c, expect: spendMeterView(c.spent, c.total, c.remaining) })),
    heroes: [
      { remaining: 2590.9, prev: 2470.9, hasPrev: true },
      { remaining: 100, prev: 300, hasPrev: true },
      { remaining: 100, prev: 100.004, hasPrev: true },
      { remaining: 100, prev: 50, hasPrev: false },
      { remaining: 100, prev: null, hasPrev: true },
    ].map((c) => ({ ...c, expect: heroDelta(c.remaining, c.prev ?? undefined, c.hasPrev) })),
    deltas: [
      { current: 50, prev: null, direction: "expense", showZero: true },
      { current: 50, prev: 0, direction: "income", showZero: true },
      { current: 0, prev: null, direction: "expense", showZero: true },
      { current: 0, prev: 0, direction: "expense", showZero: true },
      { current: 50, prev: 50.004, direction: "expense", showZero: true },
      { current: 50, prev: 50.004, direction: "expense", showZero: false },
      { current: 80, prev: 50, direction: "expense", showZero: true },
      { current: 30, prev: 50, direction: "expense", showZero: true },
      { current: 80, prev: 50, direction: "income", showZero: true },
      { current: 30, prev: 50, direction: "income", showZero: true },
    ].map((c) => ({
      ...c,
      expect: deltaView(c.current, c.prev ?? undefined, c.direction as "expense" | "income", c.showZero),
    })),
    held: [
      { held: 0, left: 0 },
      { held: 200, left: 50 },
      { held: 200, left: 0.004 },
      { held: 200, left: -30 },
      { held: 200, left: 0 },
    ].map((c) => ({ ...c, expect: heldLine(c) })),
  },

  dueBeforePayday: {
    why: "Home's Due before payday card: unpaid bills and debts you owe by payday, soonest first then biggest, debts grouped by person and due date (never person alone), a lone debt titled by its note. Against the scenario's bills, TODAY and the cycle end.",
    debts: DUE_DEBTS,
    expect: dueBeforePayday(due, DUE_DEBTS, TODAY, CYCLE.end),
  },

  spendingBreakdown: {
    why: "Home's Spending by Category card: your own share rolled up root → subcategory → item, roots Needs/Wants/Savings first and only those with spending, children by sortOrder, the bar's shares and legend, the line against last cycle (none at all when there was no last cycle), and the biggest root open by default.",
    cases: [
      { name: "against last cycle", transactions: BREAKDOWN_NOW, prev: BREAKDOWN_PREV },
      { name: "no last cycle", transactions: BREAKDOWN_NOW, prev: null },
      {
        name: "nothing spent",
        transactions: transactions.filter((t) => t.type !== "expense"),
        prev: null,
      },
    ].map((c) => ({ ...c, expect: spendingBreakdown(c.transactions, c.prev, categories) })),
  },

  budgetHeadline: {
    why: "Budget's top card and Home's Budget card: each item's budget for the cycle (per-day ones over its weekdays) against your own share spent on it, then the one to watch. An item spent to the exact sen is used up (done, like rent paid in full) and is left out entirely. Over beats running low (80% used or more) beats on track; the most used leads, a tie to the bigger amount over, then the order given; others counts the rest in the lead's state, and rest lists them, most urgent first. Items with no budget never lead.",
    items: budgetItems(categories, transactions, range).map(({ cat: _c, ...i }) => i),
    expect: (() => {
      const h = budgetHeadline(budgetItems(categories, transactions, range));
      return h && { state: h.state, lead: h.lead.id, others: h.others, rest: h.rest.map((x) => x.id) };
    })(),
    cases: (
      [
        { name: "over: furthest over leads", items: [["food", 600, 485], ["rest", 150, 235], ["fuel", 100, 130]] },
        { name: "rest: the lead's state only, most urgent first", items: [["fuel", 100, 130], ["food", 600, 485], ["rest", 150, 235], ["gym", 50, 60]] },
        { name: "low: most used at 80% or more", items: [["food", 600, 485], ["health", 200, 190], ["fun", 200, 20]] },
        { name: "ok: the closest still leads", items: [["a", 100, 50], ["b", 100, 70]] },
        { name: "used up to the sen is done, never leads", items: [["rent", 1200, 1200], ["groc", 350, 345], ["fuel", 250, 165]] },
        { name: "binary noise still counts as used up", items: [["rent", 0.3, 0.30000000000000004], ["b", 100, 10]] },
        { name: "a sen past the budget is over", items: [["a", 100, 100.01]] },
        { name: "everything budgeted used up", items: [["rent", 1200, 1200], ["a", 0, 50]] },
        { name: "tie: bigger amount over, then order", items: [["a", 100, 150], ["b", 200, 300], ["c", 200, 300]] },
        { name: "no budget never leads", items: [["a", 0, 500], ["b", 100, 10]] },
        { name: "nothing budgeted", items: [["a", 0, 50]] },
      ] as { name: string; items: [string, number, number][] }[]
    ).map((c) => {
      const items = c.items.map(([id, budget, spent]) => ({ id, budget, spent }));
      const h = budgetHeadline(items);
      return { name: c.name, items, expect: h && { state: h.state, lead: h.lead.id, others: h.others, rest: h.rest.map((x) => x.id) } };
    }),
  },

  budgetPage: (() => {
    // The scenario plus what the Budget page has to handle on top of it: an
    // archived item that still has spending, a used-up item, one over, one
    // with no budget, a group with a budget and nothing spent, spending
    // tagged at a root and on a category that no longer exists, and the
    // user's own order (sortOrder) inside a group.
    const extra: Category[] = [
      cat({ id: "savings", name: "Savings", level: 1, type: "savings" }),
      cat({ id: "eatout", name: "Eating out", parentId: "wants", sortOrder: 2 }),
      cat({ id: "coffee", name: "Coffee", level: 3, parentId: "eatout", budget: 50, budgetType: "cycle", sortOrder: 1 }),
      cat({ id: "mamak", name: "Mamak", level: 3, parentId: "eatout", sortOrder: 0 }),
      cat({ id: "snacks", name: "Snacks", level: 3, parentId: "eatout", budget: 20, budgetType: "cycle", sortOrder: 2 }),
      cat({ id: "gym", name: "Gym", level: 3, parentId: "util", budget: 60, budgetType: "cycle" }),
      cat({ id: "fun", name: "Fun", parentId: "wants", sortOrder: 1 }),
      cat({ id: "movies", name: "Movies", level: 3, parentId: "fun", budget: 40, budgetType: "cycle" }),
    ];
    const archived = ["gym"];
    const all = [...categories, ...extra];
    const active = all.filter((c) => !archived.includes(c.id) && !(c.parentId && archived.includes(c.parentId)));
    const txs = [
      ...transactions,
      tx({ id: "b1", amount: 70, date: "2026-04-01", categoryId: "coffee" }),
      tx({ id: "b2", amount: 12, date: "2026-04-01", categoryId: "mamak" }),
      tx({ id: "b3", amount: 20, date: "2026-04-02", categoryId: "snacks" }),
      tx({ id: "b4", amount: 15, date: "2026-04-02", categoryId: "gym" }),
      tx({ id: "b5", amount: 10, date: "2026-04-03", categoryId: "wants" }),
      tx({ id: "b6", amount: 5, date: "2026-04-03", categoryId: "ghost" }),
    ];
    const forecast = [
      { id: "f1", label: "Salary", amount: 4800 },
      { id: "f2", label: "Side income", amount: 350.5 },
    ];
    const plan = budgetPlan(all, active, txs, range, forecast);
    const noIncome = txs.filter((t) => t.type !== "income");
    const tree = budgetTree(all, active, txs, range);
    return {
      why: "The Budget page: the Summary (income received or expected, set aside in budgets, spent without a budget, spent over budget, left to budget, spent, left to spend) and the Budgets by category tree (roots in Needs, Wants, Savings order; groups and items in the user's sortOrder, kept only with a budget or spending; archived items left out but their spending still counted in their group; used-up items listed for folding). categories is every category, active the ones not archived.",
      categories: extra,
      activeIds: active.map((c) => c.id),
      transactions: txs.slice(transactions.length),
      forecast,
      expect: {
        plan,
        leftToBudget: {
          actual: leftToBudget(plan, plan.actualIncome),
          forecast: leftToBudget(plan, plan.forecastIncome),
        },
        defaultMode: {
          withIncome: defaultIncomeMode(plan, forecast.length),
          noIncome: defaultIncomeMode(budgetPlan(all, active, noIncome, range, forecast), forecast.length),
          noIncomeNoForecast: defaultIncomeMode(budgetPlan(all, active, noIncome, range, []), 0),
        },
        tree,
        largestRoot: largestRoot(tree),
      },
    };
  })(),

  categoryRules: (() => {
    // The Categories screen's rules: which actions each category offers, why
    // a delete is refused, the subtotals beside groups and roots, the form's
    // checks, and the fields a save writes (null = delete the field).
    const cs: Category[] = [
      cat({ id: "needs", name: "Needs", level: 1, type: "needs" }),
      cat({ id: "debtrepay", name: "Debt Repayment", parentId: "needs" }),
      cat({ id: "lent", name: "Money Lent", parentId: "needs" }),
      cat({ id: "food", name: "Food", parentId: "needs", sortOrder: 0 }),
      cat({ id: "rice", name: "Rice", level: 3, parentId: "food", budget: 100, budgetType: "cycle" }),
      cat({ id: "lunch", name: "Lunch", level: 3, parentId: "food", budget: 10, budgetType: "daily", budgetWeekdays: [1, 2, 3, 4, 5] }),
      cat({ id: "old", name: "Old", level: 3, parentId: "food", budget: 30, budgetType: "cycle", archived: true }),
      cat({ id: "gone", name: "Gone", parentId: "needs", archived: true }),
      cat({ id: "x", name: "X", level: 3, parentId: "gone", budget: 50, budgetType: "cycle" }),
      cat({ id: "empty", name: "Empty", parentId: "needs" }),
    ];
    const by = (id: string) => cs.find((c) => c.id === id)!;
    const base: CategoryForm = {
      name: "Lunch", budgetType: "cycle", budget: "", budgetWeekdays: [0, 1, 2, 3, 4, 5, 6],
      dueDay: "", note: "", links: [], color: "",
    };
    const forms: { name: string; form: CategoryForm; ctx: { level: 1 | 2 | 3; parentId: string | null; type?: string } }[] = [
      { name: "valid cycle budget", form: { ...base, budget: "400" }, ctx: { level: 3, parentId: "food", type: "needs" } },
      { name: "group, name only", form: { ...base, name: "Fun" }, ctx: { level: 2, parentId: "needs", type: "needs" } },
      { name: "per day picked out of order", form: { ...base, budget: "15", budgetType: "daily", budgetWeekdays: [5, 1, 3] }, ctx: { level: 3, parentId: "food", type: "needs" } },
      { name: "cleared budget, kept due day, trimmed note and links", form: { ...base, name: " Rent ", budgetType: "daily", dueDay: "7", note: " pay early ", links: [" ", "https://x.my"], color: "#fff" }, ctx: { level: 3, parentId: "food", type: "needs" } },
      { name: "blank name", form: { ...base, name: "  " }, ctx: { level: 3, parentId: "food" } },
      { name: "comma decimal", form: { ...base, budget: "12,50" }, ctx: { level: 3, parentId: "food" } },
      { name: "negative budget", form: { ...base, budget: "-1" }, ctx: { level: 3, parentId: "food" } },
      { name: "due day 0", form: { ...base, dueDay: "0" }, ctx: { level: 3, parentId: "food" } },
      { name: "due day 32", form: { ...base, dueDay: "32" }, ctx: { level: 3, parentId: "food" } },
      { name: "due day 1.5", form: { ...base, dueDay: "1.5" }, ctx: { level: 3, parentId: "food" } },
      { name: "per day with no days", form: { ...base, budget: "10", budgetType: "daily", budgetWeekdays: [] }, ctx: { level: 3, parentId: "food" } },
      { name: "per day, no amount, no days", form: { ...base, budgetType: "daily", budgetWeekdays: [] }, ctx: { level: 3, parentId: "food" } },
    ];
    return {
      why: "The Categories screen: actions per category (roots none; Debt Repayment and Money Lent cannot be renamed, archived or deleted; Money Lent has no Add item), the delete sheet's refusal (system group, a group with items, archived ones included, an item with transactions linked, counted all time), budget subtotals (a group sums its non-archived items, a root its non-archived groups), the form's checks in order, and the fields an edit writes (null = delete the field) and a create writes (no nulls). Uses the scenario's cycle.",
      categories: cs,
      actions: cs.map((c) => ({ id: c.id, expect: categoryActions(c) })),
      deleteBlock: [
        ["lent", 0], ["food", 0], ["gone", 0], ["empty", 0], ["rice", 0], ["rice", 1], ["rice", 3],
      ].map(([id, n]) => ({ id, linkedTxCount: n, expect: deleteBlockReason(by(id as string), cs, n as number) })),
      subtotals: categorySubtotals(cs, range),
      forms: forms.map((f) => ({
        name: f.name,
        form: f.form,
        ctx: { level: f.ctx.level, parentId: f.ctx.parentId, type: f.ctx.type ?? null },
        // A form that fails its checks is never saved, so only valid forms
        // say what they write.
        expect: validateCategoryForm(f.form)
          ? { error: validateCategoryForm(f.form), edit: null, create: null }
          : { error: null, edit: categoryEditFields(f.form, range), create: categoryCreateFields(f.form, f.ctx, range) },
      })),
    };
  })(),

  accountRules: (() => {
    // The Accounts form's checks and what a save writes, and the delete
    // sheet's state from the all-time linked count.
    const base: AccountForm = { name: "Maybank", type: "bank", balance: "3100", earmarked: false };
    const forms: { name: string; form: AccountForm }[] = [
      { name: "valid bank", form: base },
      { name: "credit card, negative", form: { ...base, name: "Card", type: "credit", balance: "-150.25" } },
      { name: "half a sen rounds up", form: { ...base, balance: "-150.255" } },
      { name: "float edge: 1.005 is 100.4999.. sen, rounds down", form: { ...base, balance: "1.005" } },
      { name: "positive half rounds up", form: { ...base, balance: "0.125" } },
      { name: "earmark only", form: { name: "Fuel", type: "ewallet", balance: "200", earmarked: true } },
      { name: "name trimmed", form: { ...base, name: " Maybank " } },
      { name: "blank name", form: { ...base, name: "  " } },
      { name: "comma thousands", form: { ...base, balance: "1,200.50" } },
      { name: "currency prefix", form: { ...base, balance: "RM50" } },
      { name: "empty balance", form: { ...base, balance: "" } },
    ];
    return {
      why: "The Accounts screen: the form's checks in order (name, then a strictly parsed balance; negative allowed for credit cards) and the fields a save writes (name trimmed, balance rounded to the sen as Math.round(x*100)/100, half towards +infinity); the delete sheet's state (failed when the count can't reach the server, checking while the all-time count loads, blocked when any transaction links, Archive instead only for an active account); the edit form's balance prefill, as toFixed(2).",
      forms: forms.map((f) => {
        const error = validateAccountForm(f.form);
        return { name: f.name, form: f.form, expect: { error, fields: error ? null : accountWriteFields(f.form) } };
      }),
      deleteState: ([
        [null, false, false], [0, false, false], [0, true, false], [1, false, false], [3, true, false],
        [null, false, true], [null, true, true],
      ] as [number | null, boolean, boolean][]).map(([n, archived, countFailed]) => ({
        linkedTxCount: n, archived, countFailed, expect: accountDeleteState(n, archived, countFailed),
      })),
      // The edit form's prefill: increment drift, big balances and the exact ties.
      balanceInput: [33.34000000000001, 12345678.9, 3100, 0, -150.25, 0.125, -0.125, 1.005].map((balance) => ({
        balance, expect: accountBalanceInput(balance),
      })),
    };
  })(),

  debts: DEBT_CASES.map((c) => ({
    name: c.name,
    why: c.why,
    debt: c.debt,
    expect: amountDueNow(c.debt),
  })),
};

process.stdout.write(JSON.stringify(out, null, 2) + "\n");
