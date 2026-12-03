/**
 * What the transaction form refuses to save, and the message it says.
 *
 * Extracted from `TransactionForm` so the Android client can say exactly the
 * same thing for exactly the same input; held to the `validation` cases in
 * `fixtures/balance.json`. Works on the form's raw strings, not parsed
 * numbers, because the parse is part of the rule.
 */

export type Whose = "mine" | "others" | "both";

/**
 * What the amount field accepts as the user types: digits, then at most two
 * decimals. Anything else is refused at the keystroke, so `parseFloat` never
 * sees a trailing letter.
 */
export function isAmountInput(value: string): boolean {
  return value === "" || /^\d+(\.\d{0,2})?$/.test(value);
}

export interface TransactionDraft {
  type: "expense" | "income" | "transfer";
  amount: string;
  date: string;
  accountId: string;
  toAccountId: string;
  /** The picked category at each level, or null. */
  l1Id: string | null;
  l2Id: string | null;
  l3Id: string | null;
  /** How many choices the next level down offers under the current pick. */
  l2Count: number;
  l3Count: number;
  whose: Whose;
  othersPart: string;
}

/** The first thing wrong with [d], or null if it can be saved. */
export function validateTransactionDraft(d: TransactionDraft): string | null {
  const amount = parseFloat(d.amount);
  if (!d.amount || isNaN(amount) || amount <= 0)
    return "Please enter a valid amount.";
  if (!d.date) return "Please select a date.";
  if (!d.accountId) return "Please select an account.";
  if (d.type === "transfer" && !d.toAccountId)
    return "Please select a destination account.";
  if (d.type === "transfer" && d.accountId === d.toAccountId)
    return "Source and destination accounts must differ.";
  if (d.type === "expense") {
    if (!d.l1Id) return "Please select a category.";
    if (d.l2Count > 0 && !d.l2Id) return "Please select a subcategory.";
    if (d.l2Id && d.l3Count === 0)
      return "This subcategory has no items. Please add items first.";
    if (d.l2Id && !d.l3Id) return "Please select an item.";
    if (d.whose === "both") {
      const o = parseFloat(d.othersPart);
      if (!d.othersPart || !Number.isFinite(o) || o <= 0)
        return "Enter how much was someone else's money.";
      if (o >= amount)
        return "Someone else's part must be less than the amount. If it was all theirs, pick \"Someone else's\".";
    }
  }
  return null;
}
