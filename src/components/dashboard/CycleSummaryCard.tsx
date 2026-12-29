import {
  ArrowUpIcon,
  ArrowDownIcon,
  ArrowUpRightIcon,
  ArrowDownRightIcon,
  TriangleAlertIcon,
  GiftIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { SpendMeter } from "@/components/common/SpendMeter";
import {
  deltaView,
  heldLine,
  heroDelta,
  summaryMoney,
} from "@/lib/cycleSummary";

/**
 * The cycle summary — one hero figure with two supporting ones.
 *
 * Shared by the live dashboard and the landing-page mock so the marketing
 * screenshot can never drift from the product it is advertising. Purely
 * presentational: every number arrives as a prop.
 */

const money = summaryMoney;

export function Delta({
  current,
  prev,
  direction = "expense",
  showZero,
}: {
  current: number;
  prev: number | undefined;
  direction?: "expense" | "income";
  showZero?: boolean;
}) {
  const view = deltaView(current, prev, direction, showZero);
  if (!view) return null;
  if (view.kind === "new" || view.kind === "same") {
    return (
      <span className="block text-xs tabular-nums text-muted-foreground">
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
}

/**
 * A footer line that becomes a link when it has somewhere to go. Keeping the
 * decision here means the three rows share one hover treatment rather than
 * each growing its own.
 */
function FooterRow({
  href,
  className,
  children,
}: {
  href?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const inner = cn("flex items-center gap-2", className);
  return href ? (
    <Link href={href} className={cn(inner, "transition-colors hover:brightness-125")}>
      {children}
    </Link>
  ) : (
    <div className={inner}>{children}</div>
  );
}

export interface CycleSummaryProps {
  remaining: number;
  income: number;
  expenses: number;
  hasPrev?: boolean;
  prevRemaining?: number;
  prevIncome?: number;
  prevExpenses?: number;
  /**
   * Money in that isn't income — loans taken and savings withdrawn this cycle.
   * Reported on its own line so a cycle funded by borrowing can't read as a
   * cycle funded by earning. Omit or pass 0 to hide the line.
   */
  borrowed?: number;
  /** Labels the line precisely when it's only one of the two. */
  borrowedLabel?: string;
  /** Gifts within `income`, so a Raya month doesn't read as a raise. */
  gifts?: number;
  /**
   * Money collected on someone else's behalf, and what's been paid out of it.
   * Shown whenever anything was held, including once it's all spent — a
   * balance that silently disappears at zero looks like a bug, and going
   * past zero means own money went out as spending-for-others and so never
   * reached the expenses figure above.
   */
  heldForOthers?: { held: number; paid: number; left: number };
  /**
   * Where each footer line leads. Omitted on the landing-page mock, which is
   * a picture of the product rather than the product, so the rows stay inert
   * there and become links in the app.
   */
  hrefs?: { borrowed?: string; gifts?: string; held?: string };
}

export function CycleSummaryCard({
  remaining,
  income,
  expenses,
  hasPrev = false,
  prevRemaining,
  prevIncome,
  prevExpenses,
  borrowed = 0,
  borrowedLabel = "Borrowed or withdrawn this cycle",
  gifts = 0,
  heldForOthers,
  hrefs,
}: CycleSummaryProps) {
  const held = heldLine(heldForOthers);
  const spentPct = income > 0 ? (expenses / income) * 100 : null;
  const hero = heroDelta(remaining, prevRemaining, hasPrev);
  const HeroIcon = hero?.up ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Card className="overflow-hidden rounded-panel py-0">
      <CardContent className="p-0">
        {/* Hero. White like every other card: the page's warm glow already
            carries the brand. Only a short cycle tints it red, since that
            tint says something (DESIGN.md: large areas stay neutral). */}
        <div
          className={cn(
            "flex flex-col items-center gap-2 px-6 pt-6 pb-6",
            remaining < 0 &&
              "bg-gradient-to-b from-danger/10 to-transparent dark:from-danger/25",
          )}
        >
          <p className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
            {remaining >= 0 ? "Left this cycle" : "Over this cycle"}
          </p>
          <p
            className={cn(
              "text-4xl leading-none font-bold tabular-nums",
              remaining >= 0 ? "text-foreground" : "text-danger",
            )}
          >
            {money(Math.abs(remaining))}
          </p>
          {hero && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium tabular-nums",
                hero.up
                  ? "bg-success-soft text-success-strong"
                  : "bg-danger-soft text-danger-strong",
              )}
            >
              <HeroIcon className="size-3" />
              {hero.label}
            </span>
          )}
          {spentPct !== null && (
            <SpendMeter
              className="max-w-xs pt-3"
              spent={expenses}
              total={income}
              remaining={remaining}
              barClassName={spentPct >= 100 ? "bg-danger" : "bg-primary"}
            />
          )}
        </div>
        {/* Supporting, the two inputs that produced the figure above */}
        <div className="grid grid-cols-2 divide-x divide-border border-t border-border">
          {[
            {
              label: "Income",
              value: income,
              prev: prevIncome,
              direction: "income" as const,
              icon: ArrowDownRightIcon,
              tint: "bg-success-soft text-success-strong",
              color: "text-success",
            },
            {
              label: "Expenses",
              value: expenses,
              prev: prevExpenses,
              direction: "expense" as const,
              icon: ArrowUpRightIcon,
              tint: "bg-danger-soft text-danger-strong",
              color: "text-danger",
            },
          ].map(
            ({ label, value, prev, direction, icon: Icon, tint, color }) => (
              <div
                key={label}
                className="flex flex-col items-center justify-center gap-1.5 px-3 py-4 sm:flex-row sm:gap-3 sm:px-4"
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-field",
                    tint,
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 text-center sm:text-left">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p
                    className={cn(
                      "text-base font-semibold tabular-nums",
                      color,
                    )}
                  >
                    {money(value)}
                  </p>
                  {hasPrev && (
                    <div className="leading-tight">
                      <Delta
                        current={value}
                        prev={prev}
                        direction={direction}
                        showZero
                      />
                    </div>
                  )}
                </div>
              </div>
            ),
          )}
        </div>
        {borrowed > 0 && (
          <FooterRow
            href={hrefs?.borrowed}
            className="border-t border-border bg-warning-soft px-4 py-2.5">
            <TriangleAlertIcon className="size-4 shrink-0 text-warning-strong" />
            <p className="flex-1 text-xs text-warning-strong">
              {borrowedLabel}
            </p>
            <p className="text-xs font-semibold tabular-nums text-warning-strong">
              {money(borrowed)}
            </p>
          </FooterRow>
        )}
        {gifts > 0 && (
          <FooterRow
            href={hrefs?.gifts}
            className="border-t border-border px-4 py-2.5">
            <GiftIcon className="size-4 shrink-0 text-muted-foreground" />
            <p className="flex-1 text-xs text-muted-foreground">
              Income includes gifts
            </p>
            <p className="text-xs font-semibold tabular-nums text-muted-foreground">
              {money(gifts)}
            </p>
          </FooterRow>
        )}
        {held && (
          <FooterRow
            href={hrefs?.held}
            className={cn(
              "border-t border-border px-4 py-2.5",
              held.overpaid && "bg-warning-soft",
            )}
          >
            {held.overpaid ? (
              <TriangleAlertIcon className="size-4 shrink-0 text-warning-strong" />
            ) : (
              <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
            )}
            <p
              className={cn(
                "flex-1 text-xs",
                held.overpaid ? "text-warning-strong" : "text-muted-foreground",
              )}
            >
              {held.label}
            </p>
            <p
              className={cn(
                "text-xs font-semibold tabular-nums",
                held.overpaid ? "text-warning-strong" : "text-muted-foreground",
              )}
            >
              {held.amount}
            </p>
          </FooterRow>
        )}
      </CardContent>
    </Card>
  );
}
