"use client";

import { Card, CardContent } from "@/components/ui/card";
import { formatRinggit, itemSummary } from "@/lib/txList";
import type { Transaction } from "@/lib/types";

/**
 * The top of Transactions when it is narrowed to one thing (a category or a
 * search): what it cost and how often. Unnarrowed, the list itself is the
 * answer, so nothing is drawn; a "Last added" card only repeated the newest
 * row below it. Android and iOS draw the same card.
 */
export function TransactionsHeadline({
  focus,
  periodLabel,
  filtered,
}: {
  /** What the list is narrowed to ("Groceries", "“lunch”"), or null. */
  focus: string | null;
  periodLabel: string;
  filtered: Transaction[];
}) {
  if (!focus) return null;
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
