"use client";

import { saveFailed } from "@/lib/saveError";
import { useMemo, useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  format,
  differenceInDays,
  differenceInCalendarDays,
  startOfDay,
  parseISO,
  isToday,
  isYesterday,
} from "date-fns";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ArrowUpRightIcon,
  ArrowDownRightIcon,
  ArrowLeftRightIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CheckCircle2Icon,
  CircleIcon,
  BanknoteIcon,
  PencilIcon,
  CheckIcon,
  XIcon,
  WalletIcon,
  CalendarClockIcon,
  ChevronDownIcon,
  FileDownIcon,
  Loader2Icon,
} from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { dueThisCycle } from "@/lib/dueDates";
import { cycleFigures, summaryMoney } from "@/lib/cycleSummary";
import { dueBeforePayday } from "@/lib/dueBeforePayday";
import { spendingBreakdown } from "@/lib/spendingBreakdown";
import { budgetHeadline, budgetItems } from "@/lib/budgetHeadline";
import type { DeltaView } from "@/lib/cycleSummary";
import { accountsTotal } from "@/lib/balance";
import { txRowAmount, txRowSubtitle, txRowTitle } from "@/lib/txList";
import { toast } from "sonner";
import { deleteCycleStart } from "@/lib/firestore";
import {
  DEFAULT_SALARY_DAY,
  cycleReferenceDate,
  cycleStartKey,
  manualStartFor,
  nextCycleStartKey,
  previousCycleRange,
  salaryCycleRange,
} from "@/lib/cycle";
import { startChangeAction } from "@/lib/cycleStart";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  SummarySkeleton,
  CardListSkeleton,
} from "@/components/common/Skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import FeedbackPulse from "@/components/common/FeedbackPulse";
import ReferralPulse from "@/components/common/ReferralPulse";
import InstallNudge from "@/components/common/InstallNudge";
import PolicyNotice from "@/components/common/PolicyNotice";
import { CycleSummaryCard } from "@/components/dashboard/CycleSummaryCard";
import { cn } from "@/lib/utils";
import { l1Color, tint } from "@/lib/palette";
import { PRIVACY_EFFECTIVE } from "@/lib/policy";

const ACCOUNTS_COLLAPSE = 4;
// Higher than the accounts cap: on payday every bill falls due at once, and a
// list cut to four would hide most of what is owed on the one morning it is
// all owed.
const DUE_COLLAPSE = 5;

// Module scope, not inside the component: it closes over nothing, and as a
// `const` in the body it was unreachable from the memos that run before it.
// The card's rounding, shared with the phone: src/lib/cycleSummary.ts.
const formatMoney = summaryMoney;

function DashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    userProfile,
    accounts,
    activeAccounts,
    categories,
    activeCategories,
    transactions,
    debts,
    loadingTransactions,
    loadingAccounts,
    loadingProfile,
    saveUserProfile,
    isViewingPartner,
    isImpersonating,
  } = useApp();
  const isReadOnly = isViewingPartner || isImpersonating;

  // Always start at 0 to match the server render; restore the saved offset
  // after mount to avoid a hydration mismatch on the cycle label.
  const [cycleOffset, setCycleOffset] = useState(0);
  useEffect(() => {
    const saved = sessionStorage.getItem("home:cycleOffset");
    if (saved) setCycleOffset(parseInt(saved, 10));
  }, []);
  const [markingReceived, setMarkingReceived] = useState(false);
  const [editingStart, setEditingStart] = useState(false);
  const [editDate, setEditDate] = useState("");
  // Which boundary the date picker is editing. Before salary day the one that
  // matters is the next cycle's, not this one's, so the key can no longer be
  // assumed.
  const [editKey, setEditKey] = useState("");
  // A pending boundary move, held until confirmed. Moving a cycle start moves
  // every transaction between the old and new boundary into the other cycle,
  // which is not something to do on a stray tap of an unlabelled icon.
  const [pendingStart, setPendingStart] = useState<{
    key: string;
    date: string | null;
  } | null>(null);
  const [showAllAccounts, setShowAllAccounts] = useState(false);
  const [showAllDue, setShowAllDue] = useState(false);
  // null = no saved preference yet; fall back to auto-expanding the largest root.
  // Start null on both server and client, then restore after mount to avoid a
  // hydration mismatch.
  const [expandedL1, setExpandedL1] = useState<Set<string> | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("home:expandedL1");
      if (raw) setExpandedL1(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* ignore */
    }
  }, []);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [onboardingDoneOpen, setOnboardingDoneOpen] = useState(
    () => searchParams.get("onboarding") === "done",
  );

  const salaryDay = userProfile?.salaryDay ?? DEFAULT_SALARY_DAY;
  const cycleStarts = userProfile?.cycleStarts;

  const cycleOptions = { cycleStarts };

  // Determine reference date based on offset
  const referenceDate = useMemo(
    () => cycleReferenceDate(salaryDay, cycleOffset, cycleOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cycleOffset, salaryDay, cycleStarts],
  );

  // Auto-computed cycle start key (without manual override) — used as the map key.
  const autoCycleStartKey = useMemo(
    () => cycleStartKey(salaryDay, referenceDate),
    [salaryDay, referenceDate],
  );

  const { start, end } = salaryCycleRange(
    salaryDay,
    referenceDate,
    cycleOptions,
  );
  const startStr = format(start, "yyyy-MM-dd");
  const endStr = format(end, "yyyy-MM-dd");

  const currentCycleManualStart = manualStartFor(
    autoCycleStartKey,
    cycleStarts,
  );

  const autoNextStartKey = useMemo(
    () => nextCycleStartKey(autoCycleStartKey, salaryDay),
    [autoCycleStartKey, salaryDay],
  );

  const nextCycleManualStart = manualStartFor(autoNextStartKey, cycleStarts);

  /**
   * The days just before salary day. Today still belongs to the cycle that is
   * closing, so "salary landed" cannot mean what it means on or after payday:
   * the boundary that has to move is the one ahead of us. Writing to the
   * current cycle's key here would be a month out and the range would throw
   * it away, which is what the old banner did.
   */
  const earlySalaryWindow = useMemo(() => {
    if (cycleOffset !== 0 || !userProfile?.salaryDay) return false;
    const away = differenceInCalendarDays(
      parseISO(autoNextStartKey),
      startOfDay(new Date()),
    );
    return away > 0 && away <= 3;
  }, [cycleOffset, userProfile?.salaryDay, autoNextStartKey]);

  // Near salary day on current cycle — show quick"Mark today" prompt.
  const nearSalaryDay = useMemo(() => {
    if (cycleOffset !== 0 || !userProfile?.salaryDay) return false;
    const today = new Date();
    const thisMonthSalaryDay = new Date(
      today.getFullYear(),
      today.getMonth(),
      salaryDay,
    );
    return Math.abs(differenceInDays(today, thisMonthSalaryDay)) <= 3;
  }, [cycleOffset, salaryDay, userProfile?.salaryDay]);

  /**
   * Every boundary change goes through here: "start today", the date picker
   * and the reset. `date: null` clears the override back to the automatic
   * boundary. A change that lands on the date already in force is a no-op
   * rather than a confirm nobody needs to read.
   */
  const requestStartChange = (key: string, date: string | null) => {
    setEditingStart(false);
    const action = startChangeAction(cycleStarts?.[key], key, date);
    if (action === "none") return;
    // Confirming the usual date moves nothing, so it saves without asking.
    if (action === "record") void saveStartChange({ key, date });
    else setPendingStart({ key, date });
  };

  // Transactions between the old boundary and the new one change cycle. The
  // count is the whole point of the confirm: "nothing moves" and "nine things
  // move" deserve different amounts of thought from the user.
  const movingCount = useMemo(() => {
    if (!pendingStart) return 0;
    const from = cycleStarts?.[pendingStart.key] ?? pendingStart.key;
    const to = pendingStart.date ?? pendingStart.key;
    const [a, b] = from < to ? [from, to] : [to, from];
    return transactions.filter((t) => t.date >= a && t.date < b).length;
  }, [pendingStart, cycleStarts, transactions]);

  const applyStartChange = () => {
    if (pendingStart) void saveStartChange(pendingStart);
  };

  const saveStartChange = async (change: {
    key: string;
    date: string | null;
  }) => {
    setMarkingReceived(true);
    try {
      if (change.date === null) {
        await deleteCycleStart(userProfile!.uid, change.key);
      } else {
        await saveUserProfile({
          cycleStarts: {
            ...cycleStarts,
            [change.key]: change.date,
          },
        });
      }
      setPendingStart(null);
      toast.success("Cycle start updated.");
    } catch (err) {
      toast.error(
        saveFailed(
          err,
          "Couldn't update the cycle start. Nothing was changed.",
        ),
      );
    } finally {
      setMarkingReceived(false);
    }
  };

  const handleDownloadReport = async () => {
    setGeneratingReport(true);
    try {
      const [{ buildCycleReport }, { generateMonthlyReportPdf }] =
        await Promise.all([import("@/lib/report"), import("@/lib/pdf")]);
      const prevRange = previousCycleRange(
        salaryDay,
        referenceDate,
        cycleOptions,
      );
      const report = buildCycleReport(
        transactions,
        categories,
        accounts,
        start,
        end,
        {
          userName: userProfile?.displayName ?? "",
          prev: { start: prevRange.start, end: prevRange.end },
        },
      );
      generateMonthlyReportPdf(report);
    } catch {
      toast.error("Couldn't make the report. Try again.");
    } finally {
      setGeneratingReport(false);
    }
  };

  const cycleLabel = `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`;

  // Hide left chevron if no transactions exist before the current cycle's start
  const hasPrevCycle = useMemo(() => {
    return transactions.some((t) => t.date < startStr);
  }, [transactions, startStr]);

  // Filter transactions within the current displayed cycle
  const cycleTransactions = useMemo(() => {
    const startStr = format(start, "yyyy-MM-dd");
    const endStr = format(end, "yyyy-MM-dd");
    return transactions.filter((t) => t.date >= startStr && t.date <= endStr);
  }, [transactions, start, end]);

  // The Budget card: the one item to watch this cycle, as the Budget page
  // leads with. Budget is not a tab on phones, so Home is where it shows.
  const budgetLine = useMemo(
    () =>
      budgetHeadline(
        budgetItems(activeCategories, cycleTransactions, { start, end }),
      ),
    [activeCategories, cycleTransactions, start, end],
  );

  // Earned income and gifts — loans and savings withdrawals are reported separately
  // below so a borrowed cycle can't read as an earned one.
  // src/lib/cycleSummary.ts, so the phone prints the same figures.
  const figures = useMemo(
    () => cycleFigures(cycleTransactions),
    [cycleTransactions],
  );
  const {
    income: totalIncome,
    expenses: totalExpenses,
    remaining: cycleBalance,
    borrowed,
    borrowedLabel: nonIncomeLabel,
    gifts,
    held: heldForOthers,
  } = figures;

  // Bills with a due day on their category, worked out from this cycle's
  // spending. Past cycles are excluded: "overdue" has no meaning once the
  // cycle has closed and payday has already been and gone.
  // src/lib/dueBeforePayday.ts, so the phone lists the same rows. Past
  // cycles are excluded: "overdue" has no meaning once payday has been.
  const due = useMemo(() => {
    if (cycleOffset < 0) return { rows: [], total: 0, noAmountCount: 0 };
    return dueBeforePayday(
      dueThisCycle(activeCategories, cycleTransactions, start, end),
      debts,
      format(new Date(), "yyyy-MM-dd"),
      format(end, "yyyy-MM-dd"),
    );
  }, [activeCategories, cycleTransactions, debts, start, end, cycleOffset]);
  const dueBills = useMemo(
    () =>
      due.rows.map((r) => ({
        ...r,
        // A category bill is marked paid by spending in it: paid status is
        // derived from this cycle's transactions, never stored. So logging
        // the transaction IS settling the bill, and the form is the right
        // destination, prefilled with what is still owed. A debt goes
        // straight into its pay flow, never the form: paying a debt also
        // advances its due date and reduces what is left, which only the
        // pay flow does.
        href: r.debtIds
          ? `/debts?pay=${r.debtIds.join(",")}`
          : r.amount !== undefined
            ? `/transactions/new?category=${r.categoryId}&amount=${r.amount.toFixed(2)}`
            : `/transactions/new?category=${r.categoryId}`,
      })),
    [due],
  );

  const { total: dueTotal, noAmountCount: dueNoAmountCount } = due;

  const totalBalance = useMemo(
    () => accountsTotal(activeAccounts),
    [activeAccounts],
  );

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories],
  );

  // Previous-cycle comparison
  const prevCycleTx = useMemo(() => {
    const { start: pStart, end: pEnd } = previousCycleRange(
      salaryDay,
      referenceDate,
      cycleOptions,
    );
    const pStartStr = format(pStart, "yyyy-MM-dd");
    const pEndStr = format(pEnd, "yyyy-MM-dd");
    return transactions.filter((t) => t.date >= pStartStr && t.date <= pEndStr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, autoCycleStartKey, salaryDay, cycleStarts]);

  const hasPrev = prevCycleTx.length > 0;

  const prevFigures = useMemo(() => cycleFigures(prevCycleTx), [prevCycleTx]);
  const {
    income: prevIncome,
    expenses: prevExpenses,
    remaining: prevBalance,
  } = prevFigures;

  // src/lib/spendingBreakdown.ts, so the phone draws the same tree, bar
  // and comparisons. Last cycle's rows only when it had any.
  const breakdown = useMemo(
    () =>
      spendingBreakdown(
        cycleTransactions,
        hasPrev ? prevCycleTx : null,
        categories,
      ),
    [cycleTransactions, prevCycleTx, hasPrev, categories],
  );

  // The largest root opens until the user picks their own state.
  const effectiveExpanded = useMemo(
    () =>
      expandedL1 ??
      new Set(breakdown.openByDefault ? [breakdown.openByDefault] : []),
    [expandedL1, breakdown.openByDefault],
  );

  const toggleL1 = (id: string) => {
    const next = new Set(effectiveExpanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem("home:expandedL1", JSON.stringify([...next]));
    } catch {}
    setExpandedL1(next);
  };

  const recentTransactions = useMemo(
    () => [...transactions].slice(0, 5),
    [transactions],
  );

  // The line beside each category: src/lib/spendingBreakdown.ts decides it.
  const renderDelta = (view: DeltaView | null) => {
    if (!view) return null;
    if (view.kind !== "change") {
      return (
        <span className="block text-xs text-muted-foreground tabular-nums">
          {view.kind === "new" ? "new" : "same as last"}
        </span>
      );
    }
    const Icon = view.up ? ArrowUpIcon : ArrowDownIcon;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-0.5 text-xs tabular-nums",
          view.good ? "text-success" : "text-danger",
        )}
      >
        <Icon className="size-3" />
        {view.amount}
      </span>
    );
  };

  const loading = loadingTransactions || loadingAccounts || loadingProfile;

  // Only the two essential steps. An account is auto-created, and salary day is
  // optional now — so it's not a required onboarding step (it lives in Settings).
  const onboardingSteps = [
    {
      label: "Add your first account",
      description: "Track your cash, bank, and e-wallet balances.",
      cta: "Add account",
      done: activeAccounts.length > 0,
      href: "/accounts?from=onboarding",
    },
    {
      label: "Record your first transaction",
      description: "Log an expense or income to start tracking.",
      cta: "Add transaction",
      done: transactions.length > 0,
      href: "/transactions/new?from=onboarding",
    },
  ];

  const onboardingComplete = onboardingSteps.every((s) => s.done);

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-content mx-auto">
      {/* Onboarding Checklist */}
      {!loading &&
        !onboardingComplete &&
        (() => {
          const doneSteps = onboardingSteps.filter((s) => s.done);
          const activeStep = onboardingSteps.find((s) => !s.done)!;
          return (
            <Card className="border-primary/30 bg-primary/5">
              <CardHeader>
                <CardTitle className="text-base">Get started</CardTitle>
                <CardAction>
                  <span className="text-xs text-muted-foreground font-medium">
                    {doneSteps.length} of {onboardingSteps.length} done
                  </span>
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-2 rounded-full bg-primary/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{
                      width: `${(doneSteps.length / onboardingSteps.length) * 100}%`,
                    }}
                  />
                </div>
                {doneSteps.length > 0 && (
                  <div className="space-y-2">
                    {doneSteps.map(({ label }) => (
                      <div
                        key={label}
                        className="flex items-center gap-2 text-xs text-muted-foreground"
                      >
                        <CheckCircle2Icon className="size-3.5 text-primary shrink-0" />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="rounded-field bg-background border border-border p-3 space-y-3">
                  <div className="flex items-start gap-3">
                    <CircleIcon className="size-4 text-primary shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{activeStep.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {activeStep.description}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => router.push(activeStep.href)}
                  >
                    {activeStep.cta}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })()}

      {/* Cycle Selector */}
      <div className="flex items-center justify-between">
        {hasPrevCycle ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setCycleOffset((o) => {
                const n = o - 1;
                sessionStorage.setItem("home:cycleOffset", String(n));
                return n;
              });
              setEditingStart(false);
            }}
            aria-label="Previous cycle"
          >
            <ChevronLeftIcon />
          </Button>
        ) : (
          <div className="size-9" />
        )}
        {/* Until the profile lands the salary day is unknown, so the
            computed dates are wrong; a placeholder beats a wrong range. */}
        {loadingProfile ? (
          <Skeleton className="h-4 w-36" />
        ) : (
          <div className="text-sm font-medium text-foreground">
            {cycleLabel}
          </div>
        )}
        {(() => {
          const showDownload = !loading && cycleTransactions.length > 0;
          const showNext = cycleOffset < 0;
          if (!showDownload && !showNext) return <div className="size-9" />;
          return (
            <div className="flex items-center gap-1">
              {showDownload && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleDownloadReport}
                  disabled={generatingReport}
                >
                  {generatingReport ? (
                    <Loader2Icon className="animate-spin" />
                  ) : (
                    <FileDownIcon />
                  )}
                  Report
                </Button>
              )}
              {showNext && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setCycleOffset((o) => {
                      const n = o + 1;
                      sessionStorage.setItem("home:cycleOffset", String(n));
                      return n;
                    });
                    setEditingStart(false);
                  }}
                  aria-label="Next cycle"
                >
                  <ChevronRightIcon />
                </Button>
              )}
            </div>
          );
        })()}
      </div>

      {!isReadOnly && loadingProfile && (
        <Skeleton className="h-12 w-full rounded-card" />
      )}

      {/* Cycle start banner, hidden in read-only mode */}
      {!isReadOnly && userProfile?.salaryDay && (
        <div className="flex items-center gap-2 rounded-card border border-border bg-muted/50 pl-3 pr-4 py-3">
          <BanknoteIcon className="size-4 text-primary shrink-0" />
          {editingStart ? (
            <>
              <input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-32 text-sm pointer-coarse:text-base font-medium text-foreground bg-transparent outline-none border-b border-primary/40 focus:border-primary transition-colors [color-scheme:light] dark:[color-scheme:dark]"
              />
              <div className="flex-1" />
              <button
                type="button"
                onClick={() => requestStartChange(editKey, editDate)}
                disabled={markingReceived || !editDate}
                className="size-7 pointer-coarse:size-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 disabled:opacity-40 transition-opacity"
                aria-label="Save"
              >
                <CheckIcon className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEditingStart(false)}
                className="size-6 pointer-coarse:size-9 flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Cancel"
              >
                <XIcon className="size-3.5" />
              </button>
            </>
          ) : earlySalaryWindow ? (
            <>
              <p className="flex-1 text-sm text-muted-foreground">
                {nextCycleManualStart ? (
                  <>
                    Next cycle starts{" "}
                    <span className="font-medium text-foreground">
                      {format(
                        new Date(nextCycleManualStart + "T00:00:00"),
                        "d MMM yyyy",
                      )}
                    </span>
                  </>
                ) : (
                  "Salary arrived early?"
                )}
              </p>
              {!nextCycleManualStart && (
                <button
                  type="button"
                  onClick={() =>
                    requestStartChange(
                      autoNextStartKey,
                      format(new Date(), "yyyy-MM-dd"),
                    )
                  }
                  disabled={markingReceived}
                  className="text-xs font-medium text-primary shrink-0 disabled:opacity-40"
                  title="Start the new cycle from today"
                >
                  Start today
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditKey(autoNextStartKey);
                  setEditDate(nextCycleManualStart ?? autoNextStartKey);
                  setEditingStart(true);
                }}
                className="size-7 pointer-coarse:size-10 rounded-full hover:bg-muted flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Pick the next cycle's start date"
                title="Pick the next cycle's start date"
              >
                <PencilIcon className="size-3.5" />
              </button>
              {nextCycleManualStart && (
                <button
                  type="button"
                  onClick={() => requestStartChange(autoNextStartKey, null)}
                  className="size-7 pointer-coarse:size-10 rounded-full hover:bg-muted flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Back to the usual start date"
                  title="Back to the usual start date"
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </>
          ) : currentCycleManualStart ? (
            <>
              <p className="flex-1 text-sm text-muted-foreground">
                Started on{" "}
                <span className="font-medium text-foreground">
                  {format(
                    new Date(currentCycleManualStart + "T00:00:00"),
                    "d MMM yyyy",
                  )}
                </span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditKey(autoCycleStartKey);
                  setEditDate(currentCycleManualStart);
                  setEditingStart(true);
                }}
                className="size-7 pointer-coarse:size-10 rounded-full hover:bg-muted flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Edit cycle start"
                title="Edit cycle start"
              >
                <PencilIcon className="size-3.5" />
              </button>
              {/* Nothing to reset when the recorded start is the usual one:
                  the button would write to Firestore and change no date. */}
              {currentCycleManualStart !== autoCycleStartKey && (
                <button
                  type="button"
                  onClick={() => requestStartChange(autoCycleStartKey, null)}
                  className="size-7 pointer-coarse:size-10 rounded-full hover:bg-muted flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Back to the usual start date"
                  title="Back to the usual start date"
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </>
          ) : nearSalaryDay ? (
            <>
              <p className="flex-1 text-sm text-muted-foreground">
                Salary arrived early or late?
              </p>
              <button
                type="button"
                onClick={() =>
                  requestStartChange(
                    autoCycleStartKey,
                    format(new Date(), "yyyy-MM-dd"),
                  )
                }
                disabled={markingReceived}
                className="text-xs font-medium text-primary shrink-0 disabled:opacity-40"
                title="Record today as this cycle's start"
              >
                {markingReceived ? "Saving…" : "Mark today"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditKey(autoCycleStartKey);
                  setEditDate(autoCycleStartKey);
                  setEditingStart(true);
                }}
                className="size-7 pointer-coarse:size-10 rounded-full hover:bg-muted flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Pick a date"
                title="Pick a date"
              >
                <PencilIcon className="size-3.5" />
              </button>
            </>
          ) : (
            <>
              <p className="flex-1 text-sm text-muted-foreground">
                Cycle start not recorded.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditKey(autoCycleStartKey);
                  setEditDate(autoCycleStartKey);
                  setEditingStart(true);
                }}
                className="text-xs font-medium text-primary shrink-0"
              >
                Set date
              </button>
            </>
          )}
        </div>
      )}

      {/* Summary Cards */}
      {loading ? (
        <SummarySkeleton />
      ) : (
        <CycleSummaryCard
          remaining={cycleBalance}
          income={totalIncome}
          expenses={totalExpenses}
          hasPrev={hasPrev}
          prevRemaining={prevBalance}
          prevIncome={prevIncome}
          prevExpenses={prevExpenses}
          borrowed={borrowed}
          borrowedLabel={nonIncomeLabel}
          gifts={gifts}
          heldForOthers={heldForOthers}
          hrefs={(() => {
            // Scoped to the cycle on screen, so tapping a line on a past
            // cycle opens that cycle's transactions, not this one's.
            const range = `from=${format(start, "yyyy-MM-dd")}&to=${format(end, "yyyy-MM-dd")}`;
            return {
              borrowed: `/transactions?source=borrowed,withdrawn&${range}`,
              gifts: `/transactions?source=gift&${range}`,
              held: `/transactions?source=held&${range}`,
            };
          })()}
        />
      )}

      {/* Due before payday. Only when something is actually outstanding: a
          card that says "nothing due" every day earns no attention on the day
          it matters. */}
      {dueBills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Due before payday</CardTitle>
            {/* No header link: this card draws from both categories and
                debts, so a single destination would be wrong half the time.
                Each row links to wherever that item actually lives. */}
            <CardAction>
              <CalendarClockIcon className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            {(showAllDue ? dueBills : dueBills.slice(0, DUE_COLLAPSE)).map(
              (b) => (
                <Link
                  key={b.key}
                  href={b.href}
                  className="-mx-2 flex items-center justify-between gap-3 rounded-field px-2 py-1 transition-colors hover:bg-muted"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm">{b.name}</p>
                    <p
                      className={cn(
                        "text-xs",
                        b.overdue
                          ? "font-medium text-danger"
                          : "text-muted-foreground",
                      )}
                    >
                      {b.detail}
                    </p>
                  </div>
                  {/* No budget means no expected amount, so there is nothing
                    honest to show. Say what would fix it instead of a dash. */}
                  {b.amount !== undefined ? (
                    <p
                      className={cn(
                        "shrink-0 text-sm font-semibold tabular-nums",
                        b.overdue ? "text-danger" : "",
                      )}
                    >
                      {formatMoney(b.amount)}
                    </p>
                  ) : (
                    <p className="shrink-0 text-xs text-muted-foreground">
                      Set a budget
                    </p>
                  )}
                </Link>
              ),
            )}
            {dueBills.length > DUE_COLLAPSE && (
              <button
                type="button"
                onClick={() => setShowAllDue((v) => !v)}
                className="tap-target -mx-2 flex w-full items-center gap-1 rounded-full px-2 text-xs text-muted-foreground transition-colors hover:text-foreground active:bg-muted"
              >
                <ChevronDownIcon
                  className={cn(
                    "size-3.5 transition-transform",
                    showAllDue && "rotate-180",
                  )}
                />
                {showAllDue
                  ? "Show less"
                  : `${dueBills.length - DUE_COLLAPSE} more`}
              </button>
            )}
            {/* The figure the card exists to give. Collapsed or not, what is
                owed before payday is one number, and reading it off sixteen
                rows is not something to ask of anyone. */}
            <div className="flex items-center justify-between border-t pt-2">
              <div>
                <span className="text-sm font-medium">Total</span>
                {/* A row with no budget contributes nothing to the sum, so
                    the sum is short by an unknown amount. Say so rather than
                    present it as the whole bill. */}
                {dueNoAmountCount > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    {dueNoAmountCount} without a budget, not counted
                  </span>
                )}
              </div>
              <span className="text-sm font-semibold tabular-nums">
                {formatMoney(dueTotal)}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Budget: the item running out, or the closest to it. Current
          cycle only, like Accounts; opens the Budget page. */}
      {cycleOffset === 0 && budgetLine && (
        <Card>
          <CardHeader>
            <CardTitle>Budget</CardTitle>
            {/* Words, not an icon: "View all" says it opens something, as
                Recent transactions' does (docs/ui-patterns.md). */}
            <CardAction>
              <Link
                href="/budget"
                className="text-xs text-muted-foreground hover:text-foreground link-underline"
              >
                View all
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            <Link
              href="/budget"
              className="-mx-2 block space-y-2 rounded-field px-2 py-1 transition-colors hover:bg-muted"
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm">
                  {budgetLine.lead.cat.name}
                </p>
                <p
                  className={cn(
                    "shrink-0 text-sm font-semibold tabular-nums",
                    budgetLine.state === "over" && "text-danger",
                  )}
                >
                  {formatMoney(
                    Math.abs(budgetLine.lead.budget - budgetLine.lead.spent),
                  )}{" "}
                  {budgetLine.state === "over" ? "over" : "left"}
                </p>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full",
                    budgetLine.state === "over"
                      ? "bg-danger"
                      : budgetLine.state === "low"
                        ? "bg-warning"
                        : "bg-primary",
                  )}
                  style={{
                    width: `${Math.min(100, (budgetLine.lead.spent / budgetLine.lead.budget) * 100)}%`,
                  }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {budgetCaption(budgetLine.state, budgetLine.others)}
              </p>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* One card at a time. Two asks stacked on the dashboard is a survey,
          and the second one gets dismissed unread. The policy notice goes
          first and is not an ask at all: it appears only when the policy has
          actually changed, and someone owed that news should not have it
          queued behind a survey. Then the referral question, asked once and
          never returning, then the feedback pulse, which comes back on its
          own schedule anyway. */}
      {!isReadOnly &&
        (userProfile?.privacySeenAt !== PRIVACY_EFFECTIVE ? (
          <PolicyNotice />
        ) : userProfile?.referralAsked ? (
          <FeedbackPulse />
        ) : (
          <ReferralPulse />
        ))}

      {/* Account Balances, only shown for current cycle; balance is live and misleading for past cycles */}
      {cycleOffset < 0 ? null : loadingAccounts ? (
        <CardListSkeleton rows={3} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Accounts</CardTitle>
            <CardAction>
              <Link
                href="/accounts"
                className="text-xs text-muted-foreground hover:text-foreground link-underline"
              >
                View all
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeAccounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No accounts yet.{" "}
                <Link href="/accounts" className="link-underline">
                  Add one
                </Link>
                .
              </p>
            ) : (
              <>
                {(showAllAccounts
                  ? activeAccounts
                  : activeAccounts.slice(0, ACCOUNTS_COLLAPSE)
                ).map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() =>
                      router.push(`/transactions?account=${acc.id}`)
                    }
                    className="flex items-center justify-between gap-2 w-full hover:opacity-70 transition-opacity"
                  >
                    {/* No type marker here. The colour encodes account *type*,
                        so a user whose accounts are mostly one type saw a column
                        of identical dots (then identical icons) carrying no
                        information. This card is a balance list, name and
                        amount are the content. Type identity lives on
                        /accounts, next to an explicit label. */}
                    <span className="min-w-0 truncate text-sm text-foreground">
                      {acc.name}
                    </span>
                    <span className="text-sm font-medium tabular-nums shrink-0">
                      {formatMoney(acc.balance)}
                    </span>
                  </button>
                ))}
                {activeAccounts.length > ACCOUNTS_COLLAPSE && (
                  <button
                    type="button"
                    onClick={() => setShowAllAccounts((v) => !v)}
                    className="tap-target -mx-2 flex w-full items-center gap-1 rounded-full px-2 text-xs text-muted-foreground transition-colors hover:text-foreground active:bg-muted"
                  >
                    <ChevronDownIcon
                      className={cn(
                        "size-3.5 transition-transform",
                        showAllAccounts && "rotate-180",
                      )}
                    />
                    {showAllAccounts
                      ? "Show less"
                      : `${activeAccounts.length - ACCOUNTS_COLLAPSE} more`}
                  </button>
                )}
                <div className="flex items-center justify-between border-t pt-2">
                  <span className="text-sm font-medium">Total</span>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatMoney(totalBalance)}
                  </span>
                </div>
                {/* Reframe a negative balance (common right after the first expense
                  against the auto-created RM0 account) as"set your real balance" */}
                {!isReadOnly && activeAccounts.some((a) => a.balance < 0) && (
                  <Link
                    href="/accounts"
                    className="flex items-start gap-2 pt-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <WalletIcon className="size-3.5 shrink-0 mt-0.5" />
                    <span>
                      Balance below zero? Set your account&apos;s real starting
                      balance so it reflects what you actually have.
                    </span>
                  </Link>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Spending by Category */}
      {breakdown.show && (
        <Card>
          <CardHeader>
            <CardTitle>Spending by category</CardTitle>
            {hasPrev && (
              <p className="text-xs text-muted-foreground">
                vs previous full cycle
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {breakdown.bar.length > 0 && (
              <div className="space-y-3 pb-3 border-b border-border">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                  {breakdown.bar.map((slice) => (
                    <span
                      key={slice.id}
                      style={{
                        width: `${slice.share}%`,
                        backgroundColor: l1Color(slice.type),
                      }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
                  {breakdown.bar.map((slice) => (
                    <div
                      key={slice.id}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span
                        className="size-2 rounded-full shrink-0"
                        style={{ backgroundColor: l1Color(slice.type) }}
                      />
                      <span>{slice.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {breakdown.roots.map((l1) => {
              const color = l1Color(l1.type);
              const isExpanded = effectiveExpanded.has(l1.id);
              return (
                <div key={l1.id} className="space-y-2">
                  <div className="flex items-center gap-1 -mx-2">
                    {l1.children.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleL1(l1.id)}
                        aria-label={
                          isExpanded
                            ? `Collapse ${l1.name}`
                            : `Expand ${l1.name}`
                        }
                        className="shrink-0 p-1 rounded-field text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                      >
                        <ChevronDownIcon
                          className={cn(
                            "size-3.5 transition-transform",
                            !isExpanded && "-rotate-90",
                          )}
                        />
                      </button>
                    ) : (
                      <span className="size-3.5 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        router.push(
                          `/transactions?category=${l1.id}&from=${startStr}&to=${endStr}`,
                        )
                      }
                      className="flex flex-1 items-center justify-between gap-2 rounded-field px-2 hover:bg-muted/50 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="text-sm font-semibold">{l1.name}</span>
                      </span>
                      <span className="flex flex-col items-end shrink-0 sm:flex-row sm:items-center sm:gap-4">
                        <span className="w-24 text-right text-sm tabular-nums">
                          {formatMoney(l1.spent)}
                        </span>
                        {hasPrev && (
                          <span className="w-20 text-right sm:w-28">
                            {renderDelta(l1.delta)}
                          </span>
                        )}
                      </span>
                    </button>
                  </div>
                  {l1.children.length > 0 && isExpanded && (
                    <div
                      className="space-y-2 pl-4 border-l-2"
                      style={{ borderColor: tint(color, 40) }}
                    >
                      {l1.children.map((l2) => (
                        <div key={l2.id} className="space-y-1">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(
                                `/transactions?category=${l2.id}&from=${startStr}&to=${endStr}`,
                              )
                            }
                            className="flex items-center justify-between text-xs gap-2 rounded-field px-1 -mx-1 hover:bg-muted/50 transition-colors w-[calc(100%+8px)] text-muted-foreground hover:text-foreground"
                          >
                            <span className="truncate text-left">
                              {l2.name}
                            </span>
                            <span className="flex flex-col items-end shrink-0 sm:flex-row sm:items-center sm:gap-4">
                              <span className="w-24 text-right tabular-nums">
                                {formatMoney(l2.spent)}
                              </span>
                              {hasPrev && (
                                <span className="w-20 text-right sm:w-28">
                                  {renderDelta(l2.delta)}
                                </span>
                              )}
                            </span>
                          </button>
                          {l2.children.length > 0 && (
                            <div className="space-y-0.5 pl-3 border-l border-border/40">
                              {l2.children.map((l3) => (
                                <button
                                  key={l3.id}
                                  type="button"
                                  onClick={() =>
                                    router.push(
                                      `/transactions?category=${l3.id}&from=${startStr}&to=${endStr}`,
                                    )
                                  }
                                  className="flex items-center justify-between text-xs gap-2 rounded-field px-1 -mx-1 hover:bg-muted/50 transition-colors w-[calc(100%+8px)] text-muted-foreground/70 hover:text-muted-foreground"
                                >
                                  <span className="truncate text-left">
                                    {l3.name}
                                  </span>
                                  <span className="flex flex-col items-end shrink-0 sm:flex-row sm:items-center sm:gap-4">
                                    <span className="w-24 text-right tabular-nums">
                                      {formatMoney(l3.spent)}
                                    </span>
                                    {hasPrev && (
                                      <span className="w-20 text-right sm:w-28">
                                        {renderDelta(l3.delta)}
                                      </span>
                                    )}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
      {/* Recent Transactions, only on the current cycle;"recent" is misleading when viewing a past cycle */}
      {cycleOffset < 0 ? null : loadingTransactions ? (
        <CardListSkeleton rows={4} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Recent transactions</CardTitle>
            <CardAction>
              <Link
                href="/transactions"
                className="text-xs text-muted-foreground hover:text-foreground link-underline"
              >
                View all
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentTransactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No transactions yet.{" "}
                {/* A phone has the + in the bottom bar, as on iOS and
                    Android; the desktop sidebar has none, so it keeps a link. */}
                {!isReadOnly && (
                  <span className="md:hidden">Tap + to log one.</span>
                )}
                {!isReadOnly && (
                  <span className="hidden md:inline">
                    <Link href="/transactions/new" className="link-underline">
                      Add one
                    </Link>
                    .
                  </span>
                )}
              </p>
            ) : (
              (() => {
                const groups: {
                  label: string;
                  txs: typeof recentTransactions;
                }[] = [];
                for (const tx of recentTransactions) {
                  const d = parseISO(tx.date);
                  const label = isToday(d)
                    ? "Today"
                    : isYesterday(d)
                      ? "Yesterday"
                      : format(d, "EEEE, d MMM yyyy");
                  const last = groups[groups.length - 1];
                  if (last?.label === label) last.txs.push(tx);
                  else groups.push({ label, txs: [tx] });
                }
                return groups.map(({ label, txs }) => (
                  <div key={label}>
                    <p className="text-xs font-medium text-muted-foreground mb-2 mt-3 first:mt-0">
                      {label}
                    </p>
                    <div className="space-y-0.5">
                      {txs.map((tx) => {
                        return (
                          <div
                            key={tx.id}
                            className="flex items-center gap-3 py-2"
                          >
                            <div
                              className={cn(
                                "flex items-center justify-center size-8 rounded-full shrink-0",
                                tx.type === "income"
                                  ? "bg-success-soft text-success-strong"
                                  : tx.type === "transfer"
                                    ? "bg-info-soft text-info-strong"
                                    : "bg-danger-soft text-danger-strong",
                              )}
                            >
                              {tx.type === "income" ? (
                                <ArrowDownRightIcon className="size-4" />
                              ) : tx.type === "transfer" ? (
                                <ArrowLeftRightIcon className="size-4" />
                              ) : (
                                <ArrowUpRightIcon className="size-4" />
                              )}
                            </div>
                            {/* Worded by src/lib/txList.ts, as the
                                Transactions page and the phone word them. */}
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">
                                {txRowTitle(tx, categoryMap)}
                              </p>
                              <p className="text-xs text-muted-foreground truncate">
                                {txRowSubtitle(
                                  tx,
                                  (id) =>
                                    accounts.find((a) => a.id === id)?.name,
                                )}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "text-sm font-semibold shrink-0",
                                tx.type === "income"
                                  ? "text-success"
                                  : tx.type === "transfer"
                                    ? "text-info"
                                    : "text-danger",
                              )}
                            >
                              {txRowAmount(tx)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()
            )}
          </CardContent>
        </Card>
      )}

      <InstallNudge />

      <Dialog open={onboardingDoneOpen} onOpenChange={setOnboardingDoneOpen}>
        <DialogContent className="max-w-sm text-center">
          <div className="flex flex-col items-center gap-3 py-2">
            <span className="text-4xl">✓</span>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">You&apos;re all set.</h2>
              <p className="text-sm text-muted-foreground">
                KiraPoket is ready. Start tracking your spending and take
                control of your finances.
              </p>
            </div>
            <Button
              className="w-full mt-2"
              onClick={() => {
                setOnboardingDoneOpen(false);
                router.replace("/home");
              }}
            >
              Let&apos;s go
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Cycle boundary confirm */}
      <Dialog
        open={!!pendingStart}
        onOpenChange={(open) => !open && setPendingStart(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {pendingStart?.date === null
                ? "Back to the usual start date?"
                : "Move the cycle start?"}
            </DialogTitle>
          </DialogHeader>
          {pendingStart && (
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                The cycle would start on{" "}
                <strong className="text-foreground">
                  {format(
                    new Date(
                      (pendingStart.date ?? pendingStart.key) + "T00:00:00",
                    ),
                    "d MMM yyyy",
                  )}
                </strong>{" "}
                instead of{" "}
                <strong className="text-foreground">
                  {format(
                    new Date(
                      (cycleStarts?.[pendingStart.key] ?? pendingStart.key) +
                        "T00:00:00",
                    ),
                    "d MMM yyyy",
                  )}
                </strong>
                .
              </p>
              <p>
                {movingCount === 0
                  ? "No transactions change cycle."
                  : `${movingCount} ${movingCount === 1 ? "transaction moves" : "transactions move"} into the other cycle.`}
              </p>
              <p className="text-xs">
                Nothing is deleted, and you can change it back.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPendingStart(null)}
              disabled={markingReceived}
            >
              Cancel
            </Button>
            <Button onClick={applyStartChange} disabled={markingReceived}>
              {markingReceived ? "Saving…" : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function DashboardPageWrapper() {
  return (
    <Suspense>
      <DashboardPage />
    </Suspense>
  );
}

/** The Budget card's line under the bar: the state, and how many share it. */
function budgetCaption(state: "over" | "low" | "ok", others: number): string {
  if (state === "ok") return "Every item on track";
  const word = state === "over" ? "Over budget" : "Running low";
  return others > 0 ? `${word}, and ${others} more` : word;
}
