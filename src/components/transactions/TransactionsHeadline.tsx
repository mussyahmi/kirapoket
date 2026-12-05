"use client";

import { format, parseISO } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import {
  formatRinggit,
  itemSummary,
  lastAdded,
  relativeDay,
  txRowAmount,
  txRowTitle,
  UNKNOWN_ACCOUNT,
} from "@/lib/txList";
import type { Account, Category, Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The top of Transactions, answering what the owner opens it for
 * (docs/superpowers/specs/2026-12-06-transactions-headline-design.md):
 * narrowed to one thing, what it cost and how often; otherwise, where you
 * left off. Android and iOS draw the same two cards.
 */
export function TransactionsHeadline({
  focus,
  periodLabel,
  filtered,
  all,
  accounts,
  categoryMap,
  onOpen,
}: {
  /** What the list is narrowed to ("Groceries", "“lunch”"), or null. */
  focus: string | null;
  periodLabel: string;
  filtered: Transaction[];
  all: Transaction[];
  accounts: Account[];
  categoryMap: Record<string, Category>;
  onOpen: (tx: Transaction) => void;
}) {
  if (focus) {
    const s = itemSummary(filtered);
    if (!s) return null;
    return (
      <Card className="py-0">
        <CardContent className="space-y-1 p-6">
          <p className="text-4xl leading-none font-bold tabular-nums">
            {formatRinggit(s.total)}
          </p>
          <p className="pt-1 text-sm text-foreground">
            on {focus} · {periodLabel.toLowerCase()}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">{s.label}</p>
        </CardContent>
      </Card>
    );
  }

  const tx = lastAdded(all, createdMs);
  if (!tx) return null;
  const today = format(new Date(), "yyyy-MM-dd");
  const day = relativeDay(tx.date, today) ?? format(parseISO(tx.date), "EEE, d MMM");
  const time = tx.time ? format(parseISO(`${tx.date}T${tx.time}`), "h:mm a") : null;
  const account = accounts.find((a) => a.id === tx.accountId)?.name ?? UNKNOWN_ACCOUNT;
  return (
    <Card className="py-0">
      <button
        type="button"
        onClick={() => onOpen(tx)}
        className="w-full space-y-1 rounded-xl px-6 py-4 text-left transition-colors duration-300 hover:bg-muted/50"
      >
        <p className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
          Last added
        </p>
        <div className="flex items-baseline justify-between gap-3">
          <span className="truncate text-base font-medium">
            {txRowTitle(tx, categoryMap)}
          </span>
          <span
            className={cn(
              "shrink-0 text-base font-semibold tabular-nums",
              tx.type === "income" && "text-success",
            )}
          >
            {txRowAmount(tx)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {[time ? `${day}, ${time}` : day, account].join(" · ")}
        </p>
      </button>
    </Card>
  );
}

/** When the row was saved, in ms; undefined on rows from before it was kept. */
function createdMs(t: Transaction): number | undefined {
  const c = t.createdAt as unknown;
  if (!c) return undefined;
  if (typeof c === "string") {
    const ms = Date.parse(c);
    return Number.isNaN(ms) ? undefined : ms;
  }
  if (typeof c === "object" && c !== null && "toMillis" in c) {
    return (c as { toMillis: () => number }).toMillis();
  }
  return undefined;
}
