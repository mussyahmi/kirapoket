/**
 * The Accounts form and delete sheet: shared with Android (`:core`
 * AccountRules.kt) and iOS (KiraCore AccountRules.swift), held to
 * `fixtures/money.json` (`accountRules`).
 */

import type { Account } from "./types";

export type AccountType = Account["type"];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: "Bank",
  cash: "Cash",
  ewallet: "E-wallet",
  credit: "Credit card",
  savings: "Savings",
  other: "Other",
};

export type AccountForm = {
  name: string;
  type: AccountType;
  balance: string;
  earmarked: boolean;
};

/** A typed amount, or NaN. Strict, so "1,200.50" or "RM50" is refused rather than misread. */
const amountOf = (s: string): number => {
  const t = s.trim();
  return t === "" ? NaN : Number(t);
};

/** The first thing wrong with the form, in the website's words, or null. */
export function validateAccountForm(form: AccountForm): string | null {
  if (!form.name.trim()) return "Account name is required.";
  if (!Number.isFinite(amountOf(form.balance)))
    return "Please enter a valid balance.";
  return null;
}

/** What a save writes. The balance is rounded to the sen, as `addAccount` always has. */
export function accountWriteFields(form: AccountForm): {
  name: string;
  type: AccountType;
  balance: number;
  earmarked: boolean;
} {
  return {
    name: form.name.trim(),
    type: form.type,
    balance: Math.round(amountOf(form.balance) * 100) / 100,
    earmarked: form.earmarked,
  };
}

/**
 * The delete sheet. While the all-time count loads it is "checking"; any
 * linked transaction blocks the delete, and only an account still active
 * is offered "Archive instead".
 */
export function accountDeleteState(
  linkedTxCount: number | null,
  archived: boolean,
  countFailed = false,
): { kind: "checking" | "blocked" | "free" | "failed"; offerArchive: boolean } {
  // The phones refuse when the count can't reach the server: offline, a
  // queued delete would land later over transactions the loaded cycles miss.
  if (countFailed) return { kind: "failed", offerArchive: false };
  if (linkedTxCount === null) return { kind: "checking", offerArchive: false };
  if (linkedTxCount > 0) return { kind: "blocked", offerArchive: !archived };
  return { kind: "free", offerArchive: false };
}

/** The edit form's balance: to the sen, as toFixed(2), so increment drift never shows. */
export function accountBalanceInput(balance: number): string {
  return balance.toFixed(2);
}
