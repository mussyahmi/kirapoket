"use client";

import { leavesShort } from "@/lib/balance";
import { saveFailed } from "@/lib/saveError";
import { useState, useMemo, useEffect, useRef } from "react";
import { format, parseISO, startOfDay, subDays, isSameDay } from "date-fns";
import { toast } from "sonner";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  TriangleAlertIcon,
  CalendarIcon,
  ClockIcon,
  InfoIcon,
} from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { markFirstTransactionForm } from "@/lib/firestore";
import { DEFAULT_SALARY_DAY, salaryCycleRange } from "@/lib/cycle";
import { noteFirestoreError } from "@/lib/quota";
import { computeBudgetImpact, type BudgetImpact } from "@/lib/budget";
import { isAmountInput, validateTransactionDraft } from "@/lib/txValidation";
import {
  INCOME_SOURCES,
  DEFAULT_INCOME_SOURCE,
  incomeSourceMeta,
} from "@/lib/income";
import type { Category, IncomeSource } from "@/lib/types";
import { repeatedNotes, UNKNOWN_ACCOUNT } from "@/lib/txList";
import {
  TransactionConfirmDialog,
  type AccountImpact,
  type TxConfirmSummary,
} from "./TransactionConfirmDialog";

type TxType = "expense" | "income" | "transfer";

/**
 * The transaction form, reused by the bottom-sheet for both quick-add and edit.
 * Pass `editId` to edit an existing transaction; omit it to add a new one.
 * Navigation is delegated to onDone/onCancel so the caller decides whether to
 * route away or just close a sheet.
 */
/**
 * Walks a category up to its level-1 root, giving the three ids the picker
 * needs to show it expanded. Returns null for an id that no longer exists.
 */
function categoryPath(
  categories: Category[],
  id: string,
): { l1: string | null; l2: string | null; l3: string | null } | null {
  const cat = categories.find((c) => c.id === id);
  if (!cat) return null;
  if (cat.level === 1) return { l1: cat.id, l2: null, l3: null };
  const parent = categories.find((c) => c.id === cat.parentId);
  if (cat.level === 2) return { l1: parent?.id ?? null, l2: cat.id, l3: null };
  const grandparent = categories.find((c) => c.id === parent?.parentId);
  return { l1: grandparent?.id ?? null, l2: parent?.id ?? null, l3: cat.id };
}

/** uids already tried this page load, successfully or not. */
const markerAttempted = new Set<string>();

export function TransactionForm({
  embedded = false,
  editId,
  prefillCategoryId,
  prefillAmount,
  onDone,
  onCancel,
  onConfirmOpenChange,
}: {
  embedded?: boolean;
  editId?: string;
  // Add mode only: open the form already pointed at a category, with the
  // drill-down expanded to it. Set when arriving from a due bill, where the
  // category is the whole point of the trip.
  prefillCategoryId?: string;
  // The amount to start in the field. Still fully editable: a bill is often
  // not paid at exactly the figure budgeted for it.
  prefillAmount?: number;
  // Receives the saved transaction's id — the new one after an add, the edited
  // one after an edit — so a host can scroll the list to it.
  onDone: (savedId?: string) => void;
  onCancel: () => void;
  // Lets a sheet host recede/lock its chrome while the confirm dialog is open
  onConfirmOpenChange?: (open: boolean) => void;
}) {
  const {
    accounts,
    activeAccounts,
    categories,
    activeCategories,
    transactions,
    debts,
    createTransaction,
    editTransaction,
    createDebt,
    userProfile,
    loadingProfile,
    loadingAccounts,
    loadingCategories,
    loadingTransactions,
    isImpersonating,
    isViewingPartner,
  } = useApp();

  const isEdit = !!editId;

  /**
   * Mark that this user has seen the add form, once ever.
   *
   * `transaction_add` says who finished. Nothing said who started, so a user
   * who never logged anything could equally have never found the form or
   * opened it and given up halfway — different problems, different fixes.
   * One row per user, ever: an active user adding ten transactions a day
   * still contributes exactly one, so the admin funnel's 3000-row scan keeps
   * its signal. The marker and the row are written together, so a failed
   * write cannot burn the marker and lose the event.
   */
  const ownUid = userProfile?.uid;
  const skipMarker = isEdit || isImpersonating || isViewingPartner;
  useEffect(() => {
    if (skipMarker || !ownUid) return;
    if (userProfile?.transactionFormSeen) return;
    // Tried at most once per page load. A `void` with no catch turned a
    // failed write into an unhandled rejection, which Next renders full
    // screen in development: measurement must never be able to break the
    // thing it measures. And without the guard a write that keeps failing
    // would retry on every open, for nothing.
    if (markerAttempted.has(ownUid)) return;
    markerAttempted.add(ownUid);
    markFirstTransactionForm(ownUid).catch(noteFirestoreError);
  }, [skipMarker, ownUid, userProfile?.transactionFormSeen]);
  /**
   * Names already on the Debts page, offered as taps. The same handful of
   * people come up again and again, and retyping one is both slower and a
   * chance to create "wife" as a second person alongside "Wife". Only people
   * money is owed to: a debt owed to the user is not a payee. Unsettled
   * first, then by recency, because the person owed right now is the one
   * most likely to be owed again. The field stays free text; this only
   * fills it in.
   */
  const payeeSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const d of [...debts]
      .filter((d) => d.direction === "i_owe")
      .sort((a, b) =>
        a.settled !== b.settled
          ? a.settled
            ? 1
            : -1
          : b.date.localeCompare(a.date),
      )) {
      const name = d.personName?.trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      names.push(name);
      if (names.length === 6) break;
    }
    return names;
  }, [debts]);

  const editTx = useMemo(
    () => (editId ? transactions.find((t) => t.id === editId) : undefined),
    [transactions, editId],
  );

  const [txType, setTxType] = useState<TxType>("expense");
  const [amount, setAmount] = useState("");
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const isRecentDate =
    isSameDay(selectedDate, startOfDay(new Date())) ||
    isSameDay(selectedDate, startOfDay(subDays(new Date(), 1)));
  // The calendar stays closed unless the date isn't today/yesterday
  const [showCalendar, setShowCalendar] = useState(false);
  const [time, setTime] = useState(format(new Date(), "HH:mm"));
  const [showTime, setShowTime] = useState(false);
  const timeInputRef = useRef<HTMLInputElement>(null);
  // Revealing the field isn't enough on a phone: the native wheel only opens
  // once the input itself is tapped, so the pill would cost two taps. The
  // click's transient activation is still live inside this effect, so
  // showPicker() is allowed. Where it isn't supported, the focused field is
  // the fallback and the user taps it as before.
  useEffect(() => {
    if (!showTime) return;
    const el = timeInputRef.current;
    if (!el) return;
    el.focus();
    try {
      el.showPicker();
    } catch {}
  }, [showTime]);
  // "14:30" → "2:30 PM" for the pill label. Parsed against today because only
  // the clock part matters; the day comes from selectedDate.
  const timeLabel = (() => {
    const [h, m] = time.split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return time;
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return format(d, "h:mm a");
  })();
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [note, setNote] = useState("");
  const [incomeSource, setIncomeSource] = useState<IncomeSource>(
    DEFAULT_INCOME_SOURCE,
  );
  // Expense only. "both" is one payment made partly with money you're
  // holding for someone else: one row, the balance moves by the whole amount,
  // and only your part counts as spending.
  const [whose, setWhose] = useState<"mine" | "others" | "both">("mine");
  const [othersPart, setOthersPart] = useState("");
  const forOthers = whose === "others";
  // Your own part of the amount, what spending and budgets will count. NaN
  // until an amount is entered.
  const ownAmount = (() => {
    const a = parseFloat(amount);
    if (!Number.isFinite(a)) return NaN;
    if (whose === "others") return 0;
    if (whose === "both") {
      const o = parseFloat(othersPart);
      return Number.isFinite(o) ? Math.round((a - o) * 100) / 100 : a;
    }
    return a;
  })();
  // Borrowed and withdrawn money usually has to go back. Off by default,
  // because not every withdrawal is replaced and nothing should quietly
  // create an obligation the user did not ask for.
  const [alsoDebt, setAlsoDebt] = useState(false);
  const [debtPerson, setDebtPerson] = useState("");
  const [debtDueDate, setDebtDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Snapshot of the account impacts taken when the confirm dialog opens. The
  // live `confirmImpacts` recomputes from account balances, which update
  // optimistically during save — reading them live would briefly show the
  // amount deducted twice before the dialog closes.
  const [frozenImpacts, setFrozenImpacts] = useState<AccountImpact[]>([]);
  const [frozenBudget, setFrozenBudget] = useState<BudgetImpact | null>(null);

  const confirmBeforeSaving = userProfile?.confirmBeforeSaving ?? true;
  const sourceMeta = incomeSourceMeta(incomeSource);

  // Category drill-down state
  const [l1Id, setL1Id] = useState<string | null>(null);
  const [l2Id, setL2Id] = useState<string | null>(null);
  const [l3Id, setL3Id] = useState<string | null>(null);

  // In edit mode, pre-fill the form once the transaction (and categories) load
  const [initialised, setInitialised] = useState(false);
  useEffect(() => {
    if (!isEdit || !editTx || initialised) return;
    setTxType(editTx.type);
    setAmount(String(editTx.amount));
    setSelectedDate(parseISO(editTx.date));
    setTime(editTx.time ?? format(new Date(), "HH:mm"));
    setAccountId(editTx.accountId);
    setToAccountId(editTx.toAccountId ?? "");
    setIncomeSource(editTx.source ?? DEFAULT_INCOME_SOURCE);
    setWhose(
      editTx.forOthers ? "others" : editTx.othersAmount ? "both" : "mine",
    );
    setOthersPart(editTx.othersAmount ? String(editTx.othersAmount) : "");
    setNote(editTx.note ?? "");
    if (editTx.categoryId) {
      const path = categoryPath(categories, editTx.categoryId);
      if (path) {
        setL1Id(path.l1);
        setL2Id(path.l2);
        setL3Id(path.l3);
      }
    }
    setInitialised(true);
  }, [isEdit, editTx, categories, initialised]);

  // Add mode: the same drill-down walk, driven by a category handed in from
  // elsewhere. Guarded on `initialised` so it runs once and never fights the
  // user's own picking afterwards.
  useEffect(() => {
    if (isEdit || initialised || !categories.length) return;
    if (!prefillCategoryId && prefillAmount === undefined) return;
    if (prefillCategoryId) {
      const path = categoryPath(categories, prefillCategoryId);
      if (path) {
        setL1Id(path.l1);
        setL2Id(path.l2);
        setL3Id(path.l3);
      }
    }
    if (prefillAmount !== undefined && prefillAmount > 0) {
      setAmount(prefillAmount.toFixed(2));
    }
    setInitialised(true);
  }, [isEdit, initialised, categories, prefillCategoryId, prefillAmount]);

  // Report confirm-dialog open state up so a sheet host can blur/lock its chrome
  useEffect(() => {
    onConfirmOpenChange?.(confirmOpen);
  }, [confirmOpen, onConfirmOpenChange]);

  // The picker offers only what is still in use. `categories` stays the
  // source for naming, so editing a transaction already filed under an
  // archived category still shows where it was filed.
  const l1Categories = useMemo(() => {
    const order: Record<string, number> = { needs: 0, wants: 1, savings: 2 };
    return activeCategories
      .filter(
        (c) =>
          c.level === 1 &&
          activeCategories.some((s) => s.level === 2 && s.parentId === c.id),
      )
      .sort((a, b) => (order[a.type ?? ""] ?? 9) - (order[b.type ?? ""] ?? 9));
  }, [activeCategories]);

  const l2Categories = useMemo(
    () =>
      l1Id
        ? activeCategories
            .filter((c) => c.level === 2 && c.parentId === l1Id)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        : [],
    [activeCategories, l1Id],
  );

  const l3Categories = useMemo(
    () =>
      l2Id
        ? activeCategories
            .filter((c) => c.level === 3 && c.parentId === l2Id)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        : [],
    [activeCategories, l2Id],
  );

  const setupLoading = loadingProfile || loadingAccounts;
  const setupComplete = activeAccounts.length > 0;

  // Archived accounts are out of the picker, except one an existing transaction
  // already points at; dropping that would silently lose the user's selection.
  const pickableAccounts = useMemo(() => {
    const extras = accounts.filter(
      (a) => a.archived && (a.id === accountId || a.id === toAccountId),
    );
    return extras.length ? [...activeAccounts, ...extras] : activeAccounts;
  }, [accounts, activeAccounts, accountId, toAccountId]);

  const selectedCategoryId = l3Id ?? l2Id ?? l1Id ?? null;
  // Notes written twice or more, offered under the note field so a repeat
  // is one tap (src/lib/txList.ts, the same on every client).
  const noteOptions = useMemo(
    () =>
      repeatedNotes(
        transactions,
        {
          type: txType,
          categoryId: txType === "expense" ? selectedCategoryId : null,
          source: txType === "income" ? incomeSource : undefined,
        },
        note,
      ),
    [transactions, txType, selectedCategoryId, incomeSource, note],
  );

  /**
   * What this expense does to the chosen category's budget, in the same shape
   * as the account balance hint above it: knowing the account can cover it
   * says nothing about whether the budget can.
   *
   * Live here, frozen at confirm time, but the same `computeBudgetImpact`
   * either way so the two can never disagree.
   */
  const budgetHint = useMemo(() => {
    // Only your part reaches the budget.
    const amt = ownAmount;
    // Only once an item is picked. selectedCategoryId falls back to the L2
    // and then the L1, which is right for the transaction that gets saved but
    // wrong here: validate() refuses to save an expense against an L2 that
    // has items, so a hint drawn from a half-made choice previews a save the
    // form will reject, and can raise a red over-budget alarm for a category
    // the spend is not going to land in.
    if (txType !== "expense" || forOthers || !l3Id) return null;
    const salaryDay = userProfile?.salaryDay ?? DEFAULT_SALARY_DAY;
    const { start, end } = salaryCycleRange(salaryDay, selectedDate, {
      cycleStarts: userProfile?.cycleStarts,
    });
    return computeBudgetImpact({
      categories,
      transactions,
      categoryId: l3Id,
      amount: Number.isFinite(amt) && amt > 0 ? amt : 0,
      cycleStartStr: format(start, "yyyy-MM-dd"),
      cycleEndStr: format(end, "yyyy-MM-dd"),
      excludeTransactionId: editId,
    });
  }, [
    txType,
    forOthers,
    ownAmount,
    l3Id,
    categories,
    transactions,
    selectedDate,
    userProfile,
    editId,
  ]);

  // Picking an option reveals the step it unlocks: the form is taller than the
  // sheet, so the next question is usually just below the fold and easy to miss.
  // The section often doesn't exist yet at click time (it renders because of the
  // click), so the scroll is queued and runs after the next commit.
  const toAccountRef = useRef<HTMLDivElement | null>(null);
  const categoryRef = useRef<HTMLDivElement | null>(null);
  const subcategoryRef = useRef<HTMLDivElement | null>(null);
  const itemRef = useRef<HTMLDivElement | null>(null);
  const noteRef = useRef<HTMLDivElement | null>(null);
  const submitBarRef = useRef<HTMLDivElement | null>(null);
  const pendingReveal = useRef<React.RefObject<HTMLDivElement | null> | null>(
    null,
  );
  const queueReveal = (ref: React.RefObject<HTMLDivElement | null>) => {
    pendingReveal.current = ref;
  };
  useEffect(() => {
    const target = pendingReveal.current;
    if (!target) return;
    pendingReveal.current = null;
    const el = target.current;
    if (!el) return; // step doesn't apply (e.g. no subcategories under this one)
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // In the sheet the submit button is sticky, so it covers the bottom of the
    // scroll container. Push the section clear of it, or it lands underneath.
    const inset = embedded ? (submitBarRef.current?.offsetHeight ?? 0) : 0;
    el.style.scrollMarginBottom = `${inset + 16}px`;
    // "nearest" scrolls the least amount needed, and does nothing at all when
    // the section is already fully in view.
    el.scrollIntoView({
      block: "nearest",
      behavior: reduceMotion ? "auto" : "smooth",
    });
  });

  const handleSelectL1 = (id: string) => {
    setL1Id(id);
    setL2Id(null);
    setL3Id(null);
    queueReveal(subcategoryRef);
  };
  const handleSelectL2 = (id: string) => {
    setL2Id(id);
    setL3Id(null);
    queueReveal(itemRef);
  };

  const date = format(selectedDate, "yyyy-MM-dd");

  const formatMoney = (n: number) => {
    const v = parseFloat(n.toFixed(2));
    return new Intl.NumberFormat("ms-MY", {
      style: "currency",
      currency: "MYR",
      minimumFractionDigits: 2,
    }).format(v === 0 ? 0 : v);
  };

  // Edit mode: net per-account balance change if saved — revert the original
  // transaction's effect, then apply the edited one (mirrors editTransaction).
  const editBalanceChanges = useMemo(() => {
    const changes: Record<string, number> = {};
    if (!editTx) return changes;
    const amt = parseFloat(amount);
    if (isNaN(amt)) return changes;
    const apply = (
      t: {
        type: TxType;
        amount: number;
        accountId: string;
        toAccountId?: string;
      },
      factor: 1 | -1,
    ) => {
      if (t.type === "expense")
        changes[t.accountId] = (changes[t.accountId] ?? 0) + factor * t.amount;
      if (t.type === "income")
        changes[t.accountId] = (changes[t.accountId] ?? 0) - factor * t.amount;
      if (t.type === "transfer") {
        changes[t.accountId] = (changes[t.accountId] ?? 0) + factor * t.amount;
        if (t.toAccountId)
          changes[t.toAccountId] =
            (changes[t.toAccountId] ?? 0) - factor * t.amount;
      }
    };
    apply(
      {
        type: editTx.type,
        amount: editTx.amount,
        accountId: editTx.accountId,
        toAccountId: editTx.toAccountId,
      },
      1,
    );
    apply(
      {
        type: txType,
        amount: amt,
        accountId,
        toAccountId: txType === "transfer" ? toAccountId : undefined,
      },
      -1,
    );
    return changes;
  }, [editTx, txType, amount, accountId, toAccountId]);

  const renderBalanceHint = (accId: string, role: "source" | "dest") => {
    const acc = accounts.find((a) => a.id === accId);
    if (!acc) return null;

    // Edit mode uses the net revert-then-apply delta with an"After saving" label
    if (isEdit) {
      const delta = editBalanceChanges[accId] ?? 0;
      const changed = delta !== 0;
      const projected = acc.balance + delta;
      const short = changed && leavesShort(acc.balance, projected);
      return (
        <div
          className={cn(
            "mt-3 rounded-field border px-3 py-3 text-sm",
            short
              ? "border-destructive/40 bg-destructive/5"
              : "border-border bg-muted/40",
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{acc.name} balance</span>
            <span className="font-medium tabular-nums">
              {formatMoney(acc.balance)}
            </span>
          </div>
          {changed && (
            <div
              className={cn(
                "mt-2 flex items-center justify-between border-t pt-2",
                short ? "border-destructive/30" : "border-border/60",
              )}
            >
              <span
                className={cn(
                  "flex items-center gap-1",
                  short ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {short && <TriangleAlertIcon className="size-3.5" />}
                After saving
              </span>
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  short && "text-destructive",
                )}
              >
                {formatMoney(projected)}
              </span>
            </div>
          )}
          {short && (
            <p className="mt-1 text-xs text-destructive">
              Short by {formatMoney(Math.abs(projected))}, saving this change
              leaves this account negative.
            </p>
          )}
        </div>
      );
    }

    const amt = parseFloat(amount);
    const hasAmt = !isNaN(amt) && amt > 0;
    const sign =
      txType === "income"
        ? 1
        : txType === "transfer"
          ? role === "source"
            ? -1
            : 1
          : -1;
    const projected = acc.balance + (hasAmt ? sign * amt : 0);
    const short = hasAmt && sign < 0 && leavesShort(acc.balance, projected);
    const verb =
      txType === "income"
        ? "After this income"
        : txType === "transfer"
          ? role === "source"
            ? "After transfer out"
            : "After transfer in"
          : "After this expense";

    return (
      <div
        className={cn(
          "mt-3 rounded-field border px-3 py-3 text-sm",
          short
            ? "border-destructive/40 bg-destructive/5"
            : "border-border bg-muted/40",
        )}
      >
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{acc.name} balance</span>
          <span className="font-medium tabular-nums">
            {formatMoney(acc.balance)}
          </span>
        </div>
        {hasAmt && (
          <div
            className={cn(
              "mt-2 flex items-center justify-between border-t pt-2",
              short ? "border-destructive/30" : "border-border/60",
            )}
          >
            <span
              className={cn(
                "flex items-center gap-1",
                short ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {short && <TriangleAlertIcon className="size-3.5" />}
              {verb}
            </span>
            <span
              className={cn(
                "font-semibold tabular-nums",
                short && "text-destructive",
              )}
            >
              {formatMoney(projected)}
            </span>
          </div>
        )}
        {short && (
          <p className="mt-1 text-xs text-destructive">
            Short by {formatMoney(Math.abs(projected))}, not enough in this
            account.
          </p>
        )}
      </div>
    );
  };

  const validate = (): string | null =>
    validateTransactionDraft({
      type: txType,
      amount,
      date,
      accountId,
      toAccountId,
      l1Id,
      l2Id,
      l3Id,
      l2Count: l2Categories.length,
      l3Count: l3Categories.length,
      whose,
      othersPart,
    });

  // Summary + per-account balance changes shown in the confirmation sheet
  const accountName = (id: string) =>
    accounts.find((a) => a.id === id)?.name ?? UNKNOWN_ACCOUNT;

  const confirmSummary = useMemo<TxConfirmSummary | null>(() => {
    const amt = parseFloat(amount);
    if (isNaN(amt)) return null;
    const path = [l1Id, l2Id, l3Id]
      .map((id) => categories.find((c) => c.id === id)?.name)
      .filter(Boolean)
      .join(" › ");
    let timeLabel: string | undefined;
    try {
      if (time) timeLabel = format(parseISO(`2000-01-01T${time}`), "h:mm a");
    } catch {
      /* ignore */
    }
    return {
      type: txType,
      amount: amt,
      dateLabel: format(selectedDate, "d MMM yyyy"),
      timeLabel,
      categoryPath: txType === "expense" ? path || undefined : undefined,
      sourceLabel:
        txType === "income"
          ? sourceMeta.label
          : txType === "expense" && forOthers
            ? "Someone else's money"
            : txType === "expense" && whose === "both"
              ? `${formatMoney(amt - ownAmount)} someone else's · ${formatMoney(ownAmount)} yours`
              : undefined,
      sourceExcluded: txType === "income" && !sourceMeta.isIncome,
      alsoCreates:
        txType === "income" &&
        alsoDebt &&
        (incomeSource === "borrowed" || incomeSource === "withdrawn")
          ? `a debt of ${formatMoney(amt)} to ${debtPerson.trim() || "Me"}`
          : undefined,
      fromAccount: accountName(accountId),
      toAccount: txType === "transfer" ? accountName(toAccountId) : undefined,
      note: note.trim() || undefined,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    amount,
    txType,
    sourceMeta,
    forOthers,
    whose,
    ownAmount,
    alsoDebt,
    incomeSource,
    debtPerson,
    budgetHint,
    selectedDate,
    time,
    accountId,
    toAccountId,
    note,
    l1Id,
    l2Id,
    l3Id,
    categories,
    accounts,
  ]);

  const confirmImpacts = useMemo<AccountImpact[]>(() => {
    // Edit mode: derive from the net revert-then-apply delta per account
    if (isEdit) {
      return Object.entries(editBalanceChanges)
        .map(([accId, delta]) => {
          const acc = accounts.find((a) => a.id === accId);
          if (!acc) return null;
          return {
            id: acc.id,
            name: acc.name,
            current: acc.balance,
            projected: acc.balance + delta,
          };
        })
        .filter((r): r is AccountImpact => r !== null);
    }
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) return [];
    const impact = (id: string, delta: number): AccountImpact | null => {
      const acc = accounts.find((a) => a.id === id);
      if (!acc) return null;
      return {
        id: acc.id,
        name: acc.name,
        current: acc.balance,
        projected: acc.balance + delta,
      };
    };
    const rows: (AccountImpact | null)[] = [];
    if (txType === "expense") rows.push(impact(accountId, -amt));
    else if (txType === "income") rows.push(impact(accountId, amt));
    else if (txType === "transfer") {
      rows.push(impact(accountId, -amt));
      rows.push(impact(toAccountId, amt));
    }
    return rows.filter((r): r is AccountImpact => r !== null);
  }, [
    isEdit,
    editBalanceChanges,
    amount,
    txType,
    accountId,
    toAccountId,
    accounts,
  ]);

  const confirmBudget = useMemo<BudgetImpact | null>(() => {
    // Only your part reaches the budget.
    const amt = ownAmount;
    if (
      txType !== "expense" ||
      forOthers ||
      !selectedCategoryId ||
      isNaN(amt) ||
      amt <= 0
    )
      return null;
    // Fall back to the default cycle when no salary day is set (matches the
    // budget page's default) so budget impact still shows before setup.
    const salaryDay = userProfile?.salaryDay ?? DEFAULT_SALARY_DAY;
    const { start, end } = salaryCycleRange(salaryDay, selectedDate, {
      cycleStarts: userProfile?.cycleStarts,
    });
    return computeBudgetImpact({
      categories,
      transactions,
      categoryId: selectedCategoryId,
      amount: amt,
      cycleStartStr: format(start, "yyyy-MM-dd"),
      cycleEndStr: format(end, "yyyy-MM-dd"),
      // In edit mode, don't count the transaction being edited toward the spend
      excludeTransactionId: editId,
    });
  }, [
    ownAmount,
    txType,
    forOthers,
    selectedCategoryId,
    selectedDate,
    categories,
    transactions,
    userProfile,
    editId,
  ]);

  const doSave = async () => {
    setSubmitting(true);
    try {
      const payload = {
        type: txType,
        amount: parseFloat(amount),
        date,
        time,
        accountId,
        toAccountId: txType === "transfer" ? toAccountId : undefined,
        categoryId:
          txType !== "transfer" ? (selectedCategoryId ?? undefined) : undefined,
        // Only income carries a source; clear it if the type changed on edit.
        source: txType === "income" ? incomeSource : undefined,
        // Expense only; undefined (not false) so the field is dropped.
        forOthers: txType === "expense" && forOthers ? true : undefined,
        othersAmount:
          txType === "expense" && whose === "both"
            ? parseFloat(othersPart)
            : undefined,
        note: note.trim() || undefined,
      };
      let savedId: string | undefined;
      if (isEdit && editId) {
        await editTransaction(editId, payload);
        savedId = editId;
        toast.success("Transaction updated.");
      } else {
        savedId = (await createTransaction(payload)).id;
        // Borrowed or withdrawn money the user said has to go back. Created
        // after the transaction so a failed debt write can never leave the
        // ledger missing the money that actually arrived.
        if (
          txType === "income" &&
          alsoDebt &&
          (incomeSource === "borrowed" || incomeSource === "withdrawn")
        ) {
          const person = debtPerson.trim() || "Me";
          try {
            await createDebt({
              personName: person,
              amount: parseFloat(amount),
              originalAmount: parseFloat(amount),
              direction: "i_owe",
              date,
              dueDate: debtDueDate || undefined,
              note: note.trim() || undefined,
              settled: false,
            });
            toast.success(`Transaction added. Debt to ${person} recorded.`);
          } catch {
            toast.warning(
              "Transaction added, but the debt could not be saved. Add it on the Debts page.",
            );
          }
        } else {
          toast.success("Transaction added.");
        }
      }
      setConfirmOpen(false);
      onDone(savedId);
    } catch (e) {
      toast.error(
        isEdit
          ? saveFailed(e, "Couldn't save your changes. Nothing was changed.")
          : saveFailed(e, "Couldn't add the transaction. Nothing was saved."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validate();
    if (err) {
      toast.error(err);
      return;
    }
    if (confirmBeforeSaving) {
      setFrozenImpacts(confirmImpacts);
      setFrozenBudget(confirmBudget);
      setConfirmOpen(true);
      return;
    }
    await doSave();
  };

  const PillSkeletons = ({ widths }: { widths: string[] }) => (
    <div className="flex flex-wrap gap-2">
      {widths.map((w, i) => (
        <Skeleton key={i} className={cn("h-8 rounded-full", w)} />
      ))}
    </div>
  );

  const CategoryDrillDown = () => (
    <div className="space-y-6">
      {/* L1 */}
      <div ref={categoryRef} className="scroll-mt-4">
        <Label className="mb-2 block">Category</Label>
        {loadingCategories ? (
          <PillSkeletons widths={["w-16", "w-16", "w-20"]} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {l1Categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectL1(cat.id)}
                className={cn(
                  "px-3 py-2 rounded-full text-sm border transition-colors",
                  l1Id === cat.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:bg-muted",
                )}
              >
                {cat.name}
              </button>
            ))}
            {l1Categories.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No categories. Add them in the Categories page.
              </p>
            )}
          </div>
        )}
      </div>

      {/* L2 */}
      {l1Id && l2Categories.length > 0 && (
        <div ref={subcategoryRef} className="scroll-mt-4">
          <Label className="mb-2 block">Subcategory</Label>
          <div className="flex flex-wrap gap-2">
            {l2Categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectL2(cat.id)}
                className={cn(
                  "px-3 py-2 rounded-full text-sm border transition-colors",
                  l2Id === cat.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:bg-muted",
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* L3 */}
      {l2Id && l3Categories.length > 0 && (
        <div ref={itemRef} className="scroll-mt-4">
          <Label className="mb-2 block">Item</Label>
          <div className="flex flex-wrap gap-2">
            {l3Categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  const next = l3Id === cat.id ? null : cat.id;
                  setL3Id(next);
                  // Only on select — deselecting shouldn't drag the form down
                  if (next) queueReveal(noteRef);
                }}
                className={cn(
                  "px-3 py-2 rounded-full text-sm border transition-colors",
                  l3Id === cat.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:bg-muted",
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
          {/* Inside the Item block, not after it, so it sits the same 12px
              from its pills that the balance hint sits from the accounts. */}
          {/* Same shape as the confirm dialog's budget block, deliberately:
              it is the very next screen, and showing the same figures two
              different ways invites the reader to think they are two
              different facts. Leads with what is left, because that is the
              question being asked while a spend is typed. An earlier version
              led with the budget total and put the projected spend under
              "After this expense", which reads as the remainder and is the
              opposite of what the number means. */}
          {budgetHint &&
            (() => {
              const over = budgetHint.projected > budgetHint.budget + 0.005;
              const remaining = budgetHint.budget - budgetHint.projected;
              const pct =
                budgetHint.budget > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (budgetHint.projected / budgetHint.budget) * 100,
                      ),
                    )
                  : 0;
              return (
                <div
                  className={cn(
                    "mt-3 rounded-field border px-3 py-3 text-sm",
                    over
                      ? "border-destructive/40 bg-destructive/5"
                      : "border-border bg-muted/40",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium truncate">
                      {budgetHint.categoryName}
                    </span>
                    <span
                      className={cn(
                        "text-xs font-medium tabular-nums shrink-0",
                        over ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {over
                        ? `${formatMoney(Math.abs(remaining))} over`
                        : `${formatMoney(remaining)} left`}
                    </span>
                  </div>

                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        over ? "bg-destructive" : "bg-primary",
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
                    <span className="flex items-center gap-2">
                      {formatMoney(budgetHint.spent)}
                      <ArrowRightIcon className="size-3.5" />
                      <span
                        className={cn(
                          "font-semibold text-foreground",
                          over && "text-destructive",
                        )}
                      >
                        {formatMoney(budgetHint.projected)}
                      </span>
                    </span>
                    <span>of {formatMoney(budgetHint.budget)}</span>
                  </div>
                </div>
              );
            })()}
        </div>
      )}
    </div>
  );

  if (!setupLoading && !setupComplete) {
    return (
      <div
        className={cn(
          "space-y-4",
          !embedded && "p-4 md:p-6 max-w-form mx-auto",
        )}
      >
        {!embedded && (
          <div className="flex items-center gap-2 mb-2">
            <Button
              variant="ghost"
              size="icon-sm"
              type="button"
              onClick={onCancel}
            >
              <ArrowLeftIcon />
            </Button>
            <h1 className="text-xl font-semibold">New transaction</h1>
          </div>
        )}
        <Card>
          <CardContent className="pt-6 space-y-3">
            <p className="text-sm font-medium">Add an account first</p>
            <p className="text-sm text-muted-foreground">
              You need at least one account to track transactions against.
            </p>
            <a
              href="/accounts"
              className="inline-block link-underline text-foreground text-sm"
            >
              Add an account
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Edit mode: wait for the transaction to load, or report it missing
  if (isEdit && !editTx) {
    return (
      <div
        className={cn(
          "space-y-3",
          !embedded && "p-4 md:p-6 max-w-form mx-auto",
        )}
      >
        {loadingTransactions ? (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-64 w-full" />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Transaction not found.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={embedded ? "" : "p-4 md:p-6 max-w-form mx-auto"}>
      {!embedded && (
        <div className="flex items-center gap-2 mb-6">
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            onClick={onCancel}
          >
            <ArrowLeftIcon />
          </Button>
          <h1 className="text-xl font-semibold">New transaction</h1>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Type Selector */}
        <div>
          <Label className="mb-2 block">Type</Label>
          <div className="flex gap-1 rounded-full border border-border p-1">
            {(["expense", "income", "transfer"] as TxType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setTxType(type);
                  setL1Id(null);
                  setL2Id(null);
                  setL3Id(null);
                  if (type !== "income") setIncomeSource(DEFAULT_INCOME_SOURCE);
                  if (type !== "expense") {
                    setWhose("mine");
                    setOthersPart("");
                  }
                }}
                className={cn(
                  "flex-1 rounded-full py-2 text-sm font-medium capitalize transition-colors",
                  txType === type
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {/* Amount */}
        <div className="space-y-2">
          <Label htmlFor="amount">Amount (RM)</Label>
          <Input
            id="amount"
            type="number"
            inputMode="decimal"
            placeholder="0.00"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(e) => {
              const val = e.target.value;
              if (isAmountInput(val)) setAmount(val);
            }}
            required
          />
        </div>

        {/* Source (Income only), a loan or an EPF withdrawal arrives the same
            way a salary does; only earned and gift count towards income. Same pill
            treatment as Date and Account, it is the same kind of choice. */}
        {txType === "income" && (
          <div className="space-y-2">
            <Label>Source</Label>
            <div className="flex flex-wrap gap-2">
              {INCOME_SOURCES.map((src) => (
                <button
                  key={src.value}
                  type="button"
                  onClick={() => {
                    setIncomeSource(src.value);
                    if (src.value !== "borrowed" && src.value !== "withdrawn")
                      setAlsoDebt(false);
                    // Taking from your own tabung is money owed to yourself,
                    // which is how the Debts page already models it.
                    if (src.value === "withdrawn" && !debtPerson.trim())
                      setDebtPerson("Me");
                  }}
                  className={cn(
                    "px-3 py-2 rounded-full text-sm border transition-colors",
                    incomeSource === src.value
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {src.label}
                </button>
              ))}
            </div>
            {/* One rule: the icon means "excluded from your income total",
                not a judgement on which kind of money is worse. The amber
                warning lives on the dashboard, where it reports a pattern
                across a whole cycle rather than a single entry. */}
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              {!sourceMeta.isIncome && (
                <InfoIcon className="size-3.5 shrink-0 mt-px" />
              )}
              <span>{sourceMeta.hint}</span>
            </p>

            {/* Money in that has to go back out again. Recording the debt here
                saves logging the same event twice, in two places. */}
            {!isEdit &&
              (incomeSource === "borrowed" || incomeSource === "withdrawn") && (
                <div className="space-y-2 rounded-field border border-border p-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={alsoDebt}
                    onClick={() => setAlsoDebt((v) => !v)}
                    className="flex w-full items-center justify-between gap-3 text-left"
                  >
                    <span className="text-sm">
                      {incomeSource === "withdrawn"
                        ? "I intend to put this back"
                        : "I have to pay this back"}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        alsoDebt
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background",
                      )}
                    >
                      {alsoDebt ? "Yes" : "No"}
                    </span>
                  </button>
                  {alsoDebt && (
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1.5">
                        <Label htmlFor="debt-person" className="text-xs">
                          Owed to
                        </Label>
                        <Input
                          id="debt-person"
                          placeholder={
                            incomeSource === "withdrawn" ? "Me" : "Name"
                          }
                          value={debtPerson}
                          onChange={(e) => setDebtPerson(e.target.value)}
                        />
                        {/* Withdrawn money is usually owed back to yourself,
                            so "Me" leads even when no debt names it yet. */}
                        {(() => {
                          const names =
                            incomeSource === "withdrawn"
                              ? [
                                  "Me",
                                  ...payeeSuggestions.filter(
                                    (n) => n.toLowerCase() !== "me",
                                  ),
                                ]
                              : payeeSuggestions;
                          if (!names.length) return null;
                          return (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {names.map((name) => {
                                const picked =
                                  debtPerson.trim().toLowerCase() ===
                                  name.toLowerCase();
                                return (
                                  <button
                                    key={name}
                                    type="button"
                                    onClick={() =>
                                      setDebtPerson(picked ? "" : name)
                                    }
                                    className={cn(
                                      "rounded-full border px-2.5 py-1 text-xs transition-colors",
                                      picked
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-border bg-background hover:bg-muted",
                                    )}
                                  >
                                    {name}
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="debt-due" className="text-xs">
                          Due date (optional)
                        </Label>
                        <Input
                          id="debt-due"
                          type="date"
                          value={debtDueDate}
                          onChange={(e) => setDebtDueDate(e.target.value)}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        A debt for the same amount is added to your Debts page.
                        The transaction itself is unaffected.
                      </p>
                    </div>
                  )}
                </div>
              )}
          </div>
        )}

        {/* Date & Time, §3: the date is "today" the overwhelming majority of
            the time, so a permanently-open 450px calendar was taking the most
            vertical space in the form for the least-changed field. */}
        <div
          className="space-y-2"
          onBlur={(e) => {
            // Moving between the pills and the calendar keeps focus inside the
            // group, so only a departure closes the panels.
            if (e.currentTarget.contains(e.relatedTarget)) return;
            setShowCalendar(false);
            setShowTime(false);
          }}
        >
          <Label>Date</Label>
          <div className="flex flex-wrap gap-2">
            {[
              { label: "Today", date: startOfDay(new Date()) },
              { label: "Yesterday", date: startOfDay(subDays(new Date(), 1)) },
            ].map(({ label, date }) => {
              const active = !showCalendar && isSameDay(selectedDate, date);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setSelectedDate(date);
                    setShowCalendar(false);
                  }}
                  className={cn(
                    "rounded-full border px-3 py-2 text-sm transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setShowCalendar((v) => !v);
                setShowTime(false);
              }}
              aria-expanded={showCalendar}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm transition-colors",
                showCalendar || !isRecentDate
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              <CalendarIcon className="size-4" />
              {isRecentDate
                ? "Pick a date"
                : format(selectedDate, "d MMM yyyy")}
            </button>
            {/* Time rides in the same row: it answers the same question and,
                prefilled with now, is the least-edited field in the form. */}
            <button
              type="button"
              onClick={() => {
                setShowTime((v) => !v);
                setShowCalendar(false);
              }}
              aria-expanded={showTime}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm transition-colors",
                showTime
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              <ClockIcon className="size-4" />
              {timeLabel}
            </button>
          </div>
          {showTime && (
            <Input
              ref={timeInputRef}
              id="time"
              aria-label="Time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              required
            />
          )}
          {showCalendar && (
            // Capped, not stretched and not shrunk. Day cells are
            // aspect-square, so full width made each day a seventh of the
            // sheet wide and just as tall, over 700px of calendar with the
            // last week clipped off. Natural size went the other way and left
            // a 252px grid adrift in a full-width box. A ceiling gives ~50px
            // days: a comfortable tap target at a calendar's usual shape.
            <div className="flex justify-center overflow-hidden rounded-field border border-border bg-background p-1">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(d) => {
                  // Single mode deselects when the selected day is tapped
                  // again, handing back undefined. Tapping the day you already
                  // chose is a confirmation, not a clear: keep the date and
                  // close either way.
                  if (d) setSelectedDate(d);
                  setShowCalendar(false);
                }}
                disabled={{ after: new Date() }}
                className="w-full max-w-[22rem]"
              />
            </div>
          )}
        </div>

        {/* Account */}
        <div>
          <Label className="mb-2 block">
            {txType === "transfer" ? "From account" : "Account"}
          </Label>
          {loadingAccounts ? (
            <PillSkeletons widths={["w-20", "w-24", "w-20"]} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {pickableAccounts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setAccountId(a.id);
                    queueReveal(
                      txType === "transfer" ? toAccountRef : categoryRef,
                    );
                  }}
                  className={cn(
                    "px-3 py-2 rounded-full text-sm border transition-colors",
                    accountId === a.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {a.name}
                </button>
              ))}
            </div>
          )}
          {accountId && renderBalanceHint(accountId, "source")}
        </div>

        {/* To Account (Transfer only) */}
        {txType === "transfer" && (
          <div ref={toAccountRef} className="scroll-mt-4">
            <Label className="mb-2 block">To account</Label>
            <div className="flex flex-wrap gap-2">
              {pickableAccounts
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setToAccountId(a.id)}
                    className={cn(
                      "px-3 py-2 rounded-full text-sm border transition-colors",
                      toAccountId === a.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    {a.name}
                  </button>
                ))}
            </div>
            {toAccountId && renderBalanceHint(toAccountId, "dest")}
          </div>
        )}

        {/* Category (Expense only) */}
        {txType === "expense" && <CategoryDrillDown />}

        {/* Whose money (Expense only), the other half of "Held for others".
            The balance still moves; spending and budgets don't. Same Label +
            pills + hint shape as Source above, because it is the same kind of
            choice: one pill on its own read as a selection missing its
            siblings. */}
        {txType === "expense" && (
          <div className="space-y-2">
            <Label>Whose money?</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: "mine", label: "Mine" },
                  { value: "others", label: "Someone else's" },
                  { value: "both", label: "Both" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setWhose(opt.value)}
                  className={cn(
                    "px-3 py-2 rounded-full text-sm border transition-colors",
                    whose === opt.value
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {/* One payment, part yours and part theirs: say how much was
                theirs and the rest is yours. */}
            {whose === "both" && (
              <div className="space-y-2 pt-2">
                <Label htmlFor="othersPart">
                  Someone else&apos;s part (RM)
                </Label>
                <Input
                  id="othersPart"
                  type="number"
                  inputMode="decimal"
                  placeholder="0.00"
                  min="0.01"
                  step="0.01"
                  value={othersPart}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (isAmountInput(val)) setOthersPart(val);
                  }}
                />
              </div>
            )}
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              {whose !== "mine" && (
                <InfoIcon className="size-3.5 shrink-0 mt-px" />
              )}
              <span>
                {whose === "others"
                  ? "Bought with money you're holding for someone else. Excluded from your spending and budgets."
                  : whose === "both"
                    ? Number.isFinite(ownAmount) && ownAmount > 0
                      ? `Your part is ${formatMoney(ownAmount)}, and only that counts in your spending and budgets. The rest comes out of money you're holding for someone else.`
                      : "Paid partly with money you're holding for someone else. Only your part counts in your spending and budgets."
                    : "Counts towards your spending and budgets."}
              </span>
            </p>
          </div>
        )}

        {/* Note */}
        <div ref={noteRef} className="space-y-2 scroll-mt-4">
          <Label htmlFor="note">Note (optional)</Label>
          <Textarea
            id="note"
            placeholder="Add a note..."
            rows={3}
            // Scrolled into view clear of the sticky Save bar below it, not
            // under it.
            className="scroll-mb-24"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {/* Only once everything else would save: then the picked item is
              final, and what is offered is that item's, not whatever was
              picked half way. */}
          {noteOptions.length > 0 && validate() === null && (
            <div className="flex flex-wrap gap-2">
              {noteOptions.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setNote(n)}
                  className="max-w-full truncate rounded-full border border-border bg-background px-3 py-2 text-sm transition-colors hover:bg-muted"
                >
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          ref={submitBarRef}
          className={cn(
            embedded &&
              "sticky bottom-0 -mx-4 border-t bg-popover px-4 pt-4 pb-4",
          )}
        >
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting
              ? "Saving..."
              : isEdit
                ? "Save changes"
                : "Add transaction"}
          </Button>
        </div>
      </form>

      <TransactionConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        mode={isEdit ? "edit" : "add"}
        summary={confirmSummary}
        impacts={frozenImpacts}
        budget={frozenBudget}
        onConfirm={doSave}
        submitting={submitting}
      />
    </div>
  );
}
