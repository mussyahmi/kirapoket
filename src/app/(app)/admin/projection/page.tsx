"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { ADMIN_UID } from "@/contexts/AppContext";
import { getAllUsers, getEngagementStats } from "@/lib/firestore";
import { Button } from "@/components/ui/button";
import { ArrowLeftIcon } from "lucide-react";
import { useState, useEffect } from "react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import type { Timestamp } from "firebase/firestore";

const MAU_MS = 30 * 24 * 60 * 60 * 1000;

function lastLoginMs(lastLogin: Timestamp | null | undefined): number {
  if (!lastLogin) return 0;
  try {
    return lastLogin.toDate().getTime();
  } catch {
    return 0;
  }
}

const MILESTONE_DEFS = [
  {
    step: "01",
    phase: "Now",
    mau: "0 – 100 MAU",
    action: "Free only. Focus on retention, fix pain points, word of mouth.",
    threshold: 0,
  },
  {
    step: "02",
    phase: "Early Adopter Pricing",
    mau: "100+ MAU",
    action:
      "Open 50 early adopter slots at RM 29/year, price locked forever as long as they keep renewing. No feature restrictions yet, free tier stays unlimited. People pay to support + secure the deal. RM 59/year exists but nobody has a reason to pay it here, don't push it. After 50 slots fill, new subscribers pay RM 59/year or RM 6.90/month.",
    threshold: 100,
  },
  {
    step: "03",
    phase: "Play Store",
    mau: "300+ MAU",
    action:
      "Ship the existing PWA to Play Store as a Trusted Web Activity, via Bubblewrap or PWABuilder. USD 25 once, not yearly, and no rewrite: it wraps what is already live. Buy it for credibility, not reach. Nobody searches the store and finds an app with 2 installs; this is for the person who heard about KiraPoket on Threads and wants to check it is real. Malaysia is roughly 70% Android, so this is the store that matters here. Comes before the paywall on purpose, because looking real helps you reach 500 in the first place.",
    threshold: 300,
  },
  {
    step: "04",
    phase: "Full Monetize",
    mau: "500+ MAU",
    action:
      "Flip on the freemium paywall, free tier now has real limits (3 accounts max, AI insights rate-limited, etc). This is when RM 59/year or RM 6.90/month actually has value. Existing free users grandfathered: fully functional but can't create more than 3 accounts. Early adopters keep renewing at RM 29/year, if they cancel and return, they lose the price lock.",
    threshold: 500,
  },
  {
    step: "05",
    phase: "App Store",
    mau: "1,500+ MAU",
    action:
      'Only once revenue covers the USD 99/year several times over, which is around RM 109/month. Apple rejects thin web wrappers under guideline 4.2, so this needs real native value, and the right one is App Intents: a Shortcut that records a transaction without opening anything. That is what msies asked for in Nov 2026 when he said "automate the data input using iPhone shortcuts". Tell him when it ships, he asked first. Apple Pay import is not possible for any third party, native or not, so do not promise it.',
    threshold: 1500,
  },
];

const FREE_FEATURES = [
  "1 partner link",
  "AI insights once per 24 hours",
  "Up to 3 accounts (cap activates at Stage 03)",
  "Core transactions & budgeting",
];

const PRO_FEATURES = [
  "Unlimited accounts",
  "AI insights on-demand, no cooldown",
  "Export CSV / PDF monthly report",
  "Debt reminders (push notification)",
  "Priority support",
];

/**
 * Modelled at 3% conversion, not 5%. 5% is a best case for a free app with a
 * generous free tier in a market that resists subscriptions, and planning
 * against a best case means reading a normal result as a failure. The first
 * 50 paying users are the early adopters locked at RM29; everyone after them
 * pays RM59. `pct` is the bar width, relative to the largest row.
 */
const REVENUE_ROWS = [
  { mau: "500", paying: "15", monthly: "RM 36", annual: "RM 435", pct: 3 },
  { mau: "1,000", paying: "30", monthly: "RM 72", annual: "RM 870", pct: 5 },
  {
    mau: "3,000",
    paying: "90",
    monthly: "RM 318",
    annual: "RM 3,810",
    pct: 24,
  },
  {
    mau: "4,300",
    paying: "129",
    monthly: "RM 509",
    annual: "RM 6,111",
    pct: 38,
    highlight: true,
  },
  {
    mau: "5,000",
    paying: "150",
    monthly: "RM 612",
    annual: "RM 7,350",
    pct: 45,
  },
  {
    mau: "10,000",
    paying: "300",
    monthly: "RM 1,350",
    annual: "RM 16,200",
    pct: 100,
  },
];

// The dated ladder. Each rung is roughly 3-5x the one before, starting from
// where the app actually is rather than where it would be convenient to
// start: a first step already out of reach kills the momentum the whole
// thing runs on.
const LADDER = [
  { mau: 10, by: "2027-01-31" },
  { mau: 30, by: "2027-04-30" },
  { mau: 100, by: "2027-08-31" },
  { mau: 500, by: "2028-06-30" },
  { mau: 1500, by: "2029-03-31" },
  { mau: 4300, by: "2029-12-31" },
];
const GOAL_DATE = "2029-12-31";
const GOAL_LABEL = "RM 500/mo";

const MOATS = [
  {
    n: "01",
    title: "Salary Cycle",
    desc: "No other Malaysian app handles pay-cycle scoping. This is the core differentiator.",
  },
  {
    n: "02",
    title: "AI Insights",
    desc: "Already feels premium. Rate-limiting it creates a natural freemium paywall.",
  },
  {
    n: "03",
    title: "Partner Budgeting",
    desc: "Couples and households are high-LTV users, stickier than solo users.",
  },
  {
    n: "04",
    title: "Malaysian-Native",
    desc: "MYR, local bank names, Malay UX tone. Imports can't replicate this.",
  },
];

export default function ProjectionPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [mau, setMau] = useState<number | null>(null);

  // Activity-based, the same MAU as the admin page: someone who changed
  // something in the last 30 days, not a browser that still had a session.
  // The ladder is counted in real users, so a login count would flatter it.
  // Login-based is only the fallback if the activity log can't be read.
  useEffect(() => {
    getEngagementStats(new Date(Date.now() - MAU_MS))
      .then((e) => setMau(e.active.size))
      .catch(() =>
        getAllUsers().then((users) =>
          setMau(
            users.filter((u) => Date.now() - lastLoginMs(u.lastLogin) < MAU_MS)
              .length,
          ),
        ),
      );
  }, []);

  if (authLoading) return null;
  if (user?.uid !== ADMIN_UID) {
    router.replace("/home");
    return null;
  }

  /**
   * The next rung, not the last one. A three-year target is too far away to
   * push against on a Tuesday; the step after this one is not. Overdue rungs
   * stay on screen in red rather than rolling over quietly, because a missed
   * date is supposed to force a decision: shrink the step, push harder, or
   * move the date on purpose.
   */
  const daysToGoal = differenceInCalendarDays(parseISO(GOAL_DATE), new Date());
  const nextRung =
    mau === null ? null : (LADDER.find((r) => mau < r.mau) ?? null);
  const rungDays = nextRung
    ? differenceInCalendarDays(parseISO(nextRung.by), new Date())
    : 0;
  const rungPct =
    nextRung && mau !== null
      ? Math.min(100, Math.round((mau / nextRung.mau) * 100))
      : 100;

  // Determine current milestone index based on live MAU
  const activeMilestoneIdx =
    mau === null
      ? 0
      : MILESTONE_DEFS.length -
        1 -
        [...MILESTONE_DEFS]
          .reverse()
          .findIndex((m) => (mau ?? 0) >= m.threshold);

  const milestones = MILESTONE_DEFS.map((m, i) => ({
    ...m,
    status:
      i < activeMilestoneIdx
        ? "done"
        : i === activeMilestoneIdx
          ? "current"
          : i === activeMilestoneIdx + 1
            ? "upcoming"
            : "future",
  }));

  return (
    <div className="p-4 md:p-8 max-w-lg mx-auto space-y-12 pb-16">
      {/* Header */}
      <div className="space-y-3">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 pointer-coarse:h-10 pointer-coarse:w-10 p-0 -ml-1"
          onClick={() => router.push("/admin")}
        >
          <ArrowLeftIcon />
        </Button>

        <div className="flex items-start justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight leading-tight">
            Growth &<br />
            Monetization
          </h1>
          <span className="mt-2 shrink-0 rounded-full bg-warning-soft px-3 py-0.5 text-xs font-semibold uppercase tracking-widest text-warning-strong">
            Internal
          </span>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed border-l-2 border-primary/30 pl-3">
          KiraPoket · Malaysian personal finance market · All figures MYR ·
          Based on 3% freemium conversion rate. 5% is a best case for a free app
          with a generous free tier; planning against it turns a normal result
          into a failure.
        </p>
      </div>

      {/* Countdown */}
      {mau !== null && (
        <section className="rounded-panel border border-primary/20 bg-primary/8 dark:bg-primary/12 p-5 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Countdown
            </p>
            <p className="text-3xl font-bold tracking-tight leading-none mt-1 tabular-nums">
              {daysToGoal.toLocaleString()}{" "}
              <span className="text-base font-semibold">days</span>
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              to {GOAL_LABEL} · {format(parseISO(GOAL_DATE), "d MMM yyyy")}
            </p>
          </div>

          {nextRung ? (
            <div className="space-y-2 border-t border-primary/20 pt-4">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Next rung
                </p>
                <p
                  className={`text-xs font-medium tabular-nums ${
                    rungDays < 0 ? "text-danger" : "text-muted-foreground"
                  }`}
                >
                  {rungDays < 0
                    ? `${Math.abs(rungDays).toLocaleString()} days overdue`
                    : `${rungDays.toLocaleString()} days left`}
                </p>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-semibold">
                  {nextRung.mau.toLocaleString()} MAU
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    by {format(parseISO(nextRung.by), "d MMM yyyy")}
                  </span>
                </p>
                <p className="text-sm font-bold tabular-nums">
                  {(nextRung.mau - mau).toLocaleString()} to go
                </p>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full ${rungDays < 0 ? "bg-danger" : "bg-primary"}`}
                  style={{ width: `${rungPct}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {mau.toLocaleString()} MAU today.
              </p>
            </div>
          ) : (
            <p className="border-t border-primary/20 pt-4 text-sm font-semibold">
              Every rung cleared. {mau.toLocaleString()} MAU.
            </p>
          )}
        </section>
      )}

      {/* Milestones */}
      <section className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Path to Monetization
        </p>

        <div className="space-y-0">
          {milestones.map((m, i) => (
            <div key={m.step} className="flex gap-4">
              {/* connector */}
              <div className="flex flex-col items-center">
                <div
                  className={`size-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 mt-3 ${
                    m.status === "done"
                      ? "bg-primary/20 text-primary"
                      : m.status === "current"
                        ? "bg-primary text-primary-foreground"
                        : m.status === "upcoming"
                          ? "bg-info-soft text-info"
                          : "bg-muted text-muted-foreground"
                  }`}
                >
                  {m.status === "done" ? "✓" : m.step}
                </div>
                {i < milestones.length - 1 && (
                  <div
                    className={`w-px flex-1 my-1 ${m.status === "done" ? "bg-primary/30" : "bg-border"}`}
                  />
                )}
              </div>

              {/* content */}
              <div className="pb-6 pt-3 min-w-0">
                <div className="flex items-baseline gap-2">
                  <p
                    className={`text-sm font-semibold ${
                      m.status === "done"
                        ? "text-primary/60 line-through"
                        : m.status === "current"
                          ? "text-primary"
                          : m.status === "upcoming"
                            ? "text-info"
                            : "text-muted-foreground"
                    }`}
                  >
                    {m.phase}
                  </p>
                  <p className="text-xs font-mono text-muted-foreground">
                    {m.mau}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                  {m.action}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Pricing Model, Freemium + Annual Sub
        </p>

        <div className="grid grid-cols-2 gap-3">
          {/* Free */}
          <div className="rounded-card border border-border bg-card p-4 space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Free
              </p>
              <p className="text-xl font-bold mt-0.5">RM 0</p>
            </div>
            <ul className="space-y-2">
              {FREE_FEATURES.map((f) => (
                <li
                  key={f}
                  className="text-xs text-muted-foreground flex gap-2 items-start leading-relaxed"
                >
                  <span className="shrink-0 text-muted-foreground mt-0.5">
                    —
                  </span>
                  {f}
                </li>
              ))}
            </ul>
          </div>

          {/* Pro */}
          <div className="rounded-card border-2 border-primary bg-primary/5 dark:bg-primary/10 p-4 space-y-3 relative overflow-hidden">
            <div className="absolute top-0 right-0 bg-primary text-primary-foreground text-xs font-semibold uppercase tracking-widest px-2 py-0.5 rounded-bl-field">
              Recommended
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                Pro
              </p>
              <p className="text-xl font-bold mt-0.5">
                RM 59
                <span className="text-xs font-normal text-muted-foreground">
                  /yr
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                ≈ RM 4.90/mo · or RM 6.90/mo monthly
              </p>
            </div>
            <ul className="space-y-2">
              {PRO_FEATURES.map((f) => (
                <li
                  key={f}
                  className="text-xs text-foreground flex gap-2 items-start leading-relaxed"
                >
                  <span className="shrink-0 text-primary mt-0.5 font-bold">
                    ✓
                  </span>
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="text-xs text-muted-foreground italic leading-relaxed">
          Why RM 59/year, Malaysian users resist monthly subs but accept annual
          if value is clear. Under the &ldquo;feels expensive&rdquo; threshold.
          Comparable local apps: RM 40–80/year.
        </p>
      </section>

      {/* Revenue Table */}
      <section className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Revenue Projection · 5% Conversion
        </p>

        <div className="rounded-card border border-border overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-muted/50 border-b border-border">
                <th className="text-left px-4 py-3 font-semibold text-muted-foreground">
                  MAU
                </th>
                <th className="text-right px-4 py-3 font-semibold text-muted-foreground">
                  Paying
                </th>
                <th className="text-right px-4 py-3 font-semibold text-muted-foreground">
                  Monthly
                </th>
                <th className="text-right px-4 py-3 font-semibold text-muted-foreground">
                  Annual
                </th>
              </tr>
            </thead>
            <tbody>
              {REVENUE_ROWS.map((r, i) => (
                <tr
                  key={r.mau}
                  className={`border-b border-border last:border-0 ${
                    r.highlight ? "bg-primary/5 dark:bg-primary/10" : "bg-card"
                  }`}
                >
                  <td className="px-4 py-3">
                    <span
                      className={`font-mono font-bold ${r.highlight ? "text-primary" : ""}`}
                    >
                      {r.mau}
                    </span>
                    {r.highlight && (
                      <span className="ml-2 text-xs font-semibold uppercase tracking-wider text-primary/70">
                        ★ target
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-muted-foreground">
                    {r.paying}
                  </td>
                  <td className="px-4 py-3 text-right text-muted-foreground">
                    {r.monthly}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`font-bold ${r.highlight ? "text-primary" : ""}`}
                      >
                        {r.annual}
                      </span>
                      <div className="w-16 h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary/60"
                          style={{ width: `${r.pct}%` }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-3 bg-muted/30 border-t border-border">
            <p className="text-xs text-muted-foreground">
              RM 500/mo lands at roughly 4,300 MAU. Revenue stays near zero
              until the fourth rung: this is a three-year climb, not a second
              income next year.
            </p>
          </div>
        </div>
      </section>

      {/* Moats */}
      <section className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Competitive Advantages
        </p>

        <div className="grid grid-cols-2 gap-3">
          {MOATS.map((m) => (
            <div
              key={m.n}
              className="rounded-card border border-border bg-card p-4 space-y-2"
            >
              <p className="text-2xl font-bold text-primary/20 leading-none">
                {m.n}
              </p>
              <p className="text-xs font-semibold">{m.title}</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {m.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Growth callout */}
      <section className="rounded-panel bg-primary/8 dark:bg-primary/12 border border-primary/20 p-6 space-y-2">
        <p className="text-base font-bold leading-snug">
          &ldquo;The biggest lever isn&apos;t pricing, it&apos;s MAU
          growth.&rdquo;
        </p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Organic is slow. Fastest paths: Malaysian personal finance Facebook
          groups, Reddit&nbsp;r/MalaysianPF, TikTok budgeting content.
        </p>
      </section>
    </div>
  );
}
