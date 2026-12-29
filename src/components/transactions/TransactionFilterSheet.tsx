"use client";

import { useMemo, useState } from "react";
import { InfoIcon, SearchIcon } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { l1Color } from "@/lib/palette";
import { INCOME_SOURCES, incomeSourceMeta } from "@/lib/income";
import {
  PAID_FOR,
  SOURCE_GROUPS,
  TX_TYPES,
  categoryPathIds,
  makeTxMatcher,
  normalizeSources,
  sameSources,
  showsCategory,
  showsPaidFor,
  showsSource,
  withType,
  type TxFilters,
} from "@/lib/txFilters";
import type { Account, Category, Transaction } from "@/lib/types";

const L1_ORDER: Record<string, number> = { needs: 0, wants: 1, savings: 2 };

/** Same pill as the transaction form's Category and Source pickers. */
function Pill({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 px-3 py-2 pointer-coarse:min-h-11 rounded-full text-sm border transition-colors",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label className="block">{label}</Label>
      {children}
    </div>
  );
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Bumped by the parent on every open, so the draft starts from `value`. */
  session: number;
  value: TxFilters;
  /** What Reset goes back to: no filters, this cycle. */
  defaults: TxFilters;
  onApply: (f: TxFilters) => void;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  categoryMap: Record<string, Category>;
}

export function TransactionFilterSheet({
  open,
  onOpenChange,
  session,
  ...rest
}: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        // Same shape as the add-transaction sheet: full-screen on mobile
        // (covering the app header), a regular bottom sheet from sm up.
        // z-[65] clears the mobile header (z-60) and the floating nav (z-50).
        className="z-[65] h-dvh! max-h-none gap-0 rounded-none p-0 sm:h-auto! sm:max-h-[92vh] sm:rounded-t-sheet sm:mx-auto sm:max-w-xl"
      >
        <FilterBody
          key={session}
          {...rest}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

function FilterBody({
  value,
  defaults,
  onApply,
  onClose,
  transactions,
  accounts,
  categories,
  categoryMap,
}: Omit<Props, "open" | "onOpenChange" | "session"> & { onClose: () => void }) {
  // Changes stay a draft until "Show": the count below says what you'll get
  // before you leave the sheet, so you never land on an empty list.
  const [draft, setDraft] = useState<TxFilters>(value);
  const set = (patch: Partial<TxFilters>) =>
    setDraft((d) => ({ ...d, ...patch }));

  const matchCount = useMemo(() => {
    const match = makeTxMatcher(draft, categories, categoryMap);
    return transactions.filter(match).length;
  }, [draft, transactions, categories, categoryMap]);

  const l1s = useMemo(
    () =>
      categories
        .filter((c) => c.level === 1)
        .sort(
          (a, b) =>
            (L1_ORDER[a.type ?? ""] ?? 9) - (L1_ORDER[b.type ?? ""] ?? 9),
        ),
    [categories],
  );
  const childrenOf = (id: string) =>
    categories
      .filter((c) => c.parentId === id)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  // The picked category's chain, root first: [L1, L2?, L3?]
  const path =
    draft.category === "all"
      ? []
      : categoryPathIds(categoryMap, draft.category);
  const [pathL1, pathL2] = path;
  const l2s = pathL1 ? childrenOf(pathL1) : [];
  const l3s = pathL2 ? childrenOf(pathL2) : [];

  const norm = normalizeSources(draft.sources);
  const singleSource = norm.length === 1 ? incomeSourceMeta(norm[0]) : null;
  const activeGroup = SOURCE_GROUPS.find((g) => sameSources(g.sources, norm));

  return (
    <>
      <SheetHeader className="border-b shrink-0 pt-[max(1rem,calc(env(safe-area-inset-top)+0.5rem))] sm:pt-4">
        <SheetTitle>Filters</SheetTitle>
      </SheetHeader>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-6">
        {/* Search */}
        <label className="flex h-8 pointer-coarse:h-11 items-center gap-2 rounded-full border border-input bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={draft.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Search notes, categories, amounts"
            aria-label="Search transactions"
            className="w-full bg-transparent text-sm pointer-coarse:text-base outline-none placeholder:text-muted-foreground"
          />
        </label>

        <Section label="Type">
          <div className="flex flex-wrap gap-2">
            {TX_TYPES.map((t) => (
              <Pill
                key={t.value}
                selected={draft.type === t.value}
                onClick={() => setDraft((d) => withType(d, t.value))}
              >
                {t.label}
              </Pill>
            ))}
          </div>
        </Section>

        {accounts.length > 1 && (
          <Section label="Account">
            <div className="flex flex-wrap gap-2">
              <Pill
                selected={draft.account === "all"}
                onClick={() => set({ account: "all" })}
              >
                All accounts
              </Pill>
              {accounts.map((a) => (
                <Pill
                  key={a.id}
                  selected={draft.account === a.id}
                  onClick={() => set({ account: a.id })}
                >
                  {a.name}
                </Pill>
              ))}
            </div>
          </Section>
        )}

        {/* Category, one level at a time like the transaction form, and
            carrying the form's three labels so a level reads the same in
            both places. Only expenses have a category, so this gives way to
            Source for income. */}
        {showsCategory(draft.type) && l1s.length > 0 && (
          <>
            <Section label="Category">
              <div className="flex flex-wrap gap-2">
                <Pill
                  selected={draft.category === "all"}
                  onClick={() => set({ category: "all" })}
                >
                  All categories
                </Pill>
                {l1s.map((c) => (
                  <Pill
                    key={c.id}
                    selected={pathL1 === c.id}
                    onClick={() => set({ category: c.id })}
                  >
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: l1Color(c.type) }}
                    />
                    {c.name}
                  </Pill>
                ))}
              </div>
            </Section>
            {pathL1 && l2s.length > 0 && (
              <Section label="Subcategory">
                <div className="flex flex-wrap gap-2">
                  <Pill
                    selected={draft.category === pathL1}
                    onClick={() => set({ category: pathL1 })}
                  >
                    All in {categoryMap[pathL1]?.name}
                  </Pill>
                  {l2s.map((c) => (
                    <Pill
                      key={c.id}
                      selected={pathL2 === c.id}
                      onClick={() => set({ category: c.id })}
                    >
                      {c.name}
                    </Pill>
                  ))}
                </div>
              </Section>
            )}
            {pathL2 && l3s.length > 0 && (
              <Section label="Item">
                <div className="flex flex-wrap gap-2">
                  <Pill
                    selected={draft.category === pathL2}
                    onClick={() => set({ category: pathL2 })}
                  >
                    All in {categoryMap[pathL2]?.name}
                  </Pill>
                  {l3s.map((c) => (
                    <Pill
                      key={c.id}
                      selected={draft.category === c.id}
                      onClick={() => set({ category: c.id })}
                    >
                      {c.name}
                    </Pill>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}

        {/* Expenses paid for someone else stay out of budgets and spending
            totals; this splits them out the same way. */}
        {showsPaidFor(draft.type) && (
          <Section label="Whose money?">
            <div className="flex flex-wrap gap-2">
              {PAID_FOR.map((p) => (
                <Pill
                  key={p.value}
                  selected={draft.paidFor === p.value}
                  onClick={() => set({ paidFor: p.value })}
                >
                  {p.label}
                </Pill>
              ))}
            </div>
          </Section>
        )}

        {showsSource(draft.type) && (
          <Section label="Source">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Pill
                  selected={norm.length === 0}
                  onClick={() => set({ sources: [] })}
                >
                  All sources
                </Pill>
                {SOURCE_GROUPS.map((g) => (
                  <Pill
                    key={g.label}
                    selected={activeGroup === g}
                    onClick={() => set({ sources: g.sources })}
                  >
                    {g.label}
                  </Pill>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {INCOME_SOURCES.map((s) => (
                  <Pill
                    key={s.value}
                    // A combination from a home summary link (borrowed +
                    // withdrawn) shows every member as picked.
                    selected={!activeGroup && norm.includes(s.value)}
                    onClick={() => set({ sources: [s.value] })}
                  >
                    {s.label}
                  </Pill>
                ))}
              </div>
              {/* Same wording as the form, so a source means one thing. */}
              {(singleSource || activeGroup) && (
                <p className="flex items-start gap-2 text-xs text-muted-foreground">
                  {singleSource && !singleSource.isIncome && (
                    <InfoIcon className="size-3.5 shrink-0 mt-px" />
                  )}
                  <span>
                    {singleSource
                      ? singleSource.hint
                      : activeGroup!.sources
                          .map((s) => incomeSourceMeta(s).label)
                          .join(", ")}
                  </span>
                </p>
              )}
            </div>
          </Section>
        )}

        <Section label="Dates">
          <div className="grid grid-cols-2 gap-2">
            {(["from", "to"] as const).map((k) => (
              <label
                key={k}
                className="flex h-8 pointer-coarse:h-11 items-center gap-2 rounded-field border border-input bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
              >
                <span className="text-xs text-muted-foreground shrink-0">
                  {k === "from" ? "From" : "To"}
                </span>
                <input
                  type="date"
                  value={draft[k]}
                  onChange={(e) => set({ [k]: e.target.value })}
                  className="text-sm pointer-coarse:text-base bg-transparent outline-none w-full [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                />
              </label>
            ))}
          </div>
        </Section>
      </div>

      <SheetFooter className="mt-0 flex-row border-t pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => setDraft(defaults)}
        >
          Reset
        </Button>
        <Button
          className="flex-1"
          // Never disabled: Reset early in a cycle can legitimately match
          // nothing, and that still has to be applyable.
          onClick={() => {
            onApply(draft);
            onClose();
          }}
        >
          {`Show ${matchCount} transaction${matchCount === 1 ? "" : "s"}`}
        </Button>
      </SheetFooter>
    </>
  );
}
