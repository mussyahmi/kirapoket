"use client";

import { Suspense, useState, useMemo, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { format, parseISO, addMonths } from "date-fns";
import { toast } from "sonner";
import {
  PlusIcon,
  TrashIcon,
  CheckIcon,
  RotateCcwIcon,
  PencilIcon,
  ChevronDownIcon,
  BanknoteIcon,
  HandCoinsIcon,
  MoreHorizontalIcon,
  ReceiptIcon,
} from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RowSkeleton, LoadError } from "@/components/common/Skeletons";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Debt } from "@/lib/types";
import { amountDueNow } from "@/lib/dueDates";

type Direction = "i_owe" | "they_owe";

interface DebtForm {
  personName: string;
  amount: string;
  note: string;
  direction: Direction;
  date: string;
  dueDate: string;
  installmentAmount: string;
  accountId: string;
}

const DEFAULT_FORM: DebtForm = {
  personName: "",
  amount: "",
  note: "",
  direction: "i_owe",
  date: format(new Date(), "yyyy-MM-dd"),
  dueDate: "",
  installmentAmount: "",
  accountId: "",
};

/**
 * Payments left on an instalment debt, derived from what is still owing so it
 * can never disagree with the balance. RM2,121 at RM707 a month reads 3.
 */
const paymentsLeft = (debt: Debt) =>
  debt.installmentAmount && debt.installmentAmount > 0
    ? Math.ceil(debt.amount / debt.installmentAmount - 0.005)
    : null;

const fmt = (n: number) =>
  new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
  }).format(n);

const today = format(new Date(), "yyyy-MM-dd");

interface DebtCardProps {
  debt: Debt;
  hidePersonName?: boolean;
  flat?: boolean;
  onSettle?: (debt: Debt) => void;
  onEdit?: (debt: Debt) => void;
  onDelete?: (debt: Debt) => void;
  onPay?: (debt: Debt) => void;
  onCollect?: (debt: Debt) => void;
  onRecord?: (debt: Debt) => void;
}

function DebtCard({
  debt,
  hidePersonName,
  flat,
  onSettle,
  onEdit,
  onDelete,
  onPay,
  onCollect,
  onRecord,
}: DebtCardProps) {
  const isOverdue = !debt.settled && debt.dueDate && debt.dueDate < today;
  const hasOriginal =
    debt.originalAmount != null && debt.originalAmount !== debt.amount;
  return (
    <div
      className={cn(
        "flex items-start gap-3 p-3",
        flat ? "" : "rounded-xl border",
        debt.settled
          ? flat
            ? "opacity-60"
            : "border-border bg-muted/30 opacity-60"
          : flat
            ? ""
            : "border-border bg-card",
      )}
    >
      <div
        className={cn(
          "shrink-0 mt-0.5 size-2.5 rounded-full",
          debt.direction === "i_owe" ? "bg-danger" : "bg-success",
        )}
      />
      <div className="flex-1 min-w-0 space-y-0.5">
        <div className="flex items-center gap-2">
          {!hidePersonName && (
            <span className="text-sm font-semibold truncate">
              {debt.personName}
            </span>
          )}
          <span
            className={cn(
              "text-xs px-2 py-0.5 rounded-full font-medium shrink-0",
              debt.direction === "i_owe"
                ? "bg-danger-soft text-danger-strong"
                : "bg-success-soft text-success-strong",
            )}
          >
            {debt.direction === "i_owe" ? "I owe" : "Owes me"}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <p
            className={cn(
              "text-base font-bold tabular-nums",
              debt.direction === "i_owe" ? "text-danger" : "text-success",
            )}
          >
            {fmt(debt.amount)}
          </p>
          {hasOriginal && (
            <span className="text-xs text-muted-foreground tabular-nums line-through">
              {fmt(debt.originalAmount!)}
            </span>
          )}
        </div>
        {debt.note && (
          <p className="text-xs text-muted-foreground">{debt.note}</p>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">
            {format(parseISO(debt.date), "d MMM yyyy")}
          </span>
          {debt.dueDate && (
            <span
              className={cn(
                "text-xs",
                isOverdue ? "text-danger font-medium" : "text-muted-foreground",
              )}
            >
              {isOverdue ? "Overdue · " : "Due · "}
              {format(parseISO(debt.dueDate), "d MMM yyyy")}
            </span>
          )}
          {/* Derived from the balance, never counted down separately. */}
          {!debt.settled && paymentsLeft(debt) !== null && (
            <span className="text-xs text-muted-foreground">
              {fmt(debt.installmentAmount!)}/month · {paymentsLeft(debt)} left
            </span>
          )}
          {debt.settled && debt.settledDate && (
            <span className="text-xs text-muted-foreground">
              Settled · {format(parseISO(debt.settledDate), "d MMM yyyy")}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {!debt.settled && debt.direction === "i_owe" && onPay && (
          <button
            type="button"
            onClick={() => onPay(debt)}
            className="size-7 pointer-coarse:size-10 rounded-lg flex items-center justify-center text-danger hover:bg-danger-soft transition-colors"
            title="Make payment"
          >
            <BanknoteIcon className="size-3.5" />
          </button>
        )}
        {!debt.settled && debt.direction === "they_owe" && onCollect && (
          <button
            type="button"
            onClick={() => onCollect(debt)}
            className="size-7 pointer-coarse:size-10 rounded-lg flex items-center justify-center text-success hover:bg-success-soft transition-colors"
            title="Collect payment"
          >
            <HandCoinsIcon className="size-3.5" />
          </button>
        )}
        {onSettle && (
          <button
            type="button"
            onClick={() => onSettle(debt)}
            className={cn(
              "size-7 pointer-coarse:size-10 rounded-lg flex items-center justify-center transition-colors",
              debt.settled
                ? "text-muted-foreground hover:bg-muted"
                : "text-success hover:bg-success-soft",
            )}
            title={debt.settled ? "Mark unsettled" : "Mark settled"}
          >
            {debt.settled ? (
              <RotateCcwIcon className="size-3.5" />
            ) : (
              <CheckIcon className="size-3.5" />
            )}
          </button>
        )}
        {(onEdit || onDelete || onRecord) && (
          <DropdownMenu>
            <DropdownMenuTrigger className="size-7 pointer-coarse:size-10 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors">
              <MoreHorizontalIcon className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {onEdit && (
                <DropdownMenuItem onClick={() => onEdit(debt)}>
                  <PencilIcon className="size-3.5 mr-2" /> Edit
                </DropdownMenuItem>
              )}
              {onRecord && !debt.transactionLinked && (
                <DropdownMenuItem onClick={() => onRecord(debt)}>
                  <ReceiptIcon className="size-3.5 mr-2" /> Record transaction
                </DropdownMenuItem>
              )}
              {onDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => onDelete(debt)}
                  >
                    <TrashIcon className="size-3.5 mr-2" /> Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

interface DebtGroupCardProps {
  group: { key: string; displayName: string; debts: Debt[] };
  expandedGroups: Set<string>;
  onToggle: (key: string) => void;
  onSettle?: (debt: Debt) => void;
  onEdit?: (debt: Debt) => void;
  onDelete?: (debt: Debt) => void;
  onPay?: (debt: Debt) => void;
  onCollect?: (debt: Debt) => void;
  onRecord?: (debt: Debt) => void;
  onPayAll?: (debts: Debt[]) => void;
}

function DebtGroupCard({
  group,
  expandedGroups,
  onToggle,
  onSettle,
  onEdit,
  onDelete,
  onPay,
  onCollect,
  onRecord,
  onPayAll,
}: DebtGroupCardProps) {
  const isExpanded = expandedGroups.has(group.key);
  const sumAmount = (d: Debt) =>
    d.settled ? (d.originalAmount ?? d.amount) : d.amount;
  const iOweTotal = group.debts
    .filter((d) => d.direction === "i_owe")
    .reduce((s, d) => s + sumAmount(d), 0);
  const theyOweTotal = group.debts
    .filter((d) => d.direction === "they_owe")
    .reduce((s, d) => s + sumAmount(d), 0);
  const allIOwe = iOweTotal > 0 && theyOweTotal === 0;
  const allTheyOwe = theyOweTotal > 0 && iOweTotal === 0;
  const allSettled = group.debts.every((d) => d.settled);
  const unsettledIOwe = group.debts.filter(
    (d) => !d.settled && d.direction === "i_owe",
  );
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card overflow-hidden",
        allSettled && "opacity-60",
      )}
    >
      <button
        type="button"
        onClick={() => onToggle(group.key)}
        className="w-full flex items-center gap-3 p-3 text-left hover:bg-muted/50 transition-colors"
      >
        <div
          className={cn(
            "shrink-0 mt-0.5 size-2.5 rounded-full",
            allIOwe ? "bg-danger" : allTheyOwe ? "bg-success" : "bg-yellow-400",
          )}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{group.displayName}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium shrink-0">
              {group.debts.length} entries
            </span>
          </div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {theyOweTotal > 0 && (
              <span className="text-sm font-semibold text-success tabular-nums">
                {fmt(theyOweTotal)}
              </span>
            )}
            {iOweTotal > 0 && (
              <span className="text-sm font-semibold text-danger tabular-nums">
                {fmt(iOweTotal)}
              </span>
            )}
          </div>
        </div>
        <ChevronDownIcon
          className={cn(
            "size-4 text-muted-foreground shrink-0 transition-transform duration-200",
            isExpanded && "rotate-180",
          )}
        />
      </button>

      {/* Settling four small debts to one person meant four payments and four
          transactions, when the money left the account once. Only inside the
          expanded group: a collapsed row is a summary, and an action bar
          under it offers to pay something you cannot currently see. */}
      {isExpanded && (
        <div className="border-t border-border divide-y divide-border">
          {group.debts.map((d) => (
            <div key={d.id}>
              <DebtCard
                debt={d}
                hidePersonName
                flat
                onSettle={onSettle}
                onEdit={onEdit}
                onDelete={onDelete}
                onPay={onPay}
                onCollect={onCollect}
                onRecord={onRecord}
              />
            </div>
          ))}
          {onPayAll && allIOwe && unsettledIOwe.length > 1 && (
            <div className="flex justify-end p-3">
              <button
                type="button"
                onClick={() => onPayAll(unsettledIOwe)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
              >
                Pay all {fmt(iOweTotal)}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DebtsPage() {
  const {
    debts,
    loadingDebts,
    createDebt,
    editDebt,
    removeDebt,
    activeAccounts,
    createTransaction,
    categories,
    createCategory,
    isViewingPartner,
    isImpersonating,
    loadError,
    refreshDebts,
  } = useApp();
  const isReadOnly = isViewingPartner || isImpersonating;
  const searchParams = useSearchParams();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Debt | null>(null);
  const [form, setForm] = useState<DebtForm>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Debt | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const [settledVisible, setSettledVisible] = useState(5);
  const SETTLED_PAGE = 5;
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // Pay / Collect dialog
  const [payTarget, setPayTarget] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState("");
  // Several of one person's debts, cleared by a single payment.
  const [payAllTarget, setPayAllTarget] = useState<Debt[] | null>(null);
  const [payAccountId, setPayAccountId] = useState("");
  const [paying, setPaying] = useState(false);

  // Record transaction dialog
  const [recordTarget, setRecordTarget] = useState<Debt | null>(null);
  const [recordAccountId, setRecordAccountId] = useState("");
  const [recording, setRecording] = useState(false);

  // Unique person names from all debts — shown as quick-select chips in the form
  const knownPersons = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const d of debts) {
      const key = d.personName.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        names.push(d.personName.trim());
      }
    }
    return names.sort((a, b) => a.localeCompare(b));
  }, [debts]);

  const unsettled = useMemo(
    () =>
      debts
        .filter((d) => !d.settled)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [debts],
  );
  const settled = useMemo(
    () =>
      debts
        .filter((d) => d.settled)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [debts],
  );

  const unsettledGroups = useMemo(() => {
    const map = new Map<string, Debt[]>();
    for (const d of unsettled) {
      const key = d.personName.trim().toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    }
    return Array.from(map.entries())
      .map(([key, groupDebts]) => ({
        key,
        displayName: groupDebts[0].personName,
        debts: groupDebts.sort((a, b) => b.date.localeCompare(a.date)),
        latestDate: groupDebts[0].date,
      }))
      .sort((a, b) => b.latestDate.localeCompare(a.latestDate));
  }, [unsettled]);

  const settledGroups = useMemo(() => {
    const map = new Map<string, Debt[]>();
    for (const d of settled) {
      const key = `settled-${d.personName.trim().toLowerCase()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    }
    return Array.from(map.entries())
      .map(([key, groupDebts]) => {
        const sortedByDate = groupDebts.sort((a, b) =>
          b.date.localeCompare(a.date),
        );
        const latestSettledDate = groupDebts
          .map((d) => d.settledDate ?? d.date)
          .sort((a, b) => b.localeCompare(a))[0];
        return {
          key,
          displayName: sortedByDate[0].personName,
          debts: sortedByDate,
          latestDate: latestSettledDate,
        };
      })
      .sort((a, b) => b.latestDate.localeCompare(a.latestDate));
  }, [settled]);

  const totalIOwe = useMemo(
    () =>
      unsettled
        .filter((d) => d.direction === "i_owe")
        .reduce((s, d) => s + d.amount, 0),
    [unsettled],
  );
  const totalOwedToMe = useMemo(
    () =>
      unsettled
        .filter((d) => d.direction === "they_owe")
        .reduce((s, d) => s + d.amount, 0),
    [unsettled],
  );

  const openCreate = () => {
    setEditTarget(null);
    setForm(DEFAULT_FORM);
    setDialogOpen(true);
  };

  const openEdit = (debt: Debt) => {
    setEditTarget(debt);
    setForm({
      personName: debt.personName,
      amount: String(debt.amount),
      note: debt.note ?? "",
      direction: debt.direction,
      date: debt.date,
      dueDate: debt.dueDate ?? "",
      installmentAmount:
        debt.installmentAmount !== undefined
          ? String(debt.installmentAmount)
          : "",
      accountId: debt.accountId ?? "",
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.personName.trim()) {
      toast.error("Person name is required.");
      return;
    }
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount < 0 || (!editTarget && amount <= 0)) {
      toast.error("Enter a valid amount.");
      return;
    }

    const instalment = form.installmentAmount.trim()
      ? parseFloat(form.installmentAmount)
      : undefined;
    if (
      form.installmentAmount.trim() &&
      (isNaN(instalment!) || instalment! <= 0)
    ) {
      toast.error("Enter a valid monthly instalment.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        personName: form.personName.trim(),
        amount,
        originalAmount: editTarget?.originalAmount ?? amount,
        note: form.note.trim() || undefined,
        direction: form.direction,
        date: form.date,
        dueDate: form.dueDate || undefined,
        installmentAmount: instalment,
        accountId: form.accountId || undefined,
        settled: editTarget?.settled ?? false,
        settledDate: editTarget?.settledDate,
      };
      if (editTarget) {
        await editDebt(editTarget.id, payload);
        toast.success("Debt updated.");
      } else {
        const newDebt = await createDebt(payload);
        // Optionally create a linked transaction if an account was selected
        if (form.accountId) {
          const personName = form.personName.trim();
          const txNote = form.note.trim() || undefined;
          if (form.direction === "i_owe") {
            // Borrowed money — goes INTO the account as income
            await createTransaction({
              type: "income",
              amount,
              date: form.date,
              time: format(new Date(), "HH:mm"),
              accountId: form.accountId,
              note: txNote,
            });
          } else {
            // Lent money — goes OUT OF the account as expense
            // Auto-find or create person as L3 under"Money Lent" (Savings)
            let categoryId: string | undefined;
            const moneyLentL2 = categories.find(
              (c) => c.level === 2 && c.name === "Money Lent",
            );
            if (moneyLentL2) {
              let personItem = categories.find(
                (c) =>
                  c.level === 3 &&
                  c.parentId === moneyLentL2.id &&
                  c.name === personName,
              );
              if (!personItem) {
                personItem = await createCategory({
                  name: personName,
                  level: 3,
                  parentId: moneyLentL2.id,
                  type: "savings",
                  sortOrder: 99,
                });
              }
              categoryId = personItem.id;
            }
            await createTransaction({
              type: "expense",
              amount,
              date: form.date,
              time: format(new Date(), "HH:mm"),
              accountId: form.accountId,
              categoryId,
              note: txNote,
            });
          }
          await editDebt(newDebt.id, { transactionLinked: true });
        }
        toast.success("Debt added.");
      }
      setDialogOpen(false);
    } catch {
      toast.error("Couldn't save the debt. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSettle = async (debt: Debt) => {
    try {
      if (debt.settled) {
        await editDebt(debt.id, { settled: false, settledDate: undefined });
        toast.success("Marked as unsettled.");
      } else {
        await editDebt(debt.id, {
          settled: true,
          settledDate: format(new Date(), "yyyy-MM-dd"),
        });
        toast.success("Marked as settled.");
      }
    } catch {
      toast.error(
        "Couldn't update the debt. Nothing was changed. Check your connection and try again.",
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeDebt(deleteTarget.id);
      toast.success("Debt deleted.");
    } catch {
      toast.error(
        "Couldn't delete the debt. Nothing was deleted. Check your connection and try again.",
      );
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleToggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openPayAll = (ds: Debt[]) => {
    setPayAllTarget(ds);
    setPayAccountId(ds.find((d) => d.accountId)?.accountId ?? "");
  };

  /**
   * One transaction, every debt in the group settled. The money left the
   * account once, so recording it four times would overstate spending and
   * put four rows in the ledger for a single transfer.
   */
  const handlePayAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payAllTarget || payAllTarget.length === 0) return;
    if (!payAccountId) {
      toast.error("Please select an account.");
      return;
    }
    const total = parseFloat(
      payAllTarget.reduce((s, d) => s + d.amount, 0).toFixed(2),
    );
    const personName = payAllTarget[0].personName;

    setPaying(true);
    try {
      let categoryId: string | undefined;
      const debtRepaymentL2 = categories.find(
        (c) => c.level === 2 && c.name === "Debt Repayment",
      );
      if (debtRepaymentL2) {
        let personItem = categories.find(
          (c) =>
            c.level === 3 &&
            c.parentId === debtRepaymentL2.id &&
            c.name === personName,
        );
        if (!personItem) {
          personItem = await createCategory({
            name: personName,
            level: 3,
            parentId: debtRepaymentL2.id,
            type: "needs",
            sortOrder: 99,
          });
        }
        categoryId = personItem.id;
      }

      await createTransaction({
        type: "expense",
        amount: total,
        date: format(new Date(), "yyyy-MM-dd"),
        time: format(new Date(), "HH:mm"),
        accountId: payAccountId,
        categoryId,
        note: `Paid ${personName} for ${payAllTarget.length} items`,
        settledDebtIds: payAllTarget.map((d) => d.id),
      });

      const settledDate = format(new Date(), "yyyy-MM-dd");
      for (const d of payAllTarget) {
        await editDebt(d.id, { amount: 0, settled: true, settledDate });
      }
      toast.success(`Paid ${fmt(total)} to ${personName}. All settled.`);
      setPayAllTarget(null);
    } catch {
      toast.error(
        "Couldn't record the payment. Check your connection and try again.",
      );
    } finally {
      setPaying(false);
    }
  };

  const openPay = (debt: Debt) => {
    setPayTarget(debt);
    // On an instalment debt the usual payment is one instalment, not the
    // whole balance. Capped at what is left, so the final payment defaults
    // to the remainder rather than overshooting.
    setPayAmount(String(amountDueNow(debt)));
    setPayAccountId(debt.accountId ?? "");
  };

  /**
   * ?pay=<id[,id...]> from the due-before-payday card: open the pay flow for
   * exactly what that row stood for. One id opens Pay, several open Pay all,
   * matching the row's own grouping. Ids that are gone or already settled are
   * dropped, so a stale link lands on the list rather than a wrong dialog.
   *
   * Fires once per arrival. The ref, not a piece of state, because the aim is
   * to not reopen a dialog the user has just closed.
   */
  const payParamHandled = useRef(false);
  useEffect(() => {
    if (payParamHandled.current || loadingDebts || isReadOnly) return;
    const param = searchParams.get("pay");
    if (!param) return;
    payParamHandled.current = true;
    const wanted = param.split(",").filter(Boolean);
    const found = wanted
      .map((id) => debts.find((d) => d.id === id))
      .filter((d): d is Debt => !!d && !d.settled);
    if (found.length === 1) openPay(found[0]);
    else if (found.length > 1) openPayAll(found);
  }, [searchParams, debts, loadingDebts, isReadOnly]);

  const handlePayOrCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = parseFloat(payAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Enter a valid amount.");
      return;
    }
    if (amt > payTarget.amount) {
      toast.error(
        `Can't be more than the ${fmt(payTarget.amount)} left.`,
      );
      return;
    }
    if (!payAccountId) {
      toast.error("Please select an account.");
      return;
    }

    setPaying(true);
    try {
      const isIOwe = payTarget.direction === "i_owe";

      // Auto-categorize: Pay (I Owe) → Debt Repayment > person
      let categoryId: string | undefined;
      if (isIOwe) {
        const debtRepaymentL2 = categories.find(
          (c) => c.level === 2 && c.name === "Debt Repayment",
        );
        if (debtRepaymentL2) {
          let personItem = categories.find(
            (c) =>
              c.level === 3 &&
              c.parentId === debtRepaymentL2.id &&
              c.name === payTarget.personName,
          );
          if (!personItem) {
            personItem = await createCategory({
              name: payTarget.personName,
              level: 3,
              parentId: debtRepaymentL2.id,
              type: "needs",
              sortOrder: 99,
            });
          }
          categoryId = personItem.id;
        }
      }

      // Create transaction for this payment
      await createTransaction({
        type: isIOwe ? "expense" : "income",
        amount: amt,
        date: format(new Date(), "yyyy-MM-dd"),
        time: format(new Date(), "HH:mm"),
        accountId: payAccountId,
        categoryId,
        note:
          payTarget.note ||
          (isIOwe
            ? `Payment to ${payTarget.personName}`
            : `Received from ${payTarget.personName}`),
      });

      // Reduce debt amount
      const remaining = parseFloat((payTarget.amount - amt).toFixed(2));
      if (remaining <= 0) {
        await editDebt(payTarget.id, {
          amount: 0,
          settled: true,
          settledDate: format(new Date(), "yyyy-MM-dd"),
        });
        toast.success(
          isIOwe
            ? "Fully paid. Debt settled."
            : "Fully collected. Debt settled.",
        );
      } else {
        // An instalment debt's due date is the NEXT payment, so it moves on
        // once this one is made. Without this it would sit in the past and
        // read as permanently overdue from the first payment onwards.
        const rolledDueDate =
          payTarget.installmentAmount && payTarget.dueDate
            ? format(addMonths(parseISO(payTarget.dueDate), 1), "yyyy-MM-dd")
            : undefined;
        await editDebt(payTarget.id, {
          amount: remaining,
          ...(rolledDueDate ? { dueDate: rolledDueDate } : {}),
        });
        const left = payTarget.installmentAmount
          ? Math.ceil(remaining / payTarget.installmentAmount - 0.005)
          : null;
        toast.success(
          isIOwe
            ? `Payment recorded. ${fmt(remaining)} left to pay${left ? ` (${left} to go)` : ""}.`
            : `Receipt recorded. ${fmt(remaining)} left to collect.`,
        );
      }
      setPayTarget(null);
    } catch {
      toast.error(
        "Couldn't record the payment. Check your connection and try again.",
      );
    } finally {
      setPaying(false);
    }
  };

  const isIOweDialog = payTarget?.direction === "i_owe";

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordTarget || !recordAccountId) {
      toast.error("Please select an account.");
      return;
    }
    setRecording(true);
    try {
      const isIOwe = recordTarget.direction === "i_owe";
      const amt = recordTarget.originalAmount ?? recordTarget.amount;
      const personName = recordTarget.personName;

      let categoryId: string | undefined;
      if (!isIOwe) {
        const moneyLentL2 = categories.find(
          (c) => c.level === 2 && c.name === "Money Lent",
        );
        if (moneyLentL2) {
          let personItem = categories.find(
            (c) =>
              c.level === 3 &&
              c.parentId === moneyLentL2.id &&
              c.name === personName,
          );
          if (!personItem) {
            personItem = await createCategory({
              name: personName,
              level: 3,
              parentId: moneyLentL2.id,
              type: "savings",
              sortOrder: 99,
            });
          }
          categoryId = personItem.id;
        }
      }

      await createTransaction({
        type: isIOwe ? "income" : "expense",
        amount: amt,
        date: recordTarget.date,
        time: format(new Date(), "HH:mm"),
        accountId: recordAccountId,
        categoryId,
        note: recordTarget.note,
      });
      await editDebt(recordTarget.id, { transactionLinked: true });
      toast.success("Transaction recorded.");
      setRecordTarget(null);
    } catch {
      toast.error(
        "Couldn't record the transaction. Check your connection and try again.",
      );
    } finally {
      setRecording(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-content mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="hidden text-xl font-semibold md:block">Debts</h1>
        {!isReadOnly && (
          <Button size="sm" onClick={openCreate} className="ml-auto gap-2">
            <PlusIcon /> Add
          </Button>
        )}
      </div>

      {/* Summary */}
      {!loadingDebts && unsettled.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-border bg-card p-3 space-y-0.5">
            <p className="text-xs text-muted-foreground">You owe</p>
            <p className="text-lg font-bold text-danger tabular-nums">
              {fmt(totalIOwe)}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3 space-y-0.5">
            <p className="text-xs text-muted-foreground">Owed to you</p>
            <p className="text-lg font-bold text-success tabular-nums">
              {fmt(totalOwedToMe)}
            </p>
          </div>
        </div>
      )}

      {/* Unsettled list */}
      {loadingDebts ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <RowSkeleton key={i} />
          ))}
        </div>
      ) : loadError.debts ? (
        <LoadError what="debts" onRetry={refreshDebts} />
      ) : unsettled.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-primary/10">
            <HandCoinsIcon className="size-7 text-primary" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold">
              {settled.length > 0 ? "All settled up" : "No debts tracked"}
            </p>
            <p className="mx-auto max-w-[32ch] text-sm text-muted-foreground">
              Keep track of money you owe and money owed to you, with Pay and
              Collect flows for each.
            </p>
          </div>
          {!isReadOnly && (
            <Button className="gap-2" onClick={openCreate}>
              <PlusIcon /> Add a debt
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {unsettledGroups.map((g) =>
            g.debts.length === 1 ? (
              <DebtCard
                key={g.debts[0].id}
                debt={g.debts[0]}
                onSettle={isReadOnly ? undefined : handleSettle}
                onEdit={isReadOnly ? undefined : openEdit}
                onDelete={isReadOnly ? undefined : setDeleteTarget}
                onPay={isReadOnly ? undefined : openPay}
                onCollect={isReadOnly ? undefined : openPay}
                onRecord={
                  isReadOnly
                    ? undefined
                    : (d) => {
                        setRecordTarget(d);
                        setRecordAccountId(d.accountId ?? "");
                      }
                }
              />
            ) : (
              <DebtGroupCard
                key={g.key}
                group={g}
                expandedGroups={expandedGroups}
                onToggle={handleToggleGroup}
                onSettle={isReadOnly ? undefined : handleSettle}
                onEdit={isReadOnly ? undefined : openEdit}
                onDelete={isReadOnly ? undefined : setDeleteTarget}
                onPay={isReadOnly ? undefined : openPay}
                onCollect={isReadOnly ? undefined : openPay}
                onPayAll={isReadOnly ? undefined : openPayAll}
                onRecord={
                  isReadOnly
                    ? undefined
                    : (d) => {
                        setRecordTarget(d);
                        setRecordAccountId(d.accountId ?? "");
                      }
                }
              />
            ),
          )}
        </div>
      )}

      {/* Settled section */}
      {settled.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setShowSettled((v) => !v);
              setSettledVisible(SETTLED_PAGE);
            }}
            className="tap-target inline-flex items-center text-xs text-muted-foreground link-underline"
          >
            {showSettled ? "Hide" : "Show"} settled ({settled.length})
          </button>
          {showSettled && (
            <div className="space-y-2">
              {settledGroups
                .slice(0, settledVisible)
                .map((g) =>
                  g.debts.length === 1 ? (
                    <DebtCard
                      key={g.debts[0].id}
                      debt={g.debts[0]}
                      onSettle={isReadOnly ? undefined : handleSettle}
                      onEdit={isReadOnly ? undefined : openEdit}
                      onDelete={isReadOnly ? undefined : setDeleteTarget}
                    />
                  ) : (
                    <DebtGroupCard
                      key={g.key}
                      group={g}
                      expandedGroups={expandedGroups}
                      onToggle={handleToggleGroup}
                      onSettle={isReadOnly ? undefined : handleSettle}
                      onEdit={isReadOnly ? undefined : openEdit}
                      onDelete={isReadOnly ? undefined : setDeleteTarget}
                    />
                  ),
                )}
              {settledVisible < settledGroups.length && (
                <button
                  type="button"
                  onClick={() => setSettledVisible((v) => v + SETTLED_PAGE)}
                  className="tap-target inline-flex items-center text-xs text-muted-foreground link-underline"
                >
                  Load more ({settledGroups.length - settledVisible}{" "}
                  {settledGroups.length - settledVisible === 1
                    ? "person"
                    : "people"}{" "}
                  remaining)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editTarget ? "Edit debt" : "Add debt"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            {/* Direction toggle */}
            <div className="flex rounded-lg border border-border overflow-hidden">
              {(
                [
                  ["i_owe", "I owe"],
                  ["they_owe", "They owe me"],
                ] as [Direction, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, direction: val }))}
                  className={cn(
                    "flex-1 py-2 text-sm font-medium transition-colors",
                    form.direction === val
                      ? val === "i_owe"
                        ? "bg-danger text-white"
                        : "bg-success text-white"
                      : "bg-background text-muted-foreground hover:bg-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="debt-person">Person</Label>
              <Input
                id="debt-person"
                placeholder="e.g. Ahmad, Mak Long"
                value={form.personName}
                onChange={(e) =>
                  setForm((f) => ({ ...f, personName: e.target.value }))
                }
                required
              />
              {knownPersons.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {knownPersons.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({ ...f, personName: name }))
                      }
                      className={cn(
                        "px-3 py-1 rounded-full text-xs border transition-colors",
                        form.personName === name
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted text-muted-foreground hover:bg-accent",
                      )}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="debt-amount">Amount (RM)</Label>
              <Input
                id="debt-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={editTarget ? "0" : "0.01"}
                placeholder="0.00"
                value={form.amount}
                onChange={(e) =>
                  setForm((f) => ({ ...f, amount: e.target.value }))
                }
                required
              />
              {editTarget &&
                editTarget.originalAmount != null &&
                editTarget.originalAmount !== editTarget.amount && (
                  <p className="text-xs text-muted-foreground">
                    Editing the remaining balance. Original amount was{" "}
                    {fmt(editTarget.originalAmount)}.
                  </p>
                )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="space-y-2">
                <Label htmlFor="debt-date">Date</Label>
                <Input
                  id="debt-date"
                  type="date"
                  value={form.date}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, date: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="debt-due">Due date (optional)</Label>
                <div className="relative">
                  <Input
                    id="debt-due"
                    type="date"
                    value={form.dueDate}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, dueDate: e.target.value }))
                    }
                    className={!form.dueDate ? "text-transparent" : ""}
                  />
                  {!form.dueDate && (
                    <span className="pointer-events-none absolute inset-0 flex items-center px-3 text-sm text-muted-foreground">
                      Select date
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Instalments. Only meaningful on money you owe, and only with a
                due date to roll forward from. */}
            {form.direction === "i_owe" && (
              <div className="space-y-2">
                <Label htmlFor="debt-instalment">
                  Monthly instalment (optional)
                </Label>
                <Input
                  id="debt-instalment"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={form.installmentAmount}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      installmentAmount: e.target.value,
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  For a debt repaid in fixed monthly amounts. KiraPoket counts
                  the payments left and moves the due date on each time you pay.
                </p>
              </div>
            )}

            {/* Account linkage, only on create, not edit */}
            {!editTarget && activeAccounts.length > 0 && (
              <div className="space-y-2">
                <Label>
                  {form.direction === "i_owe"
                    ? "Received into account (optional)"
                    : "Lent from account (optional)"}
                </Label>
                <p className="text-xs text-muted-foreground -mt-1">
                  {form.direction === "i_owe"
                    ? "Picks an account → records as income automatically"
                    : "Picks an account → records as expense automatically"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {activeAccounts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          accountId: f.accountId === a.id ? "" : a.id,
                        }))
                      }
                      className={cn(
                        "px-3 py-2 rounded-lg text-sm border transition-colors",
                        form.accountId === a.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-muted",
                      )}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="debt-note">Note (optional)</Label>
              <Input
                id="debt-note"
                placeholder="e.g. Dinner at Nando's"
                value={form.note}
                onChange={(e) =>
                  setForm((f) => ({ ...f, note: e.target.value }))
                }
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editTarget ? "Save" : "Add"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Pay / Collect Dialog */}
      {/* Pay all. A fixed total, because partial payment of one entry already
          has its own dialog; this one exists for the lump sum. */}
      <Dialog
        open={!!payAllTarget}
        onOpenChange={(open) => !open && setPayAllTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Pay {payAllTarget?.[0]?.personName} in full
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePayAll} className="space-y-4">
            <div className="rounded-lg bg-muted/50 px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Total
              </p>
              <p className="text-2xl font-bold tabular-nums">
                {fmt(
                  (payAllTarget ?? []).reduce((sum, d) => sum + d.amount, 0),
                )}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Settles {payAllTarget?.length} entries as one transaction.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="payall-account">Paid from</Label>
              <select
                id="payall-account"
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                required
              >
                <option value="">Select account</option>
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayAllTarget(null)}
                disabled={paying}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={paying || !payAccountId}>
                {paying ? "Paying..." : "Pay all"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!payTarget}
        onOpenChange={(open) => !open && setPayTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isIOweDialog
                ? `Pay ${payTarget?.personName}`
                : `Collect from ${payTarget?.personName}`}
            </DialogTitle>
          </DialogHeader>
          {payTarget && (
            <form onSubmit={handlePayOrCollect} className="space-y-4">
              <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm flex justify-between">
                <span className="text-muted-foreground">
                  {isIOweDialog ? "Left to pay" : "Left to collect"}
                </span>
                <span
                  className={cn(
                    "font-bold tabular-nums",
                    isIOweDialog ? "text-danger" : "text-success",
                  )}
                >
                  {fmt(payTarget.amount)}
                </span>
              </div>

              <div className="space-y-2">
                <Label htmlFor="pay-amount">
                  {isIOweDialog
                    ? "Amount to pay (RM)"
                    : "Amount received (RM)"}
                </Label>
                <Input
                  id="pay-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  max={payTarget.amount}
                  placeholder="0.00"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
                {payTarget.installmentAmount ? (
                  <p className="text-xs text-muted-foreground">
                    One instalment of {fmt(payTarget.installmentAmount)}.{" "}
                    {paymentsLeft(payTarget)} payment
                    {paymentsLeft(payTarget) === 1 ? "" : "s"} left, including
                    this one.
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label>
                  {isIOweDialog ? "Pay from account" : "Receive into account"}
                </Label>
                <div className="flex flex-wrap gap-2">
                  {activeAccounts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setPayAccountId(a.id)}
                      className={cn(
                        "px-3 py-2 rounded-lg text-sm border transition-colors",
                        payAccountId === a.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-muted",
                      )}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPayTarget(null)}
                  disabled={paying}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={paying}>
                  {paying
                    ? "Saving..."
                    : isIOweDialog
                      ? "Record payment"
                      : "Record receipt"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Record Transaction Dialog */}
      <Dialog
        open={!!recordTarget}
        onOpenChange={(open) => !open && setRecordTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record transaction</DialogTitle>
          </DialogHeader>
          {recordTarget && (
            <form onSubmit={handleRecord} className="space-y-4">
              <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Person</span>
                  <span className="font-medium">{recordTarget.personName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount</span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      recordTarget.direction === "i_owe"
                        ? "text-success"
                        : "text-danger",
                    )}
                  >
                    {fmt(recordTarget.originalAmount ?? recordTarget.amount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Type</span>
                  <span>
                    {recordTarget.direction === "i_owe"
                      ? "Income (borrowed)"
                      : "Expense (lent)"}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Account</Label>
                <div className="flex flex-wrap gap-2">
                  {activeAccounts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setRecordAccountId(a.id)}
                      className={cn(
                        "px-3 py-2 rounded-lg text-sm border transition-colors",
                        recordAccountId === a.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-muted",
                      )}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRecordTarget(null)}
                  disabled={recording}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={recording}>
                  {recording ? "Recording..." : "Record"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete debt</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Delete debt with <strong>{deleteTarget?.personName}</strong> for{" "}
            <strong>
              {deleteTarget
                ? fmt(deleteTarget.originalAmount ?? deleteTarget.amount)
                : ""}
            </strong>
            ?
            {deleteTarget &&
              deleteTarget.originalAmount != null &&
              deleteTarget.originalAmount !== deleteTarget.amount && (
                <span className="block text-xs mt-1">
                  {fmt(deleteTarget.amount)} left
                </span>
              )}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive-solid"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * useSearchParams needs a Suspense boundary for this page to prerender.
 * Reached with ?pay=<id[,id...]> from the home screen's due-before-payday
 * card.
 */
export default function DebtsPageWrapper() {
  return (
    <Suspense>
      <DebtsPage />
    </Suspense>
  );
}
