/**
 * Balance effects and activity lines, checked against `fixtures/balance.json`.
 *
 *   npm test
 *
 * The fixture pins what this implementation produces; the invariants below
 * state what has to hold of any implementation, so a port can be held to
 * them without copying the table.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Category } from "./types.ts";
import {
  accountTypeBreakdown,
  accountsTotal,
  addedActivity,
  balanceEffect,
  categoryPath,
  deleteBalanceEffect,
  deletedActivity,
  editBalanceEffect,
  editedActivity,
  leavesShort,
  onlyKnownAccounts,
  type BalanceEffect,
  type BalanceTx,
} from "./balance.ts";
import { isAmountInput, validateTransactionDraft } from "./txValidation.ts";
import {
  dayNet,
  dayNetLabel,
  formatRinggit,
  groupByDate,
  listSummary,
  sortTransactions,
  txRowAmount,
  txRowSubtitle,
  txRowTitle,
} from "./txList.ts";
import type { Transaction } from "./types.ts";

const fixture = JSON.parse(
  readFileSync(new URL("../../fixtures/balance.json", import.meta.url), "utf8"),
);
const categories: Category[] = fixture.categories;

test("save and delete effects match the fixture", () => {
  for (const c of fixture.save) {
    assert.deepEqual(balanceEffect(c.tx), c.expect.save, c.name);
    assert.deepEqual(deleteBalanceEffect(c.tx), c.expect.delete, c.name);
  }
});

test("edit effects match the fixture", () => {
  for (const c of fixture.edit) {
    assert.deepEqual(editBalanceEffect(c.before, c.after), c.expect, c.name);
  }
});

test("effects on unknown accounts are dropped", () => {
  const c = fixture.onlyKnownAccounts;
  assert.deepEqual(onlyKnownAccounts(c.effect, c.known), c.expect);
});

test("category paths match the fixture", () => {
  for (const c of fixture.categoryPath) {
    assert.equal(categoryPath(c.categoryId ?? undefined, categories), c.expect);
  }
});

test("activity lines match the fixture", () => {
  const a = fixture.activity;
  assert.equal(addedActivity(a.added.tx, categories), a.added.expect);
  assert.equal(
    addedActivity(a.addedWithoutCategory.tx, categories),
    a.addedWithoutCategory.expect,
  );
  assert.equal(
    editedActivity(a.editedAmount.before, a.editedAmount.after, categories),
    a.editedAmount.expect,
  );
  assert.equal(
    editedActivity(a.editedSameAmount.before, a.editedSameAmount.after, categories),
    a.editedSameAmount.expect,
  );
  assert.equal(deletedActivity(a.deleted.tx, categories), a.deleted.expect);
});

test("form validation matches the fixture", () => {
  for (const c of fixture.validation) {
    assert.equal(validateTransactionDraft(c.draft), c.expect, c.name);
  }
});

test("the amount field accepts what the fixture says", () => {
  for (const c of fixture.amountInput) {
    assert.equal(isAmountInput(c.value), c.accepted, JSON.stringify(c.value));
  }
});

test("an account is short only when this save pushes it below zero", () => {
  for (const c of fixture.short.cases) {
    assert.equal(leavesShort(c.current, c.projected), c.short, `${c.current} -> ${c.projected}`);
  }
});

test("ringgit are printed as the fixture says", () => {
  for (const c of fixture.money) assert.equal(formatRinggit(c.n), c.expect, String(c.n));
});

test("the list sorts, groups and words rows as the fixture says", () => {
  const l = fixture.list;
  const txs: Transaction[] = l.transactions;
  const sorted = sortTransactions(txs);
  assert.deepEqual(sorted.map((t) => t.id), l.sortedIds);
  const groups = groupByDate(sorted);
  assert.deepEqual(
    groups.map(([date, g]) => ({ date, ids: g.map((t) => t.id), net: dayNet(g), netLabel: dayNetLabel(dayNet(g)) })),
    l.groups,
  );
  const map = Object.fromEntries(categories.map((c) => [c.id, c]));
  const name = (id: string) => l.accounts[id];
  assert.deepEqual(
    sorted.map((t) => ({ id: t.id, title: txRowTitle(t, map), subtitle: txRowSubtitle(t, name), amount: txRowAmount(t) })),
    l.rows,
  );
});

test("the accounts total sums as the fixture says", () => {
  for (const c of fixture.accountsTotal.cases) {
    assert.equal(accountsTotal(c.balances.map((balance: number) => ({ balance }))), c.expect);
  }
});

test("the split by account type follows the fixture", () => {
  for (const c of fixture.typeBreakdown.cases) {
    assert.deepEqual(accountTypeBreakdown(c.accounts), c.expect);
  }
});

test("the split by type: positive totals only, largest first, ties in list order", () => {
  const got = accountTypeBreakdown([
    { type: "cash", balance: 50 },
    { type: "bank", balance: 30 },
    { type: "ewallet", balance: 80 },
    { type: "bank", balance: 20 },
    { type: "credit", balance: -400 },
    { type: "other", balance: 0 },
  ]);
  assert.deepEqual(got, [
    { type: "ewallet", total: 80 },
    { type: "cash", total: 50 },
    { type: "bank", total: 50 },
  ]);
});

test("the line over the list reads as the fixture says", () => {
  const l = fixture.list;
  assert.equal(listSummary(sortTransactions(l.transactions as Transaction[])), l.summary);
  for (const c of l.summaries) assert.equal(listSummary(c.transactions), c.expect);
});

// ── Invariants ─────────────────────────────────────────────────────────────

const sum = (e: BalanceEffect) =>
  Math.round(Object.values(e).reduce((s, d) => s + d, 0) * 100) / 100;

const negate = (e: BalanceEffect): BalanceEffect =>
  Object.fromEntries(Object.entries(e).map(([k, v]) => [k, -v]));

const allTxs: BalanceTx[] = [
  ...fixture.save.map((c: { tx: BalanceTx }) => c.tx),
  ...fixture.edit.flatMap((c: { before: BalanceTx; after: BalanceTx }) => [c.before, c.after]),
];

test("a transfer with both ends creates or destroys no money", () => {
  for (const t of allTxs.filter((t) => t.type === "transfer" && t.toAccountId)) {
    assert.equal(sum(balanceEffect(t)), 0);
  }
});

test("deleting is the exact reverse of saving", () => {
  for (const t of allTxs) {
    assert.deepEqual(deleteBalanceEffect(t), negate(balanceEffect(t)));
  }
});

test("saving then deleting leaves every balance where it was", () => {
  for (const t of allTxs) {
    const net: Record<string, number> = {};
    for (const e of [balanceEffect(t), deleteBalanceEffect(t)])
      for (const [k, v] of Object.entries(e)) net[k] = (net[k] ?? 0) + v;
    for (const v of Object.values(net)) assert.equal(Math.round(v * 100), 0);
  }
});

test("an edit to itself moves nothing", () => {
  for (const t of allTxs) assert.deepEqual(editBalanceEffect(t, t), {});
});

test("every delta is whole sen", () => {
  for (const t of allTxs) {
    for (const d of Object.values(balanceEffect(t))) {
      assert.equal(Math.round(d * 100) / 100, d);
    }
  }
});
