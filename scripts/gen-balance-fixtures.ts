/**
 * Regenerates `fixtures/balance.json` from `src/lib/balance.ts`.
 *
 *   npm run fixtures
 *
 * What saving, editing and deleting a transaction does to account balances,
 * and the activity-log line each one writes. The web client and the Android
 * client both write balances from these functions, with Firestore's
 * `increment`, so a case here that moves means someone's balance moved.
 */

import type { Category } from "../src/lib/types.ts";
import {
  addedActivity,
  balanceEffect,
  categoryPath,
  deleteBalanceEffect,
  deletedActivity,
  editBalanceEffect,
  editedActivity,
  accountsTotal,
  accountTypeBreakdown,
  leavesShort,
  roundToSen,
  onlyKnownAccounts,
  type BalanceTx,
} from "../src/lib/balance.ts";
import {
  isAmountInput,
  validateTransactionDraft,
  type TransactionDraft,
} from "../src/lib/txValidation.ts";
import {
  dayNet,
  dayNetLabel,
  formatRinggit,
  groupByDate,
  listSummary,
  relativeDay,
  itemSummary,
  lastAdded,
  sortTransactions,
  txRowAmount,
  txRowSubtitle,
  txRowTitle, repeatedNotes, type NoteMatch } from "../src/lib/txList.ts";
import type { Transaction } from "../src/lib/types.ts";
import { debtSummary, groupDebts, paymentsLeft } from "../src/lib/debtSummary.ts";

const cat = (c: Partial<Category> & { id: string; name: string }): Category => ({
  userId: "u1",
  level: 3,
  parentId: null,
  ...c,
});

const categories: Category[] = [
  cat({ id: "needs", name: "Needs", level: 1, type: "needs" }),
  cat({ id: "food", name: "Food & Drinks", level: 2, parentId: "needs" }),
  cat({ id: "groceries", name: "Groceries", level: 3, parentId: "food" }),
  // An item whose subcategory was deleted: the path stops where it can.
  cat({ id: "orphan", name: "Orphan", level: 3, parentId: "gone" }),
  // A level-3 item hanging off a level-2 whose root was deleted.
  cat({ id: "lost", name: "Lost", level: 2, parentId: "gone" }),
  cat({ id: "stray", name: "Stray", level: 3, parentId: "lost" }),
];

const tx = (t: Partial<BalanceTx> & Pick<BalanceTx, "type" | "amount">): BalanceTx => ({
  accountId: "bank",
  ...t,
});

const SAVE_CASES: { name: string; why: string; tx: BalanceTx }[] = [
  { name: "expense", why: "Takes from its account.", tx: tx({ type: "expense", amount: 12.5 }) },
  { name: "income", why: "Adds to its account.", tx: tx({ type: "income", amount: 4500 }) },
  {
    name: "transfer",
    why: "Moves from source to destination; the total across accounts is unchanged.",
    tx: tx({ type: "transfer", amount: 200, toAccountId: "tng" }),
  },
  {
    name: "transfer without destination",
    why: "Only the source moves. Kept from the web client's behaviour before extraction.",
    tx: tx({ type: "transfer", amount: 50 }),
  },
  {
    name: "sen amount",
    why: "Two-decimal amounts stay two-decimal: no 0.30000000000000004.",
    tx: tx({ type: "expense", amount: 0.3 }),
  },
];

const EDIT_CASES: { name: string; why: string; before: BalanceTx; after: BalanceTx }[] = [
  {
    name: "amount changed",
    why: "Only the difference moves: RM12.50 to RM20 takes a further RM7.50.",
    before: tx({ type: "expense", amount: 12.5 }),
    after: tx({ type: "expense", amount: 20 }),
  },
  {
    name: "nothing that moves money",
    why: "A note or category edit leaves every balance alone, so nothing is written.",
    before: tx({ type: "expense", amount: 12.5 }),
    after: tx({ type: "expense", amount: 12.5 }),
  },
  {
    name: "account changed",
    why: "The old account gets its money back, the new one pays.",
    before: tx({ type: "expense", amount: 30 }),
    after: tx({ type: "expense", amount: 30, accountId: "cash" }),
  },
  {
    name: "type changed",
    why: "An expense re-filed as income swings by twice the amount.",
    before: tx({ type: "expense", amount: 100 }),
    after: tx({ type: "income", amount: 100 }),
  },
  {
    name: "transfer destination changed",
    why: "The source is untouched; the money leaves one destination for another.",
    before: tx({ type: "transfer", amount: 200, toAccountId: "tng" }),
    after: tx({ type: "transfer", amount: 200, toAccountId: "cash" }),
  },
  {
    name: "sen noise",
    why: "0.1 to 0.3 is exactly 0.2, not 0.19999999999999998.",
    before: tx({ type: "expense", amount: 0.1 }),
    after: tx({ type: "expense", amount: 0.3 }),
  },
];

const activityTx = {
  type: "expense" as const,
  amount: 12.5,
  categoryId: "groceries",
};

/** A complete, valid expense; each case breaks one thing. */
const draft = (d: Partial<TransactionDraft> = {}): TransactionDraft => ({
  type: "expense",
  amount: "12.50",
  date: "2026-12-03",
  accountId: "bank",
  toAccountId: "",
  l1Id: "needs",
  l2Id: "food",
  l3Id: "groceries",
  l2Count: 4,
  l3Count: 3,
  whose: "mine",
  othersPart: "",
  ...d,
});

const VALIDATION_CASES: { name: string; draft: TransactionDraft }[] = [
  { name: "valid expense", draft: draft() },
  { name: "empty amount", draft: draft({ amount: "" }) },
  { name: "zero amount", draft: draft({ amount: "0" }) },
  { name: "zero with decimals", draft: draft({ amount: "0.00" }) },
  { name: "trailing dot is fine", draft: draft({ amount: "12." }) },
  { name: "no date", draft: draft({ date: "" }) },
  { name: "no account", draft: draft({ accountId: "" }) },
  { name: "no category", draft: draft({ l1Id: null, l2Id: null, l3Id: null }) },
  { name: "no subcategory", draft: draft({ l2Id: null, l3Id: null }) },
  {
    name: "category with no subcategories",
    draft: draft({ l2Id: null, l3Id: null, l2Count: 0, l3Count: 0 }),
  },
  { name: "subcategory with no items", draft: draft({ l3Id: null, l3Count: 0 }) },
  { name: "no item", draft: draft({ l3Id: null }) },
  { name: "split without their part", draft: draft({ whose: "both" }) },
  { name: "split, their part zero", draft: draft({ whose: "both", othersPart: "0" }) },
  {
    name: "split, their part not less than the amount",
    draft: draft({ whose: "both", othersPart: "12.50" }),
  },
  { name: "valid split", draft: draft({ whose: "both", othersPart: "5" }) },
  { name: "all theirs needs no part", draft: draft({ whose: "others" }) },
  {
    name: "income needs no category",
    draft: draft({ type: "income", l1Id: null, l2Id: null, l3Id: null }),
  },
  { name: "transfer without destination", draft: draft({ type: "transfer" }) },
  {
    name: "transfer to itself",
    draft: draft({ type: "transfer", toAccountId: "bank" }),
  },
  { name: "valid transfer", draft: draft({ type: "transfer", toAccountId: "tng" }) },
];

const AMOUNT_INPUTS = [
  "", "0", "12", "12.", "12.5", "12.50", "12.505", ".5", "-1", "1e3", "12a", " 12", "1,000",
];

// ── The list ─────────────────────────────────────────────────────────────

const accountNames: Record<string, string> = { bank: "Maybank", tng: "Touch 'n Go" };
const accountName = (id: string) => accountNames[id];
const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));

const row = (t: Partial<Transaction> & Pick<Transaction, "id" | "type" | "amount" | "date">): Transaction =>
  ({ userId: "u1", accountId: "bank", createdAt: "", ...t }) as Transaction;

const LIST: Transaction[] = [
  row({ id: "a", type: "expense", amount: 12.5, date: "2026-12-02", time: "08:15", categoryId: "groceries", note: "Pasar" }),
  row({ id: "b", type: "income", amount: 4500, date: "2026-11-25", time: "09:00", note: "gaji November" }),
  row({ id: "c", type: "transfer", amount: 200, date: "2026-12-02", time: "19:40", toAccountId: "tng" }),
  row({ id: "d", type: "expense", amount: 100, date: "2026-12-02", othersAmount: 60, categoryId: "groceries" }),
  row({ id: "e", type: "expense", amount: 30, date: "2026-11-30", forOthers: true, note: "Barang mak" }),
  row({ id: "f", type: "expense", amount: 9.9, date: "2026-11-30", time: "12:00", categoryId: "missing", accountId: "gone" }),
  row({ id: "g", type: "income", amount: 50, date: "2026-11-30", time: "12:00" }),
  row({ id: "h", type: "transfer", amount: 20, date: "2026-11-25", accountId: "gone", toAccountId: "gone", note: "top up" }),
];

const sorted = sortTransactions(LIST);

const out = {
  $comment:
    "Generated by scripts/gen-balance-fixtures.ts. Shared contract for every client: what the form refuses to save and why, what saving, editing and deleting a transaction does to account balances, and the activity-log line it writes. Effects map account id to a signed change in ringgit; accounts that do not move are absent.",
  generatedFrom: "src/lib/balance.ts, src/lib/txValidation.ts",
  version: 1,

  save: SAVE_CASES.map((c) => ({
    ...c,
    expect: { save: balanceEffect(c.tx), delete: deleteBalanceEffect(c.tx) },
  })),

  edit: EDIT_CASES.map((c) => ({ ...c, expect: editBalanceEffect(c.before, c.after) })),

  onlyKnownAccounts: {
    why: "An update to a missing account fails the whole batch, so effects on unknown accounts are dropped before writing.",
    effect: { bank: -200, deleted: 200 },
    known: ["bank", "cash"],
    expect: onlyKnownAccounts({ bank: -200, deleted: 200 }, ["bank", "cash"]),
  },

  validation: VALIDATION_CASES.map((c) => ({
    ...c,
    expect: validateTransactionDraft(c.draft),
  })),

  amountInput: AMOUNT_INPUTS.map((value) => ({ value, accepted: isAmountInput(value) })),

  short: {
    why: "When the confirm step says an account is short: it ends below zero and this save pushed it down. Money into an overdrawn account is not a shortfall.",
    cases: (
      [
        [100, -5], // spends past zero
        [-11, -8], // a transfer into an overdrawn account
        [-11, -14], // spends further into it
        [10, 0], // exactly empty is not short
        [-5, -5], // an edit that leaves it where it was
        [50, 20], // nowhere near
        [49.99999999999999, 49.99999999999999 - 50], // increment drift: exactly empty, not short
        [-5, -5.0000000001], // drift on an overdrawn account the edit leaves alone
        [10, -0.01], // one sen past zero is short
      ] as const
    ).map(([current, projected]) => ({ current, projected, short: leavesShort(current, projected) })),
  },

  roundToSen: [49.99999999999999, -0.0000001, 12.344999, -3.3300000000000005, 0.125, -0.125, 1911.6, 0].map((n) => ({ n, expect: roundToSen(n) })),

  money: [1911.6, -12, 0, 1234567.891, 0.005, 12.345, 2.675, 0.125, 1.005, 99.995].map((n) => ({
    n,
    expect: formatRinggit(n),
  })),

  list: {
    why: "The transaction list: newest first by date then time (missing time counts as 00:00), grouped by day, each day headed by its net (income in, expenses out, transfers neither, whole amounts), each row worded the same on every client.",
    accounts: accountNames,
    transactions: LIST,
    sortedIds: sorted.map((t) => t.id),
    groups: groupByDate(sorted).map(([date, txs]) => ({
      date,
      ids: txs.map((t) => t.id),
      net: dayNet(txs),
      netLabel: dayNetLabel(dayNet(txs)),
    })),
    rows: sorted.map((t) => ({
      id: t.id,
      title: txRowTitle(t, categoryMap),
      subtitle: txRowSubtitle(t, accountName),
      amount: txRowAmount(t),
    })),
    summary: listSummary(sorted),
    // Edge cases: one transaction, transfers only, nothing in or nothing out.
    summaries: [
      [],
      [{ type: "expense" as const, amount: 12.5 }],
      [{ type: "transfer" as const, amount: 100 }],
      [{ type: "income" as const, amount: 4500 }, { type: "transfer" as const, amount: 50 }],
      [{ type: "expense" as const, amount: 0.1 }, { type: "expense" as const, amount: 0.2 }, { type: "income" as const, amount: 1 }],
    ].map((txs) => ({ transactions: txs, expect: listSummary(txs) })),
    // Day headings: "Today" and "Yesterday", else null (the client's own date
    // wording), across a month and a year boundary.
    relativeDays: [
      ["2026-12-06", "2026-12-06"],
      ["2026-12-05", "2026-12-06"],
      ["2026-12-04", "2026-12-06"],
      ["2026-11-30", "2026-12-01"],
      ["2025-12-31", "2026-01-01"],
      ["2026-12-07", "2026-12-06"],
    ].map(([date, today]) => ({ date, today, expect: relativeDay(date, today) })),
    // The headline for a filtered list: your share, count and average.
    itemSummaries: [
      [],
      [{ type: "income" as const, amount: 4500 }],
      [{ type: "expense" as const, amount: 15 }],
      [{ type: "expense" as const, amount: 15 }, { type: "expense" as const, amount: 15 }, { type: "expense" as const, amount: 20 }],
      [{ type: "expense" as const, amount: 100, othersAmount: 60 }, { type: "expense" as const, amount: 30, forOthers: true }, { type: "transfer" as const, amount: 50 }],
      [{ type: "expense" as const, amount: 10 }, { type: "expense" as const, amount: 10 }, { type: "expense" as const, amount: 10.01 }],
      [{ type: "expense" as const, amount: 50, othersAmount: 50 }],
    ].map((txs) => ({ transactions: txs, expect: itemSummary(txs) })),
    // Where you left off: newest createdMs, first wins a tie, none skipped.
    lastAdded: [
      [],
      [{ id: "a" }, { id: "b" }],
      [{ id: "a", createdMs: 100 }, { id: "b", createdMs: 300 }, { id: "c", createdMs: 200 }],
      [{ id: "a", createdMs: 300 }, { id: "b", createdMs: 300 }],
      [{ id: "a" }, { id: "b", createdMs: 5 }],
    ].map((txs: { id: string; createdMs?: number }[]) => ({
      transactions: txs,
      expect: lastAdded(txs, (t) => t.createdMs)?.id ?? null,
    })),
    // Notes offered again under the note field: written twice or more, in
    // the picked category, narrowed to what is typed, most used first.
    repeatedNotes: (() => {
      const transactions = [
      { note: "Monthly groceries", date: "2026-11-01", categoryId: "groceries" },
      { note: "monthly  groceries ", date: "2026-11-20", categoryId: "groceries" },
      { note: "Monthly groceries", date: "2026-12-01", categoryId: "groceries" },
      { note: "Pasar malam", date: "2026-11-05", categoryId: "groceries" },
      { note: "Pasar malam", date: "2026-11-25", categoryId: "groceries" },
      { note: "Giant", date: "2026-11-10", categoryId: "groceries" },
      { note: "Lunch money", date: "2026-12-02", categoryId: "lunch" },
      { note: "Lunch money", date: "2026-12-03", time: "12:10", categoryId: "lunch" },
      { note: "", date: "2026-12-03", categoryId: "groceries" },
      { date: "2026-12-03", categoryId: "groceries" },
      { note: "A", date: "2026-11-02", categoryId: "x" },
      { note: "A", date: "2026-11-02", categoryId: "x" },
      { note: "b", date: "2026-11-02", categoryId: "x" },
      { note: "B", date: "2026-11-02", categoryId: "x" },
      { note: "c", date: "2026-10-01", categoryId: "x" },
      { note: "c", date: "2026-10-02", categoryId: "x" },
      // Income and transfers have no category: matched on type, and income
      // on its source too (missing is earned), never offered "Mamak".
      { note: "Mamak", date: "2026-11-01", categoryId: "food" },
      { note: "Mamak", date: "2026-11-02", categoryId: "food" },
      { type: "income" as const, note: "Salary", date: "2026-11-25" },
      { type: "income" as const, note: "Salary", date: "2026-10-25", source: "earned" as const },
      { type: "income" as const, note: "Duit raya", date: "2026-04-01", source: "gift" as const },
      { type: "income" as const, note: "Duit raya", date: "2026-04-02", source: "gift" as const },
      { type: "transfer" as const, note: "Top up", date: "2026-11-03" },
      { type: "transfer" as const, note: "Top up", date: "2026-11-04" },
    ];
      const cases: [NoteMatch, string][] = [
        [{ type: "expense", categoryId: null }, ""],
        [{ type: "expense", categoryId: "groceries" }, ""],
        [{ type: "expense", categoryId: "x" }, ""],
        [{ type: "expense", categoryId: null }, "mo"],
        [{ type: "expense", categoryId: null }, " lunch MONEY"],
        [{ type: "expense", categoryId: "nothing" }, ""],
        [{ type: "expense", categoryId: null }, "MAL"],
        [{ type: "income", categoryId: null, source: "earned" }, ""],
        [{ type: "income", categoryId: null, source: "gift" }, ""],
        [{ type: "income", categoryId: null }, ""],
        [{ type: "transfer", categoryId: null }, ""],
      ];
      return cases.map(([match, typed]) => ({
        transactions,
        type: match.type,
        categoryId: match.categoryId,
        source: match.source ?? null,
        typed,
        expect: repeatedNotes(transactions, match, typed),
      }));
    })(),
  },

  debts: (() => {
    const d = (id: string, personName: string, direction: "i_owe" | "they_owe", amount: number, date: string, settled = false, settledDate?: string) =>
      ({ id, personName, direction, amount, date, settled, ...(settledDate ? { settledDate } : {}) });
    const sets = [
      [],
      [d("1", "Sofea", "they_owe", 60, "2026-11-18"), d("2", "Aiman", "i_owe", 900, "2026-09-12"), d("3", "Hafiz", "they_owe", 180, "2026-11-03")],
      [d("1", "Aiman", "i_owe", 100, "2026-11-01"), d("2", "aiman ", "i_owe", 50, "2026-11-20"), d("3", "Bob", "i_owe", 120, "2026-10-01")],
      [d("1", "A", "i_owe", 10, "2026-01-01"), d("2", "B", "i_owe", 30, "2026-01-02"), d("3", "C", "i_owe", 20, "2026-01-03")],
      [d("1", "Sofea", "they_owe", 60, "2026-11-18")],
      [d("1", "A", "i_owe", 50, "2026-11-01", true, "2026-12-02"), d("2", "B", "they_owe", 0, "2026-11-02"), d("3", "C", "i_owe", 20, "2026-10-01", true, "2026-12-05"), d("4", "D", "they_owe", 5, "2026-09-01", true)],
      [d("1", "Same", "i_owe", 10, "2026-11-01"), d("2", "Same", "i_owe", 10, "2026-11-01"), d("3", "Other", "i_owe", 20, "2026-11-01")],
    ];
    return {
      why: "The top of Debts and its list: what you still owe and to whom (debtSummary), and one group per person (groupDebts), open and settled.",
      cases: sets.map((debts) => ({
        debts,
        summary: debtSummary(debts),
        open: groupDebts(debts, false).map((g) => ({ key: g.key, displayName: g.displayName, ids: g.debts.map((x) => x.id) })),
        settled: groupDebts(debts, true).map((g) => ({ key: g.key, displayName: g.displayName, ids: g.debts.map((x) => x.id) })),
      })),
      paymentsLeft: [
        [2121, 707], [2121.01, 707], [2121.004, 707], [1414, 707], [900, 300], [50, 300], [100, 0], [100, null], [0, 300],
      ].map(([amount, installmentAmount]) => ({
        amount,
        installmentAmount,
        expect: paymentsLeft({ amount: amount as number, installmentAmount }),
      })),
    };
  })(),

  accountsTotal: {
    why: "The Total under Home's Accounts card and on the Accounts page: active balances summed in list order, negatives included.",
    cases: [
      [],
      [-11, 2310.4, 64.2],
      [0.1, 0.2],
      [100, -100],
      [1234.56, 0.01, -0.57, 99.99],
    ].map((balances) => ({ balances, expect: accountsTotal(balances.map((balance) => ({ balance }))) })),
  },

  typeBreakdown: {
    why: "The Accounts page's bar: each type's balances summed in list order, positive totals only, largest first, a tie in first-seen order.",
    cases: [
      [],
      [{ type: "bank", balance: 2310.4 }],
      [
        { type: "cash", balance: 50 },
        { type: "bank", balance: 30 },
        { type: "ewallet", balance: 80 },
        { type: "bank", balance: 20 },
        { type: "credit", balance: -400 },
        { type: "other", balance: 0 },
      ],
      [{ type: "credit", balance: -11 }, { type: "cash", balance: -0.5 }],
      [{ type: "savings", balance: 0.1 }, { type: "savings", balance: 0.2 }, { type: "bank", balance: 0.3 }],
      [{ type: "bank", balance: 100 }, { type: "bank", balance: -100 }, { type: "cash", balance: 0.01 }],
    ].map((accounts) => ({ accounts, expect: accountTypeBreakdown(accounts) })),
  },

  categories,
  categoryPath: ["groceries", "food", "needs", "orphan", "stray", "missing", null].map(
    (id) => ({ categoryId: id, expect: categoryPath(id ?? undefined, categories) }),
  ),

  activity: {
    added: { tx: activityTx, expect: addedActivity(activityTx, categories) },
    addedWithoutCategory: {
      tx: { type: "income" as const, amount: 4500 },
      expect: addedActivity({ type: "income", amount: 4500 }, categories),
    },
    editedAmount: {
      before: activityTx,
      after: { ...activityTx, amount: 20 },
      expect: editedActivity(activityTx, { ...activityTx, amount: 20 }, categories),
    },
    editedSameAmount: {
      before: activityTx,
      after: activityTx,
      expect: editedActivity(activityTx, activityTx, categories),
    },
    deleted: { tx: activityTx, expect: deletedActivity(activityTx, categories) },
  },
};

process.stdout.write(JSON.stringify(out, null, 2) + "\n");
