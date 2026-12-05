import { spendMeterView } from "@/lib/cycleSummary";
import { cn } from "@/lib/utils";

/**
 * Progress of spend against a total.
 *
 * Shared because /home and /budget each had their own copy, and both rounded
 * a non-zero remainder away — "0% left" printed directly under "RM 16.97
 * remaining" reads as a contradiction. Neither handled overspend either: a
 * negative remainder still showed "0% left" rather than saying it went over.
 */
export function SpendMeter({
  spent,
  total,
  remaining,
  barClassName,
  className,
}: {
  spent: number;
  total: number;
  remaining: number;
  barClassName?: string;
  className?: string;
}) {
  const view = spendMeterView(spent, total, remaining);
  if (!view) return null;
  return (
    <div className={cn("w-full space-y-2", className)}>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            barClassName ?? (view.over ? "bg-danger" : "bg-primary"),
          )}
          style={{ width: `${view.fill}%` }}
        />
      </div>
      <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>{view.spentLabel}</span>
        {/* Left is the headline and spent the supporting fact (DESIGN.md,
            Numbers), so left carries the weight while both keep their place
            under the part of the bar they describe. */}
        <span
          className={cn(
            "font-medium",
            view.over ? "text-danger" : "text-foreground",
          )}
        >
          {view.leftLabel}
        </span>
      </div>
    </div>
  );
}
