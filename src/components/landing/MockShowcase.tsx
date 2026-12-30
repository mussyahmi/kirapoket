"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  BatteryFull,
  Banknote,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  Download,
  HandCoins,
  MoreHorizontal,
  Plus,
  RotateCcw,
  SignalHigh,
  SlidersHorizontal,
  Tags,
  Wallet,
  Wifi,
} from "lucide-react";
import { CycleSummaryCard } from "@/components/dashboard/CycleSummaryCard";
import { SpendMeter } from "@/components/common/SpendMeter";
import { L1_COLOR, tint } from "@/lib/palette";
import { cn } from "@/lib/utils";

/* ────────────────────────────────────────────────────────────────────────────
   One invented household, shown across four screens.

   Every figure below is made up, and they are made up *consistently*: the
   cycle total on Home is the sum of the category tree on Budget, which is the
   sum of the day groups on Transactions, and the car insurance sitting in
   "Due before payday" is the Aiman debt on Debts. A showcase whose numbers
   contradict each other between screens is the fastest way to look like a
   mock-up rather than a product.

   Nothing here comes from a real ledger.
   ──────────────────────────────────────────────────────────────────────────── */

const CYCLE = "25 Sep – 24 Oct 2026";
const INCOME = 4500;
const EXPENSES = 2310;

const MOCK_PIE = [
  { label: "Needs", value: 1460, color: L1_COLOR.needs },
  { label: "Wants", value: 550, color: L1_COLOR.wants },
  { label: "Savings", value: 300, color: L1_COLOR.savings },
];
const MOCK_PIE_TOTAL = MOCK_PIE.reduce((s, d) => s + d.value, 0);

// No colour here: the real Accounts card is a plain balance list. The dot
// encoded account *type*, which told the user nothing when their accounts were
// mostly one type — see the note on the home card.
const MOCK_ACCOUNTS = [
  { name: "Maybank", balance: "RM 2,840.00" },
  { name: "Touch 'n Go", balance: "RM 150.00" },
  { name: "Tabung ASB", balance: "RM 4,200.00" },
];

type MockDelta = { direction: "up" | "down"; amount: string; color: string };

const down = (amount: string): MockDelta => ({
  direction: "down",
  amount,
  color: "text-success",
});
const up = (amount: string): MockDelta => ({
  direction: "up",
  amount,
  color: "text-danger",
});

const MOCK_L1: {
  label: string;
  spent: string;
  dot: string;
  border: string;
  delta?: MockDelta;
  l2: {
    name: string;
    spent: string;
    delta?: MockDelta;
    l3: { name: string; spent: string; delta?: MockDelta }[];
  }[];
}[] = [
  {
    label: "Needs",
    spent: "RM 1,460.00",
    dot: L1_COLOR.needs,
    border: tint(L1_COLOR.needs, 40),
    delta: down("RM 180"),
    l2: [
      {
        name: "Food & Drinks",
        spent: "RM 980.00",
        delta: down("RM 130"),
        l3: [
          { name: "Groceries", spent: "RM 610.00", delta: down("RM 90") },
          { name: "Work Meals", spent: "RM 370.00", delta: down("RM 40") },
        ],
      },
      {
        name: "Transport",
        spent: "RM 480.00",
        delta: down("RM 50"),
        l3: [
          { name: "Fuel", spent: "RM 330.00", delta: down("RM 50") },
          { name: "Parking & Toll", spent: "RM 150.00" },
        ],
      },
    ],
  },
  {
    label: "Wants",
    spent: "RM 550.00",
    dot: L1_COLOR.wants,
    border: tint(L1_COLOR.wants, 40),
    delta: up("RM 35"),
    l2: [
      {
        name: "Dining Out",
        spent: "RM 505.00",
        delta: up("RM 50"),
        l3: [
          { name: "Restaurants", spent: "RM 330.00", delta: up("RM 35") },
          { name: "Cafes", spent: "RM 175.00", delta: up("RM 15") },
        ],
      },
      {
        name: "Subscriptions",
        spent: "RM 45.00",
        delta: down("RM 15"),
        l3: [
          { name: "Spotify", spent: "RM 17.90" },
          { name: "Netflix", spent: "RM 27.10" },
        ],
      },
    ],
  },
  {
    label: "Savings",
    spent: "RM 300.00",
    dot: L1_COLOR.savings,
    border: tint(L1_COLOR.savings, 40),
    l2: [
      {
        name: "Goals",
        spent: "RM 300.00",
        l3: [
          { name: "Emergency Fund", spent: "RM 200.00" },
          { name: "Travel", spent: "RM 100.00" },
        ],
      },
    ],
  },
];

type MockTx = {
  name: string;
  sub: string;
  amount: string;
  kind: "income" | "expense" | "transfer";
};

const MOCK_DAYS: { group: string; net: string; txs: MockTx[] }[] = [
  {
    group: "Today",
    net: "-RM 28.50",
    txs: [
      {
        name: "Work Meals",
        sub: "Maybank · Office lunch",
        amount: "-RM 18.50",
        kind: "expense",
      },
      {
        name: "Parking & Toll",
        sub: "Maybank · MRT Sungai Buloh",
        amount: "-RM 10.00",
        kind: "expense",
      },
    ],
  },
  {
    group: "Yesterday",
    net: "+RM 4,472.40",
    txs: [
      {
        name: "Salary",
        sub: "Maybank",
        amount: "+RM 4,500.00",
        kind: "income",
      },
      {
        name: "Cafes",
        sub: "Touch 'n Go · ZUS Coffee",
        amount: "-RM 27.60",
        kind: "expense",
      },
    ],
  },
  {
    group: "Monday, 20 October 2026",
    net: "-RM 264.20",
    txs: [
      {
        name: "Groceries",
        sub: "Maybank · Lotus's",
        amount: "-RM 184.20",
        kind: "expense",
      },
      {
        name: "Fuel",
        sub: "Maybank · Petronas",
        amount: "-RM 80.00",
        kind: "expense",
      },
      {
        name: "Transfer",
        sub: "Maybank → Tabung ASB",
        amount: "RM 200.00",
        kind: "transfer",
      },
    ],
  },
  {
    group: "Friday, 17 October 2026",
    net: "-RM 112.90",
    txs: [
      {
        name: "Restaurants",
        sub: "Maybank · Nando's",
        amount: "-RM 68.90",
        kind: "expense",
      },
      {
        name: "Groceries",
        sub: "Touch 'n Go · 99 Speedmart",
        amount: "-RM 26.10",
        kind: "expense",
      },
      {
        name: "Subscriptions",
        sub: "Maybank · Spotify",
        amount: "-RM 17.90",
        kind: "expense",
      },
    ],
  },
];

const MOCK_DUE = [
  {
    name: "Internet bill",
    when: "2 days overdue",
    amount: "RM 120.00",
    overdue: true,
    sub: null as string | null,
  },
  {
    name: "Car insurance",
    when: "Aiman · Due tomorrow",
    amount: "RM 300.00",
    overdue: false,
    sub: "RM 900.00 left in total",
  },
];

// Budgets. `spent` repeats the figures above, so the two screens agree.
const MOCK_BUDGET: {
  label: string;
  dot: string;
  border: string;
  spent: string;
  budget: string;
  over?: boolean;
  l2: {
    name: string;
    spent: string;
    budget: string;
    /** Width of the bar, already clamped at 100. */
    pct: number;
    left: string;
    over?: boolean;
    l3: { name: string; spent: string; budget: string; left: string; over?: boolean }[];
  }[];
}[] = [
  {
    label: "Needs",
    dot: L1_COLOR.needs,
    border: tint(L1_COLOR.needs, 40),
    spent: "RM 1,460.00",
    budget: "RM 1,900.00",
    l2: [
      {
        name: "Food & Drinks",
        spent: "RM 980.00",
        budget: "RM 1,100.00",
        pct: 89,
        left: "RM 120.00 left",
        l3: [
          {
            name: "Groceries",
            spent: "RM 610.00",
            budget: "RM 700.00",
            left: "(RM 90.00 left)",
          },
          {
            name: "Work Meals",
            spent: "RM 370.00",
            budget: "RM 400.00",
            left: "(RM 30.00 left)",
          },
        ],
      },
      {
        name: "Transport",
        spent: "RM 480.00",
        budget: "RM 800.00",
        pct: 60,
        left: "RM 320.00 left",
        l3: [
          {
            name: "Fuel",
            spent: "RM 330.00",
            budget: "RM 550.00",
            left: "(RM 220.00 left)",
          },
          {
            name: "Parking & Toll",
            spent: "RM 150.00",
            budget: "RM 250.00",
            left: "(RM 100.00 left)",
          },
        ],
      },
    ],
  },
  {
    label: "Wants",
    dot: L1_COLOR.wants,
    border: tint(L1_COLOR.wants, 40),
    spent: "RM 550.00",
    budget: "RM 510.00",
    over: true,
    l2: [
      {
        name: "Dining Out",
        spent: "RM 505.00",
        budget: "RM 450.00",
        pct: 100,
        left: "RM 55.00 over",
        over: true,
        l3: [
          {
            name: "Restaurants",
            spent: "RM 330.00",
            budget: "RM 300.00",
            left: "(RM 30.00 over)",
            over: true,
          },
          {
            name: "Cafes",
            spent: "RM 175.00",
            budget: "RM 150.00",
            left: "(RM 25.00 over)",
            over: true,
          },
        ],
      },
      {
        name: "Subscriptions",
        spent: "RM 45.00",
        budget: "RM 60.00",
        pct: 75,
        left: "RM 15.00 left",
        l3: [
          {
            name: "Spotify",
            spent: "RM 17.90",
            budget: "RM 25.00",
            left: "(RM 7.10 left)",
          },
          {
            name: "Netflix",
            spent: "RM 27.10",
            budget: "RM 35.00",
            left: "(RM 7.90 left)",
          },
        ],
      },
    ],
  },
  {
    label: "Savings",
    dot: L1_COLOR.savings,
    border: tint(L1_COLOR.savings, 40),
    spent: "RM 300.00",
    budget: "RM 700.00",
    l2: [
      {
        name: "Goals",
        spent: "RM 300.00",
        budget: "RM 700.00",
        pct: 43,
        left: "RM 400.00 left",
        l3: [
          {
            name: "Emergency Fund",
            spent: "RM 200.00",
            budget: "RM 500.00",
            left: "(RM 300.00 left)",
          },
          {
            name: "Travel",
            spent: "RM 100.00",
            budget: "RM 200.00",
            left: "(RM 100.00 left)",
          },
        ],
      },
    ],
  },
];

const MOCK_DEBTS: {
  person: string;
  direction: "i_owe" | "they_owe";
  amount: string;
  original?: string;
  note: string;
  date: string;
  due?: string;
  plan?: string;
  settled?: string;
}[] = [
  {
    person: "Aiman",
    direction: "i_owe",
    amount: "RM 900.00",
    original: "RM 1,200.00",
    note: "Car insurance, paid it for me",
    date: "12 Sep 2026",
    due: "25 Oct 2026",
    plan: "RM 300.00/month · 3 left",
  },
  {
    person: "Hafiz",
    direction: "they_owe",
    amount: "RM 180.00",
    note: "Concert tickets",
    date: "3 Oct 2026",
  },
  {
    person: "Sofea",
    direction: "they_owe",
    amount: "RM 60.00",
    note: "Lunch, split bill",
    date: "18 Oct 2026",
  },
  {
    person: "Zaki",
    direction: "they_owe",
    amount: "RM 250.00",
    note: "Badminton court booking",
    date: "5 Aug 2026",
    settled: "2 Sep 2026",
  },
  {
    person: "Aiman",
    direction: "i_owe",
    amount: "RM 400.00",
    note: "Flight ticket",
    date: "14 Jul 2026",
    settled: "28 Jul 2026",
  },
];

/* ─── Shared bits of the fake chrome ──────────────────────────────────────── */

function MockCard({
  children,
  title,
  subtitle,
  action,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-card bg-card py-5 text-sm text-card-foreground ring-1 ring-foreground/10">
      {title && (
        <div className="flex items-start justify-between gap-2 px-5 pb-3">
          <div className="min-w-0">
            <p className="font-heading text-base leading-snug font-medium">
              {title}
            </p>
            {subtitle && (
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            )}
          </div>
          {action}
        </div>
      )}
      <div className="px-5">{children}</div>
    </div>
  );
}

/** The `h1` + action row every inner page opens with. */
function MockPageHeader({
  title,
  action,
}: {
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <p className="font-heading text-xl font-semibold">{title}</p>
      {action}
    </div>
  );
}

function MockOutlineButton({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-8 shrink-0 items-center gap-2 rounded-full border border-border px-3 text-sm font-medium">
      {children}
    </span>
  );
}

function MockDelta({ delta }: { delta?: MockDelta }) {
  return (
    <span
      className={`inline-flex w-20 items-center justify-end gap-0.5 text-xs tabular-nums ${delta?.color ?? ""}`}
    >
      {delta &&
        (delta.direction === "up" ? (
          <ArrowUp className="size-3" />
        ) : (
          <ArrowDown className="size-3" />
        ))}
      {delta?.amount ?? ""}
    </span>
  );
}

/* ─── Screen 1: Home ──────────────────────────────────────────────────────── */

function HomeScreen() {
  return (
    <>
      {/* cycle selector */}
      <div className="flex items-center justify-between px-1">
        <ChevronLeft className="size-4 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">{CYCLE}</p>
        <MockOutlineButton>
          <Download className="size-3.5" /> Report
        </MockOutlineButton>
      </div>

      {/* summary, literally the same component the dashboard renders,
          so the marketing shot cannot drift from the product */}
      <CycleSummaryCard
        remaining={INCOME - EXPENSES}
        income={INCOME}
        expenses={EXPENSES}
        hasPrev
        prevRemaining={1845}
        prevIncome={4300}
        prevExpenses={2455}
      />

      {/* due before payday, the card 0.19 added */}
      <MockCard
        title="Due before payday"
        action={
          <CalendarClock className="size-4 shrink-0 text-muted-foreground" />
        }
      >
        <div className="space-y-3">
          {MOCK_DUE.map(({ name, when, amount, overdue, sub }) => (
            <div key={name} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm text-foreground">{name}</p>
                <p
                  className={
                    overdue
                      ? "text-xs font-medium text-danger"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {when}
                  {sub ? ` · ${sub}` : ""}
                </p>
              </div>
              <p
                className={cn(
                  "shrink-0 text-sm font-semibold tabular-nums",
                  overdue && "text-danger",
                )}
              >
                {amount}
              </p>
            </div>
          ))}
        </div>
      </MockCard>

      {/* accounts */}
      <MockCard
        title="Accounts"
        action={<Wallet className="size-4 shrink-0 text-muted-foreground" />}
      >
        <div className="space-y-3">
          {MOCK_ACCOUNTS.map(({ name, balance }) => (
            <div key={name} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm text-foreground">
                {name}
              </span>
              <span className="shrink-0 text-sm font-medium tabular-nums">
                {balance}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-border pt-2">
            <span className="text-sm font-medium">Total</span>
            <span className="text-sm font-semibold tabular-nums">
              RM 7,190.00
            </span>
          </div>
        </div>
      </MockCard>

      {/* spending by category */}
      <MockCard title="Spending by Category" subtitle="vs previous full cycle">
        <div className="space-y-4">
          <div className="space-y-3 border-b border-border pb-3">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
              {MOCK_PIE.map(({ color, value, label }) => (
                <span
                  key={label}
                  style={{
                    width: `${(value / MOCK_PIE_TOTAL) * 100}%`,
                    backgroundColor: color,
                  }}
                />
              ))}
            </div>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
              {MOCK_PIE.map(({ label, value, color }) => (
                <div key={label} className="flex items-center gap-2 text-xs">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span>
                    {label} {Math.round((value / MOCK_PIE_TOTAL) * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
          {MOCK_L1.map(({ label, spent, dot, border, delta, l2 }) => (
            <div key={label} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: dot }}
                  />
                  <span className="text-sm font-semibold">{label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-sm tabular-nums">{spent}</span>
                  <MockDelta delta={delta} />
                </span>
              </div>
              <div
                className="space-y-2 border-l-2 pl-4"
                style={{ borderColor: border }}
              >
                {l2.map(({ name, spent: l2spent, delta: l2delta, l3 }) => (
                  <div key={name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="min-w-0 truncate">{name}</span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="tabular-nums">{l2spent}</span>
                        <MockDelta delta={l2delta} />
                      </span>
                    </div>
                    {l3.length > 0 && (
                      <div className="space-y-0.5 border-l border-border pl-3">
                        {l3.map(
                          ({ name: l3name, spent: l3spent, delta: l3delta }) => (
                            <div
                              key={l3name}
                              className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
                            >
                              <span className="min-w-0 truncate">{l3name}</span>
                              <span className="flex shrink-0 items-center gap-3">
                                <span className="tabular-nums">{l3spent}</span>
                                <MockDelta delta={l3delta} />
                              </span>
                            </div>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </MockCard>
    </>
  );
}

/* ─── Screen 2: Transactions ──────────────────────────────────────────────── */

function TransactionsScreen() {
  return (
    <>
      <MockPageHeader
        title="Transactions"
        action={
          <MockOutlineButton>
            <Download className="size-3.5" /> Export
          </MockOutlineButton>
        }
      />

      <div className="space-y-3">
        <div className="flex gap-2">
          <span className="flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-field border border-border bg-background px-3 text-sm">
            <span className="truncate">{CYCLE}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </span>
          <span className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border px-3 text-sm font-medium">
            <SlidersHorizontal className="size-3.5" /> Filters
          </span>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          28 transactions · 2,310.00 out · 4,500.00 in
        </p>
      </div>

      {MOCK_DAYS.map(({ group, net, txs }) => (
        <div key={group}>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">{group}</p>
            <p
              className={cn(
                "text-xs font-semibold tabular-nums",
                net.startsWith("+") ? "text-success" : "text-danger",
              )}
            >
              {net}
            </p>
          </div>
          <div className="overflow-hidden rounded-card bg-card ring-1 ring-foreground/10">
            <div className="divide-y divide-border">
              {txs.map(({ name, sub, amount, kind }) => (
                <div key={name + sub} className="flex items-center gap-3 px-4 py-3">
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full",
                      kind === "income"
                        ? "bg-success-soft text-success-strong"
                        : kind === "transfer"
                          ? "bg-info-soft text-info-strong"
                          : "bg-danger-soft text-danger-strong",
                    )}
                  >
                    {kind === "income" ? (
                      <ArrowDownRight className="size-4" />
                    ) : kind === "transfer" ? (
                      <ArrowLeftRight className="size-4" />
                    ) : (
                      <ArrowUpRight className="size-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {sub}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-sm font-semibold tabular-nums",
                      kind === "income"
                        ? "text-success"
                        : kind === "transfer"
                          ? "text-info"
                          : "text-danger",
                    )}
                  >
                    {amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

/* ─── Screen 3: Budget ────────────────────────────────────────────────────── */

function BudgetScreen() {
  return (
    <>
      <MockPageHeader title="Budget" />

      <MockCard title="This cycle" subtitle={CYCLE}>
        <div className="space-y-3">
          <div className="overflow-hidden rounded-field bg-muted/30 dark:bg-muted/50">
            <div className="px-3 pt-3 pb-1">
              <span className="text-xs font-semibold tracking-widest uppercase text-muted-foreground">
                Your plan
              </span>
            </div>
            <div className="space-y-3 px-3 py-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Set aside in budgets
                </span>
                <span className="font-medium tabular-nums text-muted-foreground">
                  <span className="text-foreground/40">−</span> RM 3,110.00
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-danger-strong">Spent over budget</span>
                <span className="font-medium tabular-nums text-danger">
                  <span className="text-danger/70">−</span> RM 55.00
                </span>
              </div>
              <div className="mt-0.5 border-t border-dashed border-border/60 pt-3">
                <div className="flex justify-between text-sm font-semibold text-info">
                  <span>Left to budget</span>
                  <span className="tabular-nums">RM 1,335.00</span>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-field bg-muted/30 dark:bg-muted/50">
            <div className="px-3 pt-3 pb-1">
              <span className="text-xs font-semibold tracking-widest uppercase text-muted-foreground">
                So far this cycle
              </span>
            </div>
            <div className="space-y-3 px-3 py-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Spent</span>
                <span className="font-medium tabular-nums text-danger">
                  RM 2,310.00
                </span>
              </div>
              <div className="flex justify-between text-sm font-semibold">
                <span>Left to spend</span>
                <span className="tabular-nums text-success">RM 2,190.00</span>
              </div>
              <SpendMeter
                spent={EXPENSES}
                total={INCOME}
                remaining={INCOME - EXPENSES}
                barClassName="bg-success"
              />
            </div>
          </div>
        </div>
      </MockCard>

      <MockCard
        title="Budgets by category"
        action={<Tags className="size-4 shrink-0 text-muted-foreground" />}
      >
        <div className="space-y-6">
          {MOCK_BUDGET.map((l1) => (
            <div key={l1.label} className="space-y-3">
              <div className="flex w-full items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: l1.dot }}
                  />
                  <p className="text-sm font-semibold">{l1.label}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    l1.over ? "text-danger" : "text-muted-foreground",
                  )}
                >
                  {l1.spent}
                  <span className="text-muted-foreground"> / {l1.budget}</span>
                </span>
              </div>

              <div
                className="space-y-3 border-l-2 pl-4"
                style={{ borderColor: l1.border }}
              >
                {l1.l2.map((l2) => (
                  <div key={l2.name} className="space-y-2">
                    <div className="flex items-center justify-between gap-2 px-1 text-sm">
                      <span className="min-w-0 truncate font-medium">
                        {l2.name}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-xs tabular-nums",
                          l2.over ? "text-danger" : "text-muted-foreground",
                        )}
                      >
                        {l2.spent}
                        <span className="text-muted-foreground">
                          {" "}
                          / {l2.budget}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${l2.pct}%`,
                            backgroundColor: l2.over
                              ? "var(--danger)"
                              : l1.dot,
                          }}
                        />
                      </div>
                      <span
                        className={cn(
                          "min-w-24 shrink-0 text-right text-xs tabular-nums",
                          l2.over ? "text-danger" : "text-muted-foreground",
                        )}
                      >
                        {l2.left}
                      </span>
                    </div>
                    <div className="space-y-1 border-l border-border/40 pt-0.5 pl-3">
                      {l2.l3.map((l3) => (
                        <div
                          key={l3.name}
                          className="flex items-center justify-between gap-2 px-1 text-xs"
                        >
                          <span
                            className={cn(
                              "min-w-0 truncate",
                              l3.over
                                ? "text-danger-strong"
                                : "text-muted-foreground/80",
                            )}
                          >
                            {l3.name}
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={cn(
                                "tabular-nums",
                                l3.over ? "text-danger" : "text-muted-foreground",
                              )}
                            >
                              {l3.spent}
                              <span className="text-muted-foreground">
                                {" "}
                                / {l3.budget}
                              </span>
                            </span>
                            <span
                              className={cn(
                                "tabular-nums",
                                l3.over ? "text-danger" : "text-muted-foreground",
                              )}
                            >
                              {l3.left}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </MockCard>
    </>
  );
}

/* ─── Screen 4: Debts ─────────────────────────────────────────────────────── */

function MockDebtRow({ debt: d }: { debt: (typeof MOCK_DEBTS)[number] }) {
  const iOwe = d.direction === "i_owe";
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-card bg-card p-3 ring-1 ring-foreground/10",
        d.settled && "bg-muted/30 opacity-60",
      )}
    >
      <div
        className={cn(
          "mt-0.5 size-2.5 shrink-0 rounded-full",
          iOwe ? "bg-danger" : "bg-success",
        )}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{d.person}</span>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
              iOwe
                ? "bg-danger-soft text-danger-strong"
                : "bg-success-soft text-success-strong",
            )}
          >
            {iOwe ? "I owe" : "Owes me"}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <p
            className={cn(
              "text-base font-bold tabular-nums",
              iOwe ? "text-danger" : "text-success",
            )}
          >
            {d.amount}
          </p>
          {d.original && (
            <span className="text-xs tabular-nums text-muted-foreground line-through">
              {d.original}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{d.note}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{d.date}</span>
          {d.due && <span>Due · {d.due}</span>}
          {d.plan && <span>{d.plan}</span>}
          {d.settled && <span>Settled · {d.settled}</span>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
        {d.settled ? (
          <RotateCcw className="size-3.5" />
        ) : (
          <>
            {iOwe ? (
              <Banknote className="size-3.5 text-danger" />
            ) : (
              <HandCoins className="size-3.5 text-success" />
            )}
            <Check className="size-3.5 text-success" />
          </>
        )}
        <MoreHorizontal className="size-3.5" />
      </div>
    </div>
  );
}

function DebtsScreen() {
  return (
    <>
      <MockPageHeader
        title="Debts"
        action={
          <span className="inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground">
            <Plus className="size-3.5" /> Add
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-0.5 rounded-card bg-card p-3 ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">You owe</p>
          <p className="text-lg font-bold tabular-nums text-danger">
            RM 900.00
          </p>
        </div>
        <div className="space-y-0.5 rounded-card bg-card p-3 ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Owed to you</p>
          <p className="text-lg font-bold tabular-nums text-success">
            RM 240.00
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {MOCK_DEBTS.filter((d) => !d.settled).map((d) => (
          <MockDebtRow key={d.person + d.date} debt={d} />
        ))}
      </div>

      {/* Settled debts sit behind a toggle on the real page. Shown open
          here: a showcase that hides half a feature behind a link the
          reader cannot click is showing nothing. */}
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground link-underline">
          Hide settled (2)
        </p>
        {MOCK_DEBTS.filter((d) => d.settled).map((d) => (
          <MockDebtRow key={d.person + d.date} debt={d} />
        ))}
      </div>
    </>
  );
}

/* ─── The showcase ────────────────────────────────────────────────────────── */

/**
 * Pan seconds per screen, roughly proportional to how tall each one is, so
 * every screen scrolls at about the same speed rather than the short ones
 * crawling and the long ones blurring past.
 */
const SCREENS = [
  { key: "home", label: "Home", render: HomeScreen, seconds: 17 },
  { key: "transactions", label: "Transactions", render: TransactionsScreen, seconds: 11 },
  { key: "budget", label: "Budget", render: BudgetScreen, seconds: 16 },
  { key: "debts", label: "Debts", render: DebtsScreen, seconds: 10 },
];

const reducedMotion = {
  subscribe(onChange: () => void) {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  },
  get: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

// A true-scale replica of the app — cropped at the bottom rather than shrunk,
// so every value here comes from the same type and spacing scale the real app
// uses instead of a set of one-off sub-12px sizes.
export function MockShowcase() {
  const [i, setI] = useState(0);
  // Hovering holds the pan through CSS. The timers below are React's, and
  // they have to be told, or the safety net below would swap the screen out
  // from under someone who stopped to read it.
  const [held, setHeld] = useState(false);
  // Set for good once the reader picks a page or focuses a tab: from then on
  // the screen is theirs, and nothing swaps it.
  const [stopped, setStopped] = useState(false);
  // On the server, and until the first client render, assume motion is fine:
  // the alternative flashes the still version on every load.
  const still = useSyncExternalStore(
    reducedMotion.subscribe,
    reducedMotion.get,
    () => false,
  );
  const screen = SCREENS[i];
  const advance = useCallback(
    () => setI((v) => (v + 1) % SCREENS.length),
    [],
  );

  // Belt and braces: if the animation never fires (a browser that skipped it,
  // a tab restored mid-animation), the showcase would stop on one screen.
  const panEnded = useRef(false);
  useEffect(() => {
    if (still || held || stopped) return;
    panEnded.current = false;
    const t = setTimeout(
      () => {
        if (!panEnded.current) advance();
      },
      (screen.seconds + 4) * 1000,
    );
    return () => clearTimeout(t);
  }, [still, held, stopped, i, screen.seconds, advance]);

  const Screen = screen.render;

  return (
    <div
      className="relative mx-auto w-full max-w-[417px] lg:mx-0"
      onFocus={() => setStopped(true)}
    >
      {/* Device frame. The bezel sits outside the screen so the app inside
          stays at true scale; it is slimmer on a phone, where every pixel of
          width counts. */}
      {/* w-fit so the bezel hugs the screen. The screen is a fixed-width
          block (393px times the zoom), so in a w-full parent it sat flush
          left and whatever width was left over piled up as bezel: 8px on the
          left against 20px on the right at 390, and 36px at 430. */}
      <div
        role="img"
        aria-label="Sample of the KiraPoket home screen, with made-up figures"
        className="bg-device-bezel relative mx-auto w-fit rounded-[2rem] p-2 shadow-e5 md:rounded-[2.75rem] md:p-3">
        <span
          aria-hidden
          className="absolute top-[5px] left-1/2 h-1 w-12 -translate-x-1/2 rounded-full bg-white/20 md:top-[7px] md:w-14"
        />
        <div
          className="mock-window relative overflow-hidden rounded-[1.5rem] border-0 bg-background select-none md:rounded-[2rem]"
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          aria-hidden
        >
          {/* Faux status bar, sells the device and covers the panning cut edge */}
          <div className="text-foreground absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-background/80 px-4 py-2 text-xs font-medium backdrop-blur-sm">
            <span>9:41</span>
            <span className="flex items-center gap-2">
              <SignalHigh className="size-3.5" />
              <Wifi className="size-3.5" />
              <BatteryFull className="size-4" />
            </span>
          </div>
          <div
            // Keyed so a new screen restarts the pan from the top instead of
            // inheriting the outgoing one's position.
            key={screen.key}
            // A picture of the app: nothing inside takes focus or clicks.
            inert
            className="mock-pan space-y-4 p-3 pt-12"
            style={{ "--mock-seconds": `${screen.seconds}s` } as React.CSSProperties}
            onAnimationEnd={(e) => {
              // The fade shares this element, so only the pan advances.
              if (e.animationName !== "mock-pan") return;
              panEnded.current = true;
              if (!stopped) advance();
            }}
          >
            <Screen />
          </div>
          {/* Soften both cut edges so the window reads as a viewport, not a crop */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-8 h-6 bg-gradient-to-b from-background/70 to-transparent"
          />
          {/* A solid strip the home indicator sits on, and the fade above it.
              Two elements rather than one gradient because a gradient is
              never fully opaque where it matters: at h-10 from background/90
              the old one left the row behind the indicator clearly legible,
              and a grey bar over live text reads as a stray scrollbar, not
              as a phone. The strip is taller than the indicator's 8px offset
              so nothing shows through it. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-background"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-5 h-12 bg-gradient-to-t from-background to-transparent"
          />
          <span
            aria-hidden
            className="absolute bottom-2 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-foreground/25 md:w-28"
          />
        </div>
      </div>

      {/* Which page is on screen, and a way out of waiting for it. The name
          does the work a row of anonymous dots cannot: it tells a first-time
          reader the app has a Budget page at all. */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1">
        {SCREENS.map((s, idx) => (
          <button
            key={s.key}
            type="button"
            onClick={() => {
              setStopped(true);
              setI(idx);
            }}
            aria-current={idx === i ? "true" : undefined}
            className={cn(
              "tap-target rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              idx === i
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
