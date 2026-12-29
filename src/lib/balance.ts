/**
 * What saving, editing or deleting a transaction does to account balances,
 * and what it writes to the activity log.
 *
 * Pure, and shared by contract: the Android client ports these functions and
 * reads `fixtures/balance.json`, which `scripts/gen-balance-fixtures.ts`
 * generates from this file. A balance the two clients disagree on is worse
 * than a missing screen, so neither client computes these on its own.
 *
 * The effects are deltas, not new balances, on purpose. A client that writes
 * "balance = what I loaded, minus 50" overwrites any change another device
 * made since it loaded; with a phone and a browser open at once that loses
 * money from the balance silently. Both clients apply these deltas with
 * Firestore's `increment`, in the same batch as the transaction itself.
 */

import type { Category, Transaction } from "./types";

/** The fields that decide which accounts move, and by how much. */
export type BalanceTx = Pick<
  Transaction,
  "type" | "amount" | "accountId" | "toAccountId"
>;

/** Account id → signed change. Accounts that do not move are absent. */
export type BalanceEffect = Record<string, number>;

/**
 * To the sen, with `Math.round` (floor of x + 0.5; a port must match that,
 * not round half away from zero). Deltas are sums of two-decimal amounts, so
 * this only strips binary noise (0.1 + 0.2); it never moves a real sen.
 */
function roundSen(n: number): number {
  return Math.round(n * 100) / 100;
}

function add(into: BalanceEffect, accountId: string, delta: number): void {
  into[accountId] = (into[accountId] ?? 0) + delta;
}

/** Drops zero entries and rounds what is left. */
function tidy(effect: BalanceEffect): BalanceEffect {
  const out: BalanceEffect = {};
  for (const [id, delta] of Object.entries(effect)) {
    const r = roundSen(delta);
    if (r !== 0) out[id] = r;
  }
  return out;
}

/**
 * What saving [tx] does. An expense takes from its account, income adds to
 * it, a transfer moves money from `accountId` to `toAccountId`. A transfer
 * with no destination only takes from the source, which is what the web
 * client did before this was extracted.
 */
export function balanceEffect(tx: BalanceTx): BalanceEffect {
  const out: BalanceEffect = {};
  if (tx.type === "expense") add(out, tx.accountId, -tx.amount);
  else if (tx.type === "income") add(out, tx.accountId, tx.amount);
  else if (tx.type === "transfer") {
    add(out, tx.accountId, -tx.amount);
    if (tx.toAccountId) add(out, tx.toAccountId, tx.amount);
  }
  return tidy(out);
}

/** What deleting [tx] does: the exact reverse of saving it. */
export function deleteBalanceEffect(tx: BalanceTx): BalanceEffect {
  const out: BalanceEffect = {};
  for (const [id, d] of Object.entries(balanceEffect(tx))) add(out, id, -d);
  return tidy(out);
}

/**
 * What editing [before] into [after] does: undo the old effect, apply the
 * new one, net per account. An edit that changes only the note, or moves an
 * expense between categories, moves no money and returns `{}`.
 */
export function editBalanceEffect(
  before: BalanceTx,
  after: BalanceTx,
): BalanceEffect {
  const out: BalanceEffect = {};
  for (const [id, d] of Object.entries(deleteBalanceEffect(before))) add(out, id, d);
  for (const [id, d] of Object.entries(balanceEffect(after))) add(out, id, d);
  return tidy(out);
}

/**
 * Keeps only the accounts that exist. The web client always skipped a
 * balance update for an account it could not find (deleted, or never
 * loaded); in a batch it matters more, because updating a missing document
 * fails the whole batch and the transaction with it.
 */
export function onlyKnownAccounts(
  effect: BalanceEffect,
  knownIds: Iterable<string>,
): BalanceEffect {
  const known = new Set(knownIds);
  const out: BalanceEffect = {};
  for (const [id, d] of Object.entries(effect)) if (known.has(id)) out[id] = d;
  return out;
}

// ── Activity log ─────────────────────────────────────────────────────────

/** "Needs > Food & Drinks > Groceries", or as much of it as exists. */
export function categoryPath(
  categoryId: string | undefined,
  categories: Category[],
): string {
  if (!categoryId) return "";
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat) return "";
  if (cat.level === 1) return cat.name;
  const parent = categories.find((c) => c.id === cat.parentId);
  if (!parent) return cat.name;
  if (parent.level === 1) return `${parent.name} > ${cat.name}`;
  const grandparent = categories.find((c) => c.id === parent.parentId);
  return grandparent
    ? `${grandparent.name} > ${parent.name} > ${cat.name}`
    : `${parent.name} > ${cat.name}`;
}

type ActivityTx = Pick<Transaction, "type" | "amount" | "categoryId">;

const rm = (n: number) => `RM ${n.toFixed(2)}`;
const withPath = (path: string) => (path ? ` · ${path}` : "");

export function addedActivity(tx: ActivityTx, categories: Category[]): string {
  return `Added ${tx.type} ${rm(tx.amount)}${withPath(categoryPath(tx.categoryId, categories))}`;
}

export function editedActivity(
  before: ActivityTx,
  after: ActivityTx,
  categories: Category[],
): string {
  const amount =
    before.amount !== after.amount
      ? `${rm(before.amount)} → ${rm(after.amount)}`
      : rm(after.amount);
  return `Edited ${after.type} ${amount}${withPath(categoryPath(after.categoryId, categories))}`;
}

export function deletedActivity(tx: ActivityTx, categories: Category[]): string {
  return `Deleted ${tx.type} ${rm(tx.amount)}${withPath(categoryPath(tx.categoryId, categories))}`;
}

/**
 * Whether an account going from [current] to [projected] deserves the "Short
 * by" warning: it ends below zero, and this save is what pushed it down.
 * Money arriving in an account that is already overdrawn makes it less
 * short, not more, and warning there reads as if the transfer were refused.
 */
export function leavesShort(current: number, projected: number): boolean {
  const after = roundToSen(projected);
  return after < 0 && after < roundToSen(current);
}

/**
 * A balance to the sen. Stored balances move by `increment`, so a run of
 * decimal amounts leaves float drift (RM50 stored as 49.99999999999999), and
 * spending that RM50 lands a hair below zero. Every read and every "short"
 * check goes through this, so drift is never seen as money. Half a sen
 * rounds up (toward plus infinity), the same on every client.
 */
export function roundToSen(n: number): number {
  return Math.floor(n * 100 + 0.5) / 100 + 0;
}

/**
 * What every account holds together: the Total under Home's Accounts card
 * and the Accounts page. Pass the active accounts; archived ones are out of
 * both. Summed in list order, so every client lands on the same double.
 */
export function accountsTotal(accounts: { balance: number }[]): number {
  return accounts.reduce((s, a) => s + a.balance, 0);
}

/** One account type's share of the money: a segment of the Accounts page bar. */
export interface TypeShare {
  type: string;
  total: number;
}

/**
 * The Accounts page's split by type: each type's balances summed in list
 * order, kept only when positive (a credit card's debt has no width to
 * draw), largest first, with a tie keeping the order the type first appears
 * in. Pass the active accounts, in list order.
 */
export function accountTypeBreakdown(
  accounts: { type: string; balance: number }[],
): TypeShare[] {
  const totals = new Map<string, number>();
  for (const a of accounts) totals.set(a.type, (totals.get(a.type) ?? 0) + a.balance);
  return [...totals]
    .filter(([, total]) => total > 0)
    .map(([type, total]) => ({ type, total }))
    .sort((a, b) => b.total - a.total);
}
