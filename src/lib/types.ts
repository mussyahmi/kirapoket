import { Timestamp } from "firebase/firestore";

export type ActivityType =
  | "login"
  // Stamped once, when the profile is first bootstrapped. Without it a user
  // who signs up and does nothing leaves no trace at all, which made the
  // commonest stall in the funnel the one place nothing could be seen.
  | "signup"
  // Stamped once, the first time the add-transaction form is opened. Paired
  // with transaction_add it separates "never reached the form" from "reached
  // it and gave up", which are different problems with different fixes. Once
  // per user on purpose: an event on every open would push real signal out of
  // the 3000-row scan the admin funnel reads.
  | "transaction_start"
  | "transaction_add"
  | "transaction_edit"
  | "transaction_delete"
  | "account_add"
  | "account_delete"
  | "account_archive"
  | "category_archive"
  | "debt_add"
  | "debt_settle"
  | "debt_delete"
  | "partner_invite"
  | "partner_accept"
  | "partner_decline"
  | "partner_cancel"
  | "partner_disconnect"
  // Assistant failures only. Successful chats are counted in aiUsage, never
  // logged as events, and the question text is never stored anywhere.
  | "ai_error";

export interface Activity {
  id: string;
  userId: string;
  type: ActivityType;
  description: string;
  /** "web", "android" or "ios"; absent on entries from before 28 Dec 2026. */
  platform?: string;
  timestamp: Timestamp;
}

export interface ForecastIncomeItem {
  id: string;
  label: string;
  amount: number;
}

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  salaryDay: number | null;
  // Signup timestamp — stamped once when the profile is first bootstrapped.
  // Absent on users created before this was tracked (no backfill).
  createdAt?: Timestamp;
  cycleStarts?: Record<string, string>;
  // User-uploaded avatar (overrides the Google photoURL). null/absent = use Google's.
  customPhotoURL?: string | null;
  // Show a summary/confirmation sheet before saving a transaction. Defaults to
  // true when unset.
  confirmBeforeSaving?: boolean;
  forecastIncomeItems?: ForecastIncomeItem[];
  lastLogin?: Timestamp | null;
  // App version the user was last seen on (set on load, like lastLogin)
  lastAppVersion?: string;
  categoriesSeeded?: boolean;
  categoriesSeedVersion?: number;
  // A starter account is auto-created once so new users aren't blocked by the
  // "add an account" setup wall. Set once; never re-seeds after deletion.
  defaultAccountSeeded?: boolean;
  // Set once, the first time the add-transaction form is opened. Gates the
  // one-off `transaction_start` activity.
  transactionFormSeen?: boolean;
  partnershipId?: string | null;
  // Cooldown state for the periodic feedback pulse (see FeedbackPulse)
  feedbackPrompt?: FeedbackPromptState;
  /**
   * Free-text facts the user wants the assistant to know. Transaction data
   * alone can't tell you that a RM10 "parking" row is really a card reload,
   * or that a spouse earns separately, and those gaps are where an assistant
   * invents things. Sent verbatim as grounding context.
   */
  assistantNotes?: string;
  /**
   * Lets this account into the AI assistant while it is still gated. Held on
   * the user's own record rather than in a list in the source, because that
   * list ships inside the public client bundle: hardcoding someone's address
   * there publishes it to anyone who opens devtools. Set it from the admin
   * panel or the Firestore console; admin already has write access to any
   * user document, so no rule change is needed.
   */
  assistantAccess?: boolean;
  /**
   * Where this user first heard about KiraPoket, in their own words from a
   * fixed list. One question, asked once, skippable.
   *
   * Without it the only way to learn how anyone arrived is to message them
   * individually, which does not scale past a handful of users and produces
   * nothing historical: by the time the question matters, the users who could
   * have answered it signed up months ago. Stored as the raw label so the
   * list can grow without migrating old rows.
   */
  referralSource?: string;
  /**
   * Set when the user answers or skips, so the card is asked once and then
   * never again. Separate from `referralSource` because a skip is an answer
   * to "should I ask again", and an empty source is not.
   */
  referralAsked?: boolean;
  /**
   * The privacy policy effective date this user has been shown, as
   * `yyyy-MM-dd`. Absent means they have not acknowledged the current one.
   *
   * Agreeing at sign-in covers the policy as it stood that day and nothing
   * after it, so a policy that changes later needs to reach the people who
   * already agreed to the old one. Storing the date rather than a boolean
   * means the next change reopens the notice on its own.
   */
  privacySeenAt?: string;
}

export interface FeedbackPromptState {
  lastShownAt?: string; // ISO, when the pulse card was last shown
  lastGivenAt?: string; // ISO, when the user last submitted feedback
  dismissals?: number; // times explicitly dismissed; enough of these = stop asking
}

export interface Feedback {
  id: string;
  userId: string;
  email: string | null;
  displayName: string | null;
  sentiment: "up" | "down";
  message?: string;
  appVersion?: string;
  createdAt: Timestamp | string;
}

export interface Account {
  id: string;
  userId: string;
  name: string;
  type: "bank" | "cash" | "ewallet" | "credit" | "savings" | "other";
  balance: number;
  createdAt: Timestamp | string;
  sortOrder?: number;
  // Archived accounts stay in Firestore (their past transactions still point at
  // them) but drop out of pickers, lists and balance totals. Absent = active.
  archived?: boolean;
  /**
   * Money already spoken for: an envelope funded on payday for fuel, groceries
   * or a weekly lunch. The balance is real but it is not free to spend, and
   * anything that reports "what can I spend" has to exclude it. Absent = free.
   */
  earmarked?: boolean;
}

export interface Category {
  id: string;
  userId: string;
  name: string;
  level: 1 | 2 | 3;
  parentId: string | null;
  type?: "needs" | "wants" | "savings";
  budget?: number;
  budgetType?: "cycle" | "daily";
  // Per-day budgets. budgetWeekdays (0 = Sunday … 6 = Saturday) is the current
  // model: the day count is worked out fresh for each cycle. budgetDays is the
  // count for the cycle it was saved in — still written for older app versions
  // and used as the fallback for budgets saved before weekdays existed.
  // budgetSelectedDates is legacy (one cycle's picked dates); only read to
  // pre-select weekdays when an old budget is edited.
  budgetDays?: number;
  budgetWeekdays?: number[];
  budgetSelectedDates?: string[];
  /**
   * Day of the month this category's bill falls due, 1-31. Present only on
   * categories that are a recurring commitment (a loan, a utility, a
   * subscription) rather than ordinary spending.
   *
   * Whether it has been paid is never stored: it is worked out from this
   * cycle's transactions against `budget`, so it cannot drift out of step
   * with the ledger. See `src/lib/dueDates.ts`.
   */
  dueDay?: number;
  note?: string;
  links?: string[];
  color?: string;
  sortOrder?: number;
  /**
   * Archived categories stay in Firestore, because past transactions still
   * point at them and a report that cannot name where the money went is
   * worse than one that names a category you no longer use. They drop out of
   * the picker, the budget list, and anything forward-looking: a budget on an
   * archived category stops counting and a due day stops falling due.
   *
   * Archiving a level-2 group takes its level-3 items with it. The items keep
   * their own flag untouched, so unarchiving the group brings back exactly
   * what was there rather than a flattened list. Absent = active.
   */
  archived?: boolean;
}

export interface Debt {
  id: string;
  userId: string;
  personName: string;
  amount: number;
  originalAmount?: number;
  accountId?: string;
  transactionLinked?: boolean;
  note?: string;
  direction: "i_owe" | "they_owe";
  date: string;
  dueDate?: string;
  /**
   * What one instalment costs, on a debt repaid in fixed monthly amounts:
   * RM707 a month against a RM2,121 TNG loan.
   *
   * Payments remaining is never stored, only derived from what is left:
   * `Math.ceil(amount / installmentAmount)`. Recording a payment already
   * reduces `amount`, so a separate counter could only ever drift out of
   * step with it. `dueDate` rolls forward a month with each payment.
   */
  installmentAmount?: number;
  settled: boolean;
  settledDate?: string;
  createdAt: Timestamp | string;
}

export interface Partnership {
  id: string;
  inviterUid: string;
  inviterEmail: string;
  inviterName: string | null;
  inviteeEmail: string;
  inviteeUid?: string;
  inviteeName?: string | null;
  status: "pending" | "active" | "stopped";
  createdAt: Timestamp | string;
  acceptedAt?: Timestamp | string;
}

/**
 * Where an income transaction's money came from. Only "earned" and "gift" are
 * real income; the rest are money coming back, money borrowed, your own
 * savings pulled in, or money held for someone else — counting them as income
 * makes a cycle look healthier than it was.
 *
 * Absent on transactions logged before this existed; treat missing as "earned"
 * (see `incomeSourceOf`). There is no backfill.
 */
export type IncomeSource =
  "earned" | "gift" | "returned" | "borrowed" | "withdrawn" | "held";

/** One turn in an assistant conversation, as stored. */
export interface StoredChatMessage {
  role: "user" | "assistant";
  text: string;
  /** A fact the model offered to remember, and what the user did about it. */
  suggestedNote?: string;
  noteState?: "offered" | "saved" | "dismissed";
}

/**
 * A saved assistant conversation. Messages are embedded rather than kept in a
 * subcollection: a chat is read and written whole, and even a long one sits
 * far inside Firestore's document limit.
 */
export interface Conversation {
  id: string;
  userId: string;
  /** Taken from the first thing the user said, so the list is scannable. */
  title: string;
  messages: StoredChatMessage[];
  createdAt: Timestamp | string;
  updatedAt: Timestamp | string;
}

export interface Transaction {
  id: string;
  userId: string;
  type: "expense" | "income" | "transfer";
  amount: number;
  date: string;
  time?: string;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  // Income only. Absent = "earned".
  source?: IncomeSource;
  // Expense only. Paid with someone else's money: moves the balance but stays
  // out of spending totals and budgets.
  forOthers?: boolean;
  /**
   * Expense only, and only when the money was partly someone else's: how much
   * of `amount` was theirs. The rest counts as your spending. Absent on
   * all-mine and all-theirs (forOthers) expenses.
   */
  othersAmount?: number;
  /**
   * Expense only. The debts a "Pay all" settled in one payment, so the detail
   * view can list what was actually cleared. The note alone said "Paid Wife
   * for 4 items", which is a count and not a record: a month later nobody can
   * say which four. Ids rather than a copied list, so a debt renamed after
   * the fact still reads correctly here.
   */
  settledDebtIds?: string[];
  /**
   * Expense only. Every entry a "Pay all" paid and how much went to each,
   * settled or not: a monthly instalment that moved on to next month is
   * paid too, and settledDebtIds alone left it out of the record. Written
   * since 29 Dec 2026; older Pay alls have settledDebtIds only.
   */
  paidDebts?: { id: string; amount: number }[];
  note?: string;
  createdAt: Timestamp | string;
}

/** AI assistant usage, as /api/chat reports it under the chat box. */
export interface AiUsageSummary {
  messagesLeft: number;
  dailyLimit: number;
  tokensToday: number;
  tokensMonth: number;
}
