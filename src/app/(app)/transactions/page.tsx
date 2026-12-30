"use client";

import { PageTitle } from "@/components/layout/PageTitle";
import { saveFailed } from "@/lib/saveError";
import Link from "next/link";

import {
  dayNet,
  dayNetLabel,
  groupByDate,
  listSummary,
  txRowAmount,
  txRowSubtitle,
  txRowTitle,
  UNKNOWN_ACCOUNT,
} from "@/lib/txList";
import { useMemo, useState, useEffect, useRef, Suspense } from "react";
import { flushSync } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";

import { format, parseISO, isToday, isYesterday } from "date-fns";
import {
  PlusIcon,
  ArrowUpRightIcon,
  ArrowDownRightIcon,
  ArrowLeftRightIcon,
  TrashIcon,
  PencilIcon,
  XIcon,
  DownloadIcon,
  WalletIcon,
  TagIcon,
  UsersIcon,
  StickyNoteIcon,
  CheckCheckIcon,
  ReceiptTextIcon,
  SearchXIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/contexts/AppContext";
import { useAddTransaction } from "@/components/transactions/AddTransactionSheet";
import { transactionsToCsv, downloadCsv } from "@/lib/csv";
import {
  DEFAULT_SALARY_DAY,
  recentCycleRanges,
  salaryCycleRange,
} from "@/lib/cycle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectSeparator,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { TransactionsSkeleton, LoadError } from "@/components/common/Skeletons";
import { cn } from "@/lib/utils";
import {
  incomeSourceOf,
  incomeSourceMeta,
  isSplitExpense,
  ownShare,
  whoseMoneyLabel,
} from "@/lib/income";
import {
  PAID_FOR,
  TX_TYPES,
  makeTxMatcher,
  normalizeSources,
  sourcesLabel,
  type TxFilterType,
  type TxPaidFor,
  type TxFilters,
} from "@/lib/txFilters";
import { TransactionFilterSheet } from "@/components/transactions/TransactionFilterSheet";
import { TransactionsHeadline } from "@/components/transactions/TransactionsHeadline";
import type { Transaction, Debt } from "@/lib/types";

type FilterType = TxFilterType;

function TransactionsPage() {
  const {
    transactions,
    accounts,
    activeAccounts,
    categories,
    debts,
    userProfile,
    loadingProfile,
    loadingTransactions,
    removeTransaction,
    isViewingPartner,
    isImpersonating,
    loadError,
    refreshTransactions,
  } = useApp();
  const isReadOnly = isViewingPartner || isImpersonating;
  const { openAdd, openEdit, subscribeSaved } = useAddTransaction();

  const searchParams = useSearchParams();
  const router = useRouter();

  // No transactions at all is a different situation from no results for the
  // current filters — the toolbar is hidden entirely in the first case.
  const hasAnyTransactions = transactions.length > 0;
  // Logging needs an account, so with none the + is hidden and the empty
  // page points to Accounts instead.
  const canLog = activeAccounts.length > 0;

  // Filters live in the URL, so back, refresh and the home summary links all
  // land on the same view. Read once here; written back further down.
  const param = (k: string) => searchParams.get(k);
  // Any filter in the URL means "use exactly these". A link with no dates,
  // like an account's "Transactions" button, means all of its history.
  const hasUrlFilters = [
    "type",
    "account",
    "category",
    "source",
    "for",
    "q",
    "from",
    "to",
  ].some((k) => param(k) !== null);

  const [filterType, setFilterType] = useState<FilterType>(() => {
    const t = param("type");
    if (TX_TYPES.some((x) => x.value === t)) return t as FilterType;
    // A source link only ever means income.
    if (param("source")) return "income";
    return param("for") ? "expense" : "all";
  });
  const [filterAccount, setFilterAccount] = useState<string>(
    () => param("account") ?? "all",
  );
  const [filterCategory, setFilterCategory] = useState<string>(
    () => param("category") ?? "all",
  );
  // Comma separated, because the home summary reports "borrowed or withdrawn"
  // as one figure and it has to come back as one list here.
  const [filterSources, setFilterSources] = useState<string[]>(() =>
    normalizeSources((param("source") ?? "").split(",")),
  );
  const [filterPaidFor, setFilterPaidFor] = useState<TxPaidFor>(() => {
    const v = param("for");
    return v === "self" || v === "others" ? v : "any";
  });
  const [filterQuery, setFilterQuery] = useState(() => param("q") ?? "");
  // "" on both ends is All time, which the URL keeps as from=&to=.
  const [dateFrom, setDateFrom] = useState(() => param("from") ?? "");
  const [dateTo, setDateTo] = useState(() => param("to") ?? "");

  // The current salary cycle — used as the default date range and the baseline
  // for deciding whether any filters are actually active.
  const defaultDates = useMemo(() => {
    const salaryDay = userProfile?.salaryDay ?? DEFAULT_SALARY_DAY;
    const { start, end } = salaryCycleRange(salaryDay, new Date(), {
      cycleStarts: userProfile?.cycleStarts,
    });
    return { from: format(start, "yyyy-MM-dd"), to: format(end, "yyyy-MM-dd") };
  }, [userProfile?.salaryDay, userProfile?.cycleStarts]);

  // The last few salary cycles, so picking "last cycle" is one tap instead of
  // two date pickers. The walk back through cycles lives in `recentCycleRanges`,
  // because an override can make a cycle longer or shorter than a month and
  // the step is not simply "minus one month".
  const CYCLE_CHOICES = 6;
  const cyclePresets = useMemo(() => {
    const ranges = recentCycleRanges(
      userProfile?.salaryDay ?? DEFAULT_SALARY_DAY,
      CYCLE_CHOICES,
      { cycleStarts: userProfile?.cycleStarts },
    );
    return ranges.map(({ start, end }, i) => ({
      key: `cycle-${i}`,
      label:
        i === 0
          ? "This cycle"
          : i === 1
            ? "Last cycle"
            : `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`,
      from: format(start, "yyyy-MM-dd"),
      to: format(end, "yyyy-MM-dd"),
    }));
  }, [userProfile?.salaryDay, userProfile?.cycleStarts]);

  // Default the date range to the current salary cycle once the profile loads,
  // unless filters came from the URL or were restored after an edit.
  const didDefaultDates = useRef(false);
  const [dateInitDone, setDateInitDone] = useState(false);
  useEffect(() => {
    if (didDefaultDates.current) return;
    if (hasUrlFilters) {
      didDefaultDates.current = true;
      setDateInitDone(true);
      return;
    }
    if (loadingProfile) return;
    didDefaultDates.current = true;
    setDateFrom(defaultDates.from);
    setDateTo(defaultDates.to);
    setDateInitDone(true);
  }, [loadingProfile, hasUrlFilters, defaultDates]);

  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const GROUPS_PAGE = 10;
  const [visibleGroups, setVisibleGroups] = useState(GROUPS_PAGE);
  const resetVisible = () => setVisibleGroups(GROUPS_PAGE);

  // The default cycle range is not considered an"active" filter — only show
  // Clear filters when something differs from the default state. Treat the
  // pre-init state as default too, so the button doesn't flash on first load.
  const datesAtDefault =
    !dateInitDone ||
    (dateFrom === defaultDates.from && dateTo === defaultDates.to);
  const hasActiveFilters =
    filterType !== "all" ||
    filterAccount !== "all" ||
    filterCategory !== "all" ||
    filterSources.length > 0 ||
    filterPaidFor !== "any" ||
    filterQuery.trim() !== "" ||
    !datesAtDefault;

  // The default view is "this cycle", which is empty for the first few days of
  // every new cycle. That is not a filter the user chose, so it gets its own
  // empty state rather than "nothing matches these filters".
  const showingDefaultCycle = !hasActiveFilters && dateInitDone;

  // When this cycle is empty, offer a jump to the most recent earlier cycle
  // that actually has something in it — otherwise the empty state is a dead end.
  const earlierCycleWithData = useMemo(() => {
    if (!showingDefaultCycle) return null;
    return (
      cyclePresets
        .slice(1)
        .find((p) =>
          transactions.some((t) => t.date >= p.from && t.date <= p.to),
        ) ?? null
    );
  }, [showingDefaultCycle, cyclePresets, transactions]);

  const clearFilters = () => {
    setFilterType("all");
    setFilterAccount("all");
    setFilterCategory("all");
    setFilterSources([]);
    setFilterPaidFor("any");
    setFilterQuery("");
    setDateFrom(defaultDates.from);
    setDateTo(defaultDates.to);
    resetVisible();
  };

  // The period select is derived from the dates rather than held in its own
  // state, so editing From/To by hand correctly falls back to "Custom range".
  const periodValue = useMemo(() => {
    if (!dateInitDone) return "cycle-0";
    if (!dateFrom && !dateTo) return "all";
    const hit = cyclePresets.find(
      (p) => p.from === dateFrom && p.to === dateTo,
    );
    return hit ? hit.key : "custom";
  }, [dateInitDone, dateFrom, dateTo, cyclePresets]);

  const periodLabel =
    periodValue === "all"
      ? "All time"
      : periodValue === "custom"
        ? "Custom range"
        : (cyclePresets.find((p) => p.key === periodValue)?.label ?? "Period");

  const applyPeriod = (v: string | null) => {
    const val = v ?? "cycle-0";
    if (val === "custom") return; // already showing the user's own dates
    if (val === "all") {
      setDateFrom("");
      setDateTo("");
    } else {
      const p = cyclePresets.find((x) => x.key === val);
      if (!p) return;
      setDateFrom(p.from);
      setDateTo(p.to);
    }
    resetVisible();
  };

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories],
  );

  const filters: TxFilters = useMemo(
    () => ({
      type: filterType,
      account: filterAccount,
      category: filterCategory,
      sources: filterSources,
      paidFor: filterPaidFor,
      from: dateFrom,
      to: dateTo,
      q: filterQuery,
    }),
    [
      filterType,
      filterAccount,
      filterCategory,
      filterSources,
      filterPaidFor,
      dateFrom,
      dateTo,
      filterQuery,
    ],
  );
  const defaultFilters: TxFilters = {
    type: "all",
    account: "all",
    category: "all",
    sources: [],
    paidFor: "any",
    from: defaultDates.from,
    to: defaultDates.to,
    q: "",
  };
  const applyFilters = (f: TxFilters) => {
    setFilterType(f.type);
    setFilterAccount(f.account);
    setFilterCategory(f.category);
    setFilterSources(f.sources);
    setFilterPaidFor(f.paidFor);
    setFilterQuery(f.q);
    setDateFrom(f.from);
    setDateTo(f.to);
    resetVisible();
  };

  // What the list is narrowed to, for the headline: one category, or a search.
  const focus =
    filterCategory !== "all" && categoryMap[filterCategory]
      ? categoryMap[filterCategory].name
      : filterQuery.trim()
        ? `“${filterQuery.trim()}”`
        : null;

  const filtered = useMemo(() => {
    const match = makeTxMatcher(filters, categories, categoryMap);
    return transactions.filter(match);
  }, [transactions, filters, categories, categoryMap]);

  // The query string for the current filters. Empty when nothing differs from
  // the default view, so the plain page keeps a plain URL. Dates are always
  // written alongside any other filter, because a link with no dates means
  // all time (see hasUrlFilters).
  const filtersQuery = (() => {
    if (!hasActiveFilters) return "";
    const p = new URLSearchParams();
    if (filterType !== "all") p.set("type", filterType);
    if (filterAccount !== "all") p.set("account", filterAccount);
    if (filterCategory !== "all") p.set("category", filterCategory);
    if (filterSources.length > 0)
      p.set("source", normalizeSources(filterSources).join(","));
    if (filterPaidFor !== "any") p.set("for", filterPaidFor);
    if (filterQuery.trim()) p.set("q", filterQuery.trim());
    p.set("from", dateFrom);
    p.set("to", dateTo);
    return p.toString().replace(/%2C/g, ",");
  })();

  // Write filters back to the URL. replaceState, not a navigation: Next keeps
  // useSearchParams in sync without re-rendering the route, and changing a
  // filter shouldn't stack up history entries for back to walk through.
  // Holds off while a ?saved= id is waiting: the effect that scrolls to that
  // row reads it from the URL and rewrites the URL itself once done.
  const pendingSaved = searchParams.get("saved");
  useEffect(() => {
    if (!dateInitDone || pendingSaved) return;
    const next = filtersQuery
      ? `/transactions?${filtersQuery}`
      : "/transactions";
    if (window.location.pathname + window.location.search !== next)
      window.history.replaceState(null, "", next);
  }, [filtersQuery, dateInitDone, pendingSaved]);

  // One pill per active filter, each removable on its own.
  const customDates = periodValue === "custom";
  const fmtDay = (d: string) => (d ? format(parseISO(d), "d MMM") : "…");
  const activePills: { key: string; label: string; clear: () => void }[] = [];
  if (filterType !== "all")
    activePills.push({
      key: "type",
      label: TX_TYPES.find((t) => t.value === filterType)?.label ?? filterType,
      clear: () => {
        setFilterType("all");
        setFilterSources([]);
        setFilterPaidFor("any");
        resetVisible();
      },
    });
  if (filterAccount !== "all")
    activePills.push({
      key: "account",
      label: accounts.find((a) => a.id === filterAccount)?.name ?? "Account",
      clear: () => {
        setFilterAccount("all");
        resetVisible();
      },
    });
  if (filterCategory !== "all")
    activePills.push({
      key: "category",
      label: categoryMap[filterCategory]?.name ?? "Category",
      clear: () => {
        setFilterCategory("all");
        resetVisible();
      },
    });
  if (filterSources.length > 0)
    activePills.push({
      key: "source",
      label: sourcesLabel(filterSources),
      clear: () => {
        setFilterSources([]);
        resetVisible();
      },
    });
  if (filterPaidFor !== "any")
    activePills.push({
      key: "for",
      label: PAID_FOR.find((x) => x.value === filterPaidFor)?.pill ?? "",
      clear: () => {
        setFilterPaidFor("any");
        resetVisible();
      },
    });
  if (filterQuery.trim())
    activePills.push({
      key: "q",
      label: `"${filterQuery.trim()}"`,
      clear: () => {
        setFilterQuery("");
        resetVisible();
      },
    });
  if (customDates)
    activePills.push({
      key: "dates",
      label: `${fmtDay(dateFrom)} – ${fmtDay(dateTo)}`,
      clear: () => {
        setDateFrom(defaultDates.from);
        setDateTo(defaultDates.to);
        resetVisible();
      },
    });

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [filterSession, setFilterSession] = useState(0);
  const openFilterSheet = () => {
    setFilterSession((n) => n + 1);
    setFilterSheetOpen(true);
  };

  // Group by date
  const grouped = useMemo(() => groupByDate(filtered), [filtered]);

  // After a save — add or edit — bring the affected row into view. The sheet
  // closes over the list without navigating, so the page keeps whatever scroll
  // position it had; the row can sit anywhere (a backdated add, or an edit that
  // moved the date), including past "Load more". Scroll to the row itself.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | undefined>(undefined);
  const onSavedRef = useRef<(id: string) => void>(() => {});
  useEffect(() => {
    onSavedRef.current = (id) => {
      const groupIndex = grouped.findIndex(([, txs]) =>
        txs.some((t) => t.id === id),
      );
      if (groupIndex === -1) {
        // Saved, but outside the current filters (e.g. a past cycle is picked)
        toast.info("That transaction is hidden by your current filters.");
        return;
      }
      if (groupIndex >= visibleGroups) {
        // Render its day group before looking the row up
        flushSync(() =>
          setVisibleGroups(
            Math.ceil((groupIndex + 1) / GROUPS_PAGE) * GROUPS_PAGE,
          ),
        );
      }
      const row = document.querySelector(`[data-tx-id="${CSS.escape(id)}"]`);
      if (!row) return;
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      row.scrollIntoView({
        block: "center",
        behavior: reduceMotion ? "auto" : "smooth",
      });
      setHighlightId(id);
      window.clearTimeout(highlightTimer.current);
      highlightTimer.current = window.setTimeout(
        () => setHighlightId(null),
        1500,
      );
    };
  });
  // Arriving from elsewhere: the id comes in the URL because this page wasn't
  // mounted when the save happened. Waits for the rows to exist rather than
  // firing on mount, since the list is usually still loading at that point.
  const savedParam = searchParams.get("saved");
  const handledSaved = useRef<string | null>(null);
  useEffect(() => {
    if (!savedParam || handledSaved.current === savedParam) return;
    if (loadingTransactions || grouped.length === 0) return;
    handledSaved.current = savedParam;
    onSavedRef.current(savedParam);
    // Drop the param so a refresh or a back-navigation doesn't re-scroll.
    router.replace(
      filtersQuery ? `/transactions?${filtersQuery}` : "/transactions",
      { scroll: false },
    );
  }, [savedParam, loadingTransactions, grouped, router, filtersQuery]);

  useEffect(
    () => subscribeSaved((id) => onSavedRef.current(id)),
    [subscribeSaved],
  );
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);

  // The confirm closes at once and the outcome arrives as a toast, as on
  // iOS and Android, rather than holding the dialog open on "Deleting...".
  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await removeTransaction(target.id);
      toast.success("Transaction deleted.");
    } catch (err) {
      toast.error(
        saveFailed(
          err,
          "Couldn't delete the transaction. Nothing was deleted.",
        ),
      );
    }
  };

  const handleExport = () => {
    const csv = transactionsToCsv(filtered, accounts, categories);
    const today = format(new Date(), "yyyy-MM-dd");
    const rangeSuffix =
      dateFrom && dateTo
        ? `${dateFrom}_to_${dateTo}`
        : dateFrom
          ? `from-${dateFrom}`
          : dateTo
            ? `until-${dateTo}`
            : today;
    downloadCsv(`kirapoket-transactions-${rangeSuffix}.csv`, csv);
    // Export follows the filters, which isn't obvious from a button in the
    // header, so say so.
    const n = filtered.length;
    toast.success(
      `Exported ${n} transaction${n === 1 ? "" : "s"}${hasActiveFilters ? " (filtered)" : ""}.`,
    );
  };

  const formatMoney = (n: number, type: string) => {
    const formatted = new Intl.NumberFormat("ms-MY", {
      style: "currency",
      currency: "MYR",
      minimumFractionDigits: 2,
    }).format(n);
    if (type === "income") return `+${formatted}`;
    if (type === "expense") return `-${formatted}`;
    return formatted;
  };

  return (
    <div className="p-4 md:p-6 max-w-content mx-auto space-y-4">
      {/* A tab, so no back link. On desktop Export sits beside the title;
          on a phone it is at the end of the Filters row instead. No Add
          here: every breakpoint already carries one (the sidebar on
          desktop, the bottom bar's + on a phone), and the empty states
          below own the action when the list is bare. */}
      <PageTitle
        title="Transactions"
        desktopAction={
          hasAnyTransactions && (
            // The same size as Filters below it, so the two right-hand
            // buttons line up as one column (w-32 fits Filters and its count).
            <Button
              variant="outline"
              className="w-32"
              onClick={handleExport}
              disabled={filtered.length === 0}
            >
              <DownloadIcon />
              Export
            </Button>
          )
        }
      />

      {/* Filters, hidden until there is something to filter. Period stays
          one tap away since it is the one changed most; the rest sit in the
          sheet so the list starts near the top of the screen. */}
      {hasAnyTransactions && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Select value={periodValue} onValueChange={applyPeriod}>
              <SelectTrigger className="min-w-0 flex-1 rounded-full">
                <SelectValue>{periodLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {cyclePresets.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label}
                  </SelectItem>
                ))}
                <SelectSeparator />
                <SelectItem value="all">All time</SelectItem>
                {/* Only reachable through custom dates, but the trigger
                    needs a matching item to render against. */}
                {periodValue === "custom" && (
                  <SelectItem value="custom">Custom range</SelectItem>
                )}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="w-32 shrink-0"
              onClick={openFilterSheet}
            >
              <SlidersHorizontalIcon />
              Filters
              {activePills.length > 0 && (
                <span className="rounded-full bg-primary px-2 text-xs font-medium text-primary-foreground tabular-nums">
                  {activePills.length}
                </span>
              )}
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 md:hidden"
              onClick={handleExport}
              disabled={filtered.length === 0}
              aria-label="Export"
              title="Export"
            >
              <DownloadIcon />
            </Button>
          </div>

          {/* What is narrowing the list, each removable on its own. */}
          {activePills.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {activePills.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={p.clear}
                  aria-label={`Remove filter: ${p.label}`}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary bg-primary/10 px-3 py-1 pointer-coarse:py-2 text-xs font-medium transition-colors hover:bg-primary/20"
                >
                  <span className="truncate">{p.label}</span>
                  <XIcon className="size-3 shrink-0" />
                </button>
              ))}
              <button
                type="button"
                onClick={clearFilters}
                className="px-2 py-1 pointer-coarse:py-2 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Clear all
              </button>
            </div>
          )}

          {/* The answer first (DESIGN.md): narrowed to one thing, what it
              cost and how often; otherwise the list itself. */}
          <TransactionsHeadline
            focus={focus}
            periodLabel={periodLabel}
            filtered={filtered}
          />

          {/* The headline already says the count and total. */}
          {filtered.length > 0 && !focus && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {listSummary(filtered)}
            </p>
          )}

          {/* Held-for-others money has two sides: it comes in under the Held
              source and goes out as expenses paid for others. Viewing one
              side, offer the other for the same dates. */}
          {filterType === "income" &&
            normalizeSources(filterSources).join(",") === "held" && (
              <button
                type="button"
                onClick={() =>
                  applyFilters({
                    ...filters,
                    type: "expense",
                    sources: [],
                    category: "all",
                    paidFor: "others",
                  })
                }
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                See what you&apos;ve spent from it →
              </button>
            )}
        </div>
      )}

      <TransactionFilterSheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        session={filterSession}
        value={filters}
        defaults={defaultFilters}
        onApply={applyFilters}
        transactions={transactions}
        accounts={accounts}
        categories={categories}
        categoryMap={categoryMap}
      />

      {/* List */}
      {loadingTransactions ? (
        <TransactionsSkeleton />
      ) : loadError.transactions ? (
        <LoadError what="transactions" onRetry={refreshTransactions} />
      ) : grouped.length === 0 ? (
        !hasAnyTransactions ? (
          <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <div className="flex size-16 items-center justify-center rounded-full bg-primary/10">
              <ReceiptTextIcon className="size-7 text-primary" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold">No transactions yet</p>
              <p className="mx-auto max-w-[32ch] text-sm text-muted-foreground">
                {canLog
                  ? "Log your first expense or income and it will show up here, grouped by day."
                  : "Add an account first, like Cash or your bank, then log your first expense or income here."}
              </p>
              {!isReadOnly && canLog && (
                <p className="text-sm text-muted-foreground md:hidden">
                  Tap + to log your first one.
                </p>
              )}
            </div>
            {/* On a phone the + in the bottom bar is the way in, as on iOS
                and Android; the desktop sidebar has no +, so it keeps a button. */}
            {!isReadOnly && canLog && (
              <Button className="hidden gap-2 md:inline-flex" onClick={openAdd}>
                <PlusIcon /> Add your first transaction
              </Button>
            )}
            {!isReadOnly && !canLog && (
              <Link
                href="/accounts"
                className={buttonVariants({ variant: "outline" })}
              >
                Add an account
              </Link>
            )}
          </div>
        ) : showingDefaultCycle ? (
          <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <div className="flex size-16 items-center justify-center rounded-full bg-primary/10">
              <ReceiptTextIcon className="size-7 text-primary" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold">
                Nothing logged this cycle yet
              </p>
              <p className="mx-auto max-w-[32ch] text-sm text-muted-foreground">
                Your new salary cycle started on{" "}
                {format(parseISO(defaultDates.from), "d MMMM")}. Anything you
                log will show up here.
              </p>
              {!isReadOnly && (
                <p className="text-sm text-muted-foreground md:hidden">
                  Tap + to log your first one.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!isReadOnly && (
                <Button
                  className="hidden gap-2 md:inline-flex"
                  onClick={openAdd}
                >
                  <PlusIcon /> Add a transaction
                </Button>
              )}
              {earlierCycleWithData && (
                <Button
                  variant="outline"
                  onClick={() => applyPeriod(earlierCycleWithData.key)}
                >
                  View{" "}
                  {earlierCycleWithData.key === "cycle-1"
                    ? "last cycle"
                    : earlierCycleWithData.label}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <div className="flex size-16 items-center justify-center rounded-full bg-muted">
              <SearchXIcon className="size-7 text-muted-foreground" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold">
                Nothing matches these filters
              </p>
              <p className="mx-auto max-w-[32ch] text-sm text-muted-foreground">
                Try widening the date range or clearing a filter.
              </p>
            </div>
            {hasActiveFilters && (
              <Button
                variant="outline"
                className="gap-2"
                onClick={clearFilters}
              >
                <XIcon /> Clear filters
              </Button>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {grouped.slice(0, visibleGroups).map(([date, txs]) => (
            <div key={date}>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {isToday(parseISO(date))
                    ? "Today"
                    : isYesterday(parseISO(date))
                      ? "Yesterday"
                      : format(parseISO(date), "EEEE, d MMMM yyyy")}
                </p>
                {(() => {
                  const net = dayNet(txs);
                  return (
                    <p
                      className={cn(
                        "text-xs font-semibold",
                        net > 0
                          ? "text-success"
                          : net < 0
                            ? "text-danger"
                            : "text-muted-foreground",
                      )}
                    >
                      {dayNetLabel(net)}
                    </p>
                  );
                })()}
              </div>
              <Card className="py-0">
                <CardContent className="divide-y divide-border p-0">
                  {txs.map((tx) => {
                    return (
                      <div
                        key={tx.id}
                        data-tx-id={tx.id}
                        className={cn(
                          "flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/50 transition-colors duration-300 outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
                          highlightId === tx.id && "bg-primary/10",
                        )}
                        // A row of divs and paragraphs, so a real <button>
                        // would be invalid markup: role and keys give the
                        // keyboard the same way in as a tap.
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedTx(tx)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedTx(tx);
                          }
                        }}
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
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            {txRowTitle(tx, categoryMap)}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {txRowSubtitle(
                              tx,
                              (id) => accounts.find((a) => a.id === id)?.name,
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
                </CardContent>
              </Card>
            </div>
          ))}
          {visibleGroups < grouped.length && (
            <button
              type="button"
              onClick={() => setVisibleGroups((v) => v + GROUPS_PAGE)}
              className="tap-target w-full text-sm text-muted-foreground py-2 link-underline active:bg-muted rounded-full"
            >
              Load more ({grouped.length - visibleGroups} more days)
            </button>
          )}
        </div>
      )}

      {/* Transaction Detail Dialog */}
      {(() => {
        const tx = selectedTx;
        if (!tx) return null;
        const account = accounts.find((a) => a.id === tx.accountId);
        const toAccount = tx.toAccountId
          ? accounts.find((a) => a.id === tx.toAccountId)
          : null;
        const category = tx.categoryId ? categoryMap[tx.categoryId] : null;
        const subcategory = category?.parentId
          ? categoryMap[category.parentId]
          : null;
        // A "Pay all" clears several debts at once and records one expense for
        // the lot. Resolved live rather than copied into the transaction, so a
        // debt renamed afterwards reads correctly. Ids that no longer resolve
        // are dropped: a deleted debt leaves a shorter list, never a blank row.
        // Settling zeroes `amount`, so the figure comes from `originalAmount`,
        // the same fallback the debts page uses for a settled row.
        // paidDebts (since 29 Dec 2026) lists every entry with what was paid
        // on it, a monthly instalment included; older Pay alls kept only the
        // settled ones, shown at their full amount.
        const settledIds = new Set(tx.settledDebtIds ?? []);
        const paidRows = (
          tx.paidDebts ??
          (tx.settledDebtIds ?? []).map((id) => ({ id, amount: undefined as number | undefined }))
        )
          .map((p) => {
            const d = debts.find((x) => x.id === p.id);
            return d
              ? {
                  debt: d,
                  amount: p.amount ?? d.originalAmount ?? d.amount,
                  settled: settledIds.has(p.id),
                }
              : null;
          })
          .filter((r): r is { debt: Debt; amount: number; settled: boolean } => !!r);
        const allSettled = paidRows.every((r) => r.settled);
        const TypeIcon =
          tx.type === "income"
            ? ArrowDownRightIcon
            : tx.type === "transfer"
              ? ArrowLeftRightIcon
              : ArrowUpRightIcon;
        const iconBg =
          tx.type === "income"
            ? "bg-success-soft"
            : tx.type === "transfer"
              ? "bg-info-soft"
              : "bg-danger-soft";
        const iconColor =
          tx.type === "income"
            ? "text-success"
            : tx.type === "transfer"
              ? "text-info"
              : "text-danger";
        const title =
          tx.type === "expense"
            ? (category?.name ?? "Expense")
            : tx.type === "income"
              ? tx.note
                ? tx.note.charAt(0).toUpperCase() + tx.note.slice(1)
                : "Income"
              : "Transfer";
        return (
          <Dialog
            open={!!selectedTx}
            onOpenChange={(open) => !open && setSelectedTx(null)}
          >
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex items-center justify-center size-8 rounded-field shrink-0",
                      iconBg,
                    )}
                  >
                    <TypeIcon className={cn("size-4", iconColor)} />
                  </div>
                  {title}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                {/* #13, §2: labels are a last resort. The amount needs no
                    "AMOUNT" caption, a formatted date needs no "Date", and an
                    account name sits under an account-coloured icon. Folding
                    them away lets the figure own the dialog. */}
                <div className={cn("rounded-field px-4 py-4 text-center", iconBg)}>
                  <p
                    className={cn(
                      "text-3xl leading-none font-bold tabular-nums",
                      iconColor,
                    )}
                  >
                    {formatMoney(tx.amount, tx.type)}
                  </p>
                </div>
                <div className="space-y-3 px-0.5 text-sm">
                  <p>
                    {format(parseISO(tx.date), "d MMMM yyyy")}
                    {tx.time
                      ? ` at ${format(parseISO(`2000-01-01T${tx.time}`), "h:mm a")}`
                      : ""}
                  </p>
                  <p className="flex items-center gap-2">
                    <WalletIcon className="size-4 shrink-0 text-muted-foreground" />
                    {tx.type === "transfer" ? (
                      <span>
                        {account?.name ?? UNKNOWN_ACCOUNT} →{" "}
                        {toAccount?.name ?? UNKNOWN_ACCOUNT}
                      </span>
                    ) : (
                      <span>{account?.name ?? UNKNOWN_ACCOUNT}</span>
                    )}
                  </p>
                  {subcategory && (
                    <p className="flex items-center gap-2">
                      <TagIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span>
                        {subcategory.name}
                        {category && category.id !== subcategory.id
                          ? ` › ${category.name}`
                          : ""}
                      </span>
                    </p>
                  )}
                  {/* Source is income's equivalent of a category, so it uses
                      the same tag icon. They never collide: category is
                      expense-only. */}
                  {tx.type === "income" && (
                    <p className="flex items-center gap-2">
                      <TagIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span>{incomeSourceMeta(incomeSourceOf(tx)).label}</span>
                    </p>
                  )}
                  {whoseMoneyLabel(tx, (n) => formatMoney(n, "")) && (
                    <p className="flex items-center gap-2">
                      <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span>
                        {whoseMoneyLabel(tx, (n) => formatMoney(n, ""))}
                        {isSplitExpense(tx) &&
                          ` · ${formatMoney(ownShare(tx), "")} yours`}
                      </span>
                    </p>
                  )}
                  {tx.note && tx.type !== "income" && (
                    <p className="flex items-start gap-2">
                      <StickyNoteIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="whitespace-pre-wrap text-muted-foreground">
                        {tx.note}
                      </span>
                    </p>
                  )}
                  {paidRows.length > 0 && (
                    <div className="rounded-field border">
                      <p className="flex items-center gap-2 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                        <CheckCheckIcon className="size-4 shrink-0" />
                        {allSettled ? "Settled" : "Paid"} {paidRows.length}{" "}
                        {paidRows.length === 1 ? "item" : "items"}
                      </p>
                      <ul className="divide-y">
                        {paidRows.map(({ debt: d, amount, settled }) => (
                          <li
                            key={d.id}
                            className="flex items-start justify-between gap-3 px-3 py-2"
                          >
                            <span className="min-w-0 break-words">
                              {d.note || d.personName}
                              {!allSettled && (
                                <span className="block text-xs text-muted-foreground">
                                  {settled ? "Settled" : "This month's payment"}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">
                              {formatMoney(amount, "neutral")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                {/* docs/ui-patterns.md, Detail sheet. A transaction has
                    nothing to archive, so the row below the divider carries
                    Delete alone, kept on the right where Delete sits in every
                    other sheet. */}
                {!isReadOnly && (
                  <div className="pt-1">
                    <Button
                      size="lg"
                      className="w-full gap-2"
                      onClick={() => {
                        setSelectedTx(null);
                        openEdit(tx.id);
                      }}
                    >
                      <PencilIcon /> Edit
                    </Button>
                    <div className="mt-4 flex items-center justify-end border-t border-border pt-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-mr-2 gap-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => {
                          setSelectedTx(null);
                          setDeleteTarget(tx);
                        }}
                      >
                        <TrashIcon /> Delete
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Delete Confirm Dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {/* Names the thing, as Android and iOS do: "Delete Groceries?" */}
              {deleteTarget
                ? `Delete ${txRowTitle(deleteTarget, categoryMap)}?`
                : "Delete transaction?"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              It leaves your history, and your account balance moves back as if
              it never happened. You can&apos;t undo this.
            </p>
            <p className="text-sm text-muted-foreground">
              Your other transactions and accounts stay as they are.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive-solid" onClick={handleDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function TransactionsPageWrapper() {
  return (
    <Suspense>
      <TransactionsPage />
    </Suspense>
  );
}
