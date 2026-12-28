/**
 * The Accounts form and delete sheet, shared with Android and iOS through
 * `fixtures/money.json` (`accountRules`).
 *
 *   npm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accountBalanceInput,
  accountDeleteState,
  accountWriteFields,
  validateAccountForm,
} from "./accountRules.ts";

const form = (o: Partial<Parameters<typeof validateAccountForm>[0]>) => ({
  name: "Maybank",
  type: "bank" as const,
  balance: "10",
  earmarked: false,
  ...o,
});

test("blank name is refused", () => {
  assert.equal(
    validateAccountForm(form({ name: "  " })),
    "Account name is required.",
  );
});

test("comma, currency and empty balances are refused", () => {
  for (const balance of ["1,200.50", "RM50", ""]) {
    assert.equal(
      validateAccountForm(form({ balance })),
      "Please enter a valid balance.",
      balance,
    );
  }
});

test("negative balance is valid and rounded", () => {
  const f = form({ name: " Card ", type: "credit", balance: "-150.255" });
  assert.equal(validateAccountForm(f), null);
  assert.deepEqual(accountWriteFields(f), {
    name: "Card",
    type: "credit",
    balance: -150.25,
    earmarked: false,
  });
});

test("delete state", () => {
  assert.deepEqual(accountDeleteState(null, false), {
    kind: "checking",
    offerArchive: false,
  });
  assert.deepEqual(accountDeleteState(3, false), {
    kind: "blocked",
    offerArchive: true,
  });
  assert.deepEqual(accountDeleteState(3, true), {
    kind: "blocked",
    offerArchive: false,
  });
  assert.deepEqual(accountDeleteState(0, true), {
    kind: "free",
    offerArchive: false,
  });
});

test("a failed count refuses the delete, with no archive offer", () => {
  assert.deepEqual(accountDeleteState(null, false, true), {
    kind: "failed",
    offerArchive: false,
  });
});

test("the edit form shows a balance to the sen, as toFixed(2)", () => {
  assert.equal(accountBalanceInput(33.34000000000001), "33.34");
  assert.equal(accountBalanceInput(12345678.9), "12345678.90");
  assert.equal(accountBalanceInput(0.125), "0.13");
  assert.equal(accountBalanceInput(-0.125), "-0.13");
  assert.equal(accountBalanceInput(1.005), "1.00");
});
