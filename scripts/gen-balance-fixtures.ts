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
  onlyKnownAccounts,
  type BalanceTx,
} from "../src/lib/balance.ts";
import {
  isAmountInput,
  validateTransactionDraft,
  type TransactionDraft,
} from "../src/lib/txValidation.ts";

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
