"use client";

import { compareReleasesDesc, releaseLabel } from "@/lib/release";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useApp, ADMIN_UID } from "@/contexts/AppContext";
import { ASSISTANT_ENABLED } from "@/lib/flags";
import { GUEST_DAILY_LIMIT } from "@/lib/admin";
import {
  getAllUsers,
  getEngagementStats,
  getUserActivities,
  getUserStats,
  clearAndSeedDemoData,
  DEMO_UID,
  getRecentFeedback,
  getAllAiUsage,
  updateUserProfile,
  type AiUsageDoc,
  type UserStats,
} from "@/lib/firestore";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  UserIcon,
  SearchIcon,
  TrendingUpIcon,
  ChevronRightIcon,
  ThumbsUpIcon,
  ThumbsDownIcon,
  MessageSquareTextIcon,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import type { EngagementStats } from "@/lib/engagement";
import type {
  Activity,
  UserProfile,
  Feedback,
} from "@/lib/types";
import type { Timestamp } from "firebase/firestore";

const MAU_MS = 30 * 24 * 60 * 60 * 1000;
const EARLY_ADOPTER_TARGET = 100;
const FULL_MONETIZE_TARGET = 500;

function lastLoginMs(lastLogin: Timestamp | null | undefined): number {
  if (!lastLogin) return 0;
  try {
    return lastLogin.toDate().getTime();
  } catch {
    return 0;
  }
}

function formatTimestamp(ts: Timestamp): string {
  try {
    return formatDistanceToNow(ts.toDate(), { addSuffix: true });
  } catch {
    return "Unknown";
  }
}

function isActive(lastLogin: Timestamp | null | undefined): boolean {
  return Date.now() - lastLoginMs(lastLogin) < MAU_MS;
}

/**
 * Opened the app lately, but has nothing to show for it.
 *
 * Logging in is not an activity — nothing writes a `login` row, deliberately,
 * because an event on every app open would push real signal out of the 3000
 * row scan the funnel reads. So a user who comes back after months and simply
 * looks around is invisible: the segments only see what they changed.
 *
 * `lastLogin` is already on the profile and already loaded, so the state can
 * be surfaced for nothing. It does not touch MAU, which stays activity-based.
 */
function cameBack(
  u: UserProfile,
  seg: Exclude<Segment, "all"> | null,
): boolean {
  return seg !== "active" && isActive(u.lastLogin);
}

function ActivityRow({ activity }: { activity: Activity }) {
  return (
    <div className="flex items-start justify-between gap-2 py-2">
      <p className="text-xs text-muted-foreground leading-relaxed">
        {activity.description}
      </p>
      <p className="text-xs text-muted-foreground shrink-0 whitespace-nowrap">
        {formatTimestamp(activity.timestamp)}
      </p>
    </div>
  );
}

const USERS_PAGE = 20;

/** Plain names for the action someone stopped on. */
const ACTION_LABEL: Record<string, string> = {
  signup: "Signed up, nothing since",
  transaction_start: "Opened the add form, never saved",
  login: "Signed in, did nothing",
  transaction_add: "Added a transaction",
  transaction_edit: "Edited a transaction",
  transaction_delete: "Deleted a transaction",
  account_add: "Added an account",
  account_delete: "Deleted an account",
  account_archive: "Archived an account",
  category_archive: "Archived a category",
  debt_add: "Added a debt",
  debt_settle: "Settled a debt",
  debt_delete: "Deleted a debt",
  partner_invite: "Invited a partner",
  partner_accept: "Accepted a partner",
  partner_decline: "Declined a partner",
  partner_cancel: "Cancelled an invite",
  partner_disconnect: "Disconnected a partner",
  ai_error: "Hit an assistant error",
};

/**
 * Three mutually exclusive answers to "what happened to this person", in
 * funnel order. They partition the user list, so the counts always add up to
 * the total, and "Stopped" is the one worth reading: those people got far
 * enough to log something and then left, which is the app failing rather
 * than the signup page failing.
 *
 * Someone active who never logged a transaction counts as Active, not Never
 * logged: Active is the end state, and double-counting would break the
 * partition.
 */
const SEGMENTS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "stopped", label: "Stopped" },
  { key: "never", label: "Never logged" },
] as const;

type Segment = (typeof SEGMENTS)[number]["key"];

export default function AdminPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { impersonate } = useApp();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortAsc, setSortAsc] = useState(false);
  const [search, setSearch] = useState("");
  // The list is one expandable row per user and grows with every signup, so
  // it pages the same way the transaction list does. Narrowing or re-sorting
  // starts over: carrying a deep page across a new search would open on
  // results the admin never scrolled to.
  const [visibleUsers, setVisibleUsers] = useState(USERS_PAGE);
  const [segment, setSegment] = useState<Segment>("all");
  const narrowUsers = (fn: () => void) => {
    fn();
    setVisibleUsers(USERS_PAGE);
  };
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [userActivities, setUserActivities] = useState<
    Record<string, Activity[]>
  >({});
  const [userStats, setUserStats] = useState<Record<string, UserStats>>({});
  const [loadingActivity, setLoadingActivity] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [seedingDemo, setSeedingDemo] = useState(false);
  // uid currently being granted or revoked assistant access.
  const [togglingAccess, setTogglingAccess] = useState<string | null>(null);
  // Feedback is fetched when the panel is opened, not with the page. A
  // hundred documents on every visit to a page nobody opens the panel on is
  // a hundred documents of the daily read allowance spent on nothing.
  const [feedback, setFeedback] = useState<Feedback[] | null>(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Assistant usage, counters only. Shows who is actually using it without
  // opening anyone's conversations.
  const [aiUsage, setAiUsage] = useState<Record<string, AiUsageDoc>>({});
  // Activity-derived engagement. Null until the log has been read, so the
  // funnel can say "loading" rather than render a row of zeroes that look
  // like a finding.
  const [engagement, setEngagement] = useState<EngagementStats | null>(null);

  const isAdmin = user?.uid === ADMIN_UID;

  useEffect(() => {
    if (!isAdmin) return;
    getAllUsers()
      .then(setUsers)
      .finally(() => setLoading(false));
    getAllAiUsage()
      .then(setAiUsage)
      .catch(() => setAiUsage({}));
    getEngagementStats(new Date(Date.now() - MAU_MS))
      .then(setEngagement)
      .catch(() => setEngagement(null));
  }, [isAdmin]);

  const loginMau = useMemo(
    () => users.filter((u) => isActive(u.lastLogin)).length,
    [users],
  );

  /**
   * The headline MAU is activity-based once the log has loaded, and falls
   * back to login-based only while it is in flight. Login-based counts a
   * browser that still had a session, which is the app being opened rather
   * than used; every rung on the growth ladder is denominated in real users,
   * so this is the number that belongs at the top.
   */
  const mau = engagement ? engagement.active.size : loginMau;

  /**
   * signup to first transaction to active. The fourth stage, Pro, is left in
   * deliberately: there is no paying tier yet, and a funnel that stops at
   * "active" hides the fact that nothing has been built to convert them.
   */
  const funnel = useMemo(() => {
    const total = users.length;
    const activated = engagement ? engagement.everLogged.size : null;
    const active = engagement ? engagement.active.size : null;
    const pct = (n: number | null) =>
      n === null || total === 0 ? null : Math.round((n / total) * 100);
    return [
      { label: "Signed up", value: total, pct: total ? 100 : 0 },
      {
        label: "Logged a transaction",
        value: activated,
        pct: pct(activated),
      },
      { label: "Active in 30 days", value: active, pct: pct(active) },
      { label: "Paying", value: 0, pct: 0, note: "no paid tier yet" },
    ];
  }, [users.length, engagement]);

  // Most recent signup, for spotting a stalled acquisition funnel. Only users
  // created after signup-time tracking landed carry a createdAt.
  const newestSignup = useMemo(() => {
    let best: { when: Date; user: UserProfile } | null = null;
    for (const u of users) {
      if (!u.createdAt) continue;
      let d: Date;
      try {
        d = u.createdAt.toDate();
      } catch {
        continue;
      }
      if (isNaN(d.getTime())) continue;
      if (!best || d > best.when) best = { when: d, user: u };
    }
    return best;
  }, [users]);

  // App-version distribution, newest release first, for spotting stale/cached
  // builds — sorted by version rather than by count so the tail of old builds
  // reads in order. Grouped the way What's new is (releaseLabel), so a chip
  // always names an entry on that page. Unknown sorts last.
  const versionDist = useMemo(() => {
    const counts: Record<string, number> = {};
    users.forEach((u) => {
      const v = u.lastAppVersion ? releaseLabel(u.lastAppVersion) : "unknown";
      counts[v] = (counts[v] ?? 0) + 1;
    });
    return Object.entries(counts).sort(([a], [b]) => {
      if (a === "unknown") return 1;
      if (b === "unknown") return -1;
      return compareReleasesDesc(a, b);
    });
  }, [users]);

  /**
   * Where users say they came from, and how many of each are still here.
   *
   * Signups per channel is the figure that misleads: a channel can deliver
   * fifty people who all leave inside a fortnight and still look like the
   * best one on the board. Kept next to the retained count so a channel is
   * judged on who stayed, which is the only thing worth buying more of.
   * Sorted by retained, then by total.
   */
  const sourceDist = useMemo(() => {
    const counts: Record<string, { total: number; active: number }> = {};
    users.forEach((u) => {
      const src =
        u.referralSource ?? (u.referralAsked ? "Skipped" : "Not asked");
      counts[src] ??= { total: 0, active: 0 };
      counts[src].total += 1;
      // Same definition as the headline MAU, so the rows add up to it.
      const stillHere = engagement
        ? engagement.active.has(u.uid)
        : isActive(u.lastLogin);
      if (stillHere) counts[src].active += 1;
    });
    return Object.entries(counts).sort(
      ([, a], [, b]) => b.active - a.active || b.total - a.total,
    );
  }, [users, engagement]);

  /**
   * Which segment a user falls in. Null until the activity log has loaded,
   * because every answer depends on it and guessing from lastLogin would put
   * people in "Never logged" who have logged plenty.
   */
  const segmentOf = useMemo(() => {
    if (!engagement) return null;
    return (uid: string): Exclude<Segment, "all"> =>
      engagement.active.has(uid)
        ? "active"
        : engagement.everLogged.has(uid)
          ? "stopped"
          : "never";
  }, [engagement]);

  const segmentCounts = useMemo(() => {
    const counts: Record<Segment, number> = {
      all: users.length,
      active: 0,
      stopped: 0,
      never: 0,
    };
    if (segmentOf) users.forEach((u) => (counts[segmentOf(u.uid)] += 1));
    return counts;
  }, [users, segmentOf]);

  /**
   * Where the people in the chosen segment stopped, commonest first.
   *
   * This is the question the segments raise and could not answer: 35 people
   * who never logged a transaction is a number, "18 of them stopped right
   * after adding an account" is a place to look. It costs nothing extra —
   * the activity scan already in hand carries each user's last action.
   */
  const stoppedAt = useMemo(() => {
    if (!engagement || !segmentOf || segment === "all") return null;
    const counts: Record<string, number> = {};
    users.forEach((u) => {
      if (segmentOf(u.uid) !== segment) return;
      const key = engagement.lastAction[u.uid] ?? "__gone";
      counts[key] = (counts[key] ?? 0) + 1;
    });
    return Object.entries(counts).sort(([, a], [, b]) => b - a);
  }, [users, engagement, segmentOf, segment]);

  /** People in the chosen segment who have opened the app in the last 30 days. */
  const cameBackCount = useMemo(() => {
    if (!segmentOf) return 0;
    return users.filter(
      (u) =>
        (segment === "all" || segmentOf(u.uid) === segment) &&
        cameBack(u, segmentOf(u.uid)),
    ).length;
  }, [users, segmentOf, segment]);

  const mauPct = users.length ? Math.round((mau / users.length) * 100) : 0;
  const currentTarget =
    mau < EARLY_ADOPTER_TARGET ? EARLY_ADOPTER_TARGET : FULL_MONETIZE_TARGET;
  const currentLabel =
    mau < EARLY_ADOPTER_TARGET ? "early adopter launch" : "full monetization";
  const targetPct = Math.min(Math.round((mau / currentTarget) * 100), 100);

  const sortedUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    let filtered = q
      ? users.filter(
          (u) =>
            u.displayName?.toLowerCase().includes(q) ||
            u.email?.toLowerCase().includes(q),
        )
      : users;
    if (segment !== "all" && segmentOf)
      filtered = filtered.filter((u) => segmentOf(u.uid) === segment);
    return [...filtered].sort((a, b) => {
      const diff = lastLoginMs(b.lastLogin) - lastLoginMs(a.lastLogin);
      return sortAsc ? -diff : diff;
    });
  }, [users, sortAsc, search, segment, segmentOf]);

  if (authLoading) return null;
  if (!isAdmin) {
    router.replace("/home");
    return null;
  }

  const handleImpersonate = (uid: string) => {
    impersonate(uid);
    router.push("/home");
  };

  const handleSeedDemo = async () => {
    if (
      !confirm(
        "This will wipe all data for the demo account and replace it with fresh seed data. Continue?",
      )
    )
      return;
    setSeedingDemo(true);
    try {
      await clearAndSeedDemoData();
      toast.success("Demo data seeded");
    } catch (e) {
      console.error(e);
      toast.error("Seed failed, check console");
    } finally {
      setSeedingDemo(false);
    }
  };

  /**
   * Grants or revokes the assistant for one account. A toggle rather than a
   * console edit because the flag is a single boolean on a user document:
   * typed by hand, a wrong field name or a string "true" fails silently and
   * reads as the gate being broken.
   */
  const toggleAssistantAccess = async (u: UserProfile) => {
    const next = !u.assistantAccess;
    setTogglingAccess(u.uid);
    try {
      await updateUserProfile(u.uid, { assistantAccess: next });
      setUsers((prev) =>
        prev.map((x) =>
          x.uid === u.uid ? { ...x, assistantAccess: next } : x,
        ),
      );
      toast.success(
        next
          ? `Assistant turned on for ${u.displayName ?? u.email ?? "this account"}`
          : `Assistant turned off for ${u.displayName ?? u.email ?? "this account"}`,
      );
    } catch {
      toast.error("Couldn't change assistant access.");
    } finally {
      setTogglingAccess(null);
    }
  };

  const toggleExpand = async (uid: string, salaryDay: number | null) => {
    if (expandedUid === uid) {
      setExpandedUid(null);
      return;
    }
    setExpandedUid(uid);
    if (userActivities[uid]) return;
    setLoadingActivity(uid);
    try {
      const [acts, stats] = await Promise.all([
        getUserActivities(uid, 20),
        getUserStats(uid, salaryDay),
      ]);
      setUserActivities((prev) => ({ ...prev, [uid]: acts }));
      setUserStats((prev) => ({ ...prev, [uid]: stats }));
    } finally {
      setLoadingActivity(null);
    }
  };

  return (
    <>
      <Dialog
        open={!!lightboxUrl}
        onOpenChange={(open) => !open && setLightboxUrl(null)}
      >
        <DialogContent className="p-0 border-0 bg-transparent shadow-none max-w-xs">
          {lightboxUrl && (
            <div className="relative overflow-hidden rounded-panel">
              <img src={lightboxUrl} alt="" className="w-full object-cover" />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-panel shadow-[inset_0_0_0_1px_rgb(0_0_0/0.10)]"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <div className="p-4 md:p-6 max-w-lg mx-auto space-y-6 pb-16">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              KiraPoket
            </p>
            <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-success animate-pulse" />
            <span className="text-xs text-muted-foreground font-medium">
              Live
            </span>
          </div>
        </div>

        {/* Stats */}
        {loading ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="rounded-card border border-border bg-card px-3 py-3"
                >
                  <Skeleton className="h-2.5 w-8 mb-2" />
                  <Skeleton className="h-7 w-10" />
                </div>
              ))}
            </div>
            <Skeleton className="h-8 w-full rounded-full" />
            <div className="rounded-card border border-border bg-card px-4 py-3 space-y-3">
              <div className="flex items-center justify-between">
                <Skeleton className="h-2.5 w-32" />
                <Skeleton className="h-2.5 w-16" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-2.5 w-48" />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-card border border-border bg-card px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Total
                </p>
                <p className="text-2xl font-bold mt-1 leading-none">
                  {users.length}
                </p>
              </div>
              <div className="rounded-card border border-primary/30 bg-primary/5 px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-primary/70">
                  MAU
                </p>
                <p className="text-2xl font-bold mt-1 leading-none text-primary">
                  {mau}
                </p>
              </div>
              <div className="rounded-card border border-border bg-card px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Active
                </p>
                <p className="text-2xl font-bold mt-1 leading-none">
                  {mauPct}
                  <span className="text-sm font-normal text-muted-foreground">
                    %
                  </span>
                </p>
              </div>
            </div>

            {/* MAU definition */}
            <p className="text-xs text-muted-foreground leading-relaxed">
              MAU ={" "}
              <span className="font-semibold text-foreground">
                activity-based
              </span>
              : users who changed something in the last 30 days, not users whose
              browser still had a session. Login-based would read {loginMau}.
              {engagement?.capped &&
                " Activity log hit the scan cap, so the funnel undercounts."}
            </p>

            {/* MAU by platform: which client each active user's activity came from */}
            {engagement && (
              <div className="rounded-card border border-border bg-card px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                  By platform
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ["Web", engagement.activeByPlatform.web.size],
                      ["Android", engagement.activeByPlatform.android.size],
                      ["iPhone", engagement.activeByPlatform.ios.size],
                      ["Not recorded", engagement.activeByPlatform.unknown.size],
                    ] as const
                  ).map(([label, n]) => (
                    <div key={label}>
                      <p className="text-lg font-bold leading-none tabular-nums">
                        {n}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed mt-2">
                  Someone on two platforms counts in both. Not recorded is
                  activity from before 28 Dec 2026, when the field was added; it
                  empties as the 30 days move on.
                </p>
              </div>
            )}

            {/* Conversion funnel */}
            <div className="rounded-card border border-border bg-card px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                Funnel
              </p>
              <div className="space-y-2">
                {funnel.map((f) => (
                  <div key={f.label} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="min-w-0 truncate">
                        {f.label}
                        {f.note && (
                          <span className="ml-1.5 text-muted-foreground">
                            ({f.note})
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        <span className="font-semibold">
                          {f.value === null ? "…" : f.value}
                        </span>
                        {f.pct !== null && (
                          <span className="ml-1.5 text-muted-foreground">
                            {f.pct}%
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary/60"
                        style={{ width: `${f.pct ?? 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                The biggest drop between two rows is the only thing on this card
                worth acting on.
              </p>
            </div>

            {/* Progress to 500 MAU */}
            <div className="rounded-card border border-border bg-card px-4 py-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Path to monetization
                </p>
                <p className="text-xs font-mono text-muted-foreground">
                  {mau}{" "}
                  <span className="text-muted-foreground">
                    / {currentTarget} MAU
                  </span>
                </p>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-700"
                  style={{ width: `${targetPct}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {targetPct}% —{" "}
                {currentTarget - mau > 0
                  ? `${currentTarget - mau} more to unlock ${currentLabel}`
                  : "Ready to monetize 🎉"}
              </p>
            </div>

            {/* Where users came from */}
            <div className="rounded-card border border-border bg-card px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                How they found us
              </p>
              <div className="space-y-1.5">
                {sourceDist.map(([src, { total, active }]) => (
                  <div
                    key={src}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="min-w-0 truncate">{src}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {active}
                      </span>{" "}
                      still here / {total}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                Signups alone flatter a channel that churns. Buy more of the one
                whose people are still here.
              </p>
            </div>

            {/* App-version distribution */}
            <div className="rounded-card border border-border bg-card px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                App versions
              </p>
              <div className="flex flex-wrap gap-2">
                {versionDist.map(([v, count]) => (
                  <span
                    key={v}
                    // Unknown = signed up but has not opened the app since it
                    // started recording versions.
                    title={
                      v === "unknown"
                        ? "Has not opened the app since versions were recorded"
                        : undefined
                    }
                    className="text-xs tabular-nums rounded-full bg-muted px-2 py-1"
                  >
                    <span className="font-medium">
                      {v === "unknown" ? "Not seen since tracking" : `v${v}`}
                    </span>
                    <span className="text-muted-foreground"> · {count}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Last signup, time since the acquisition funnel last produced a user */}
            <div className="rounded-card border border-border bg-card px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Last new user
                </p>
                <p className="text-sm font-semibold mt-0.5">
                  {newestSignup
                    ? formatDistanceToNow(newestSignup.when, {
                        addSuffix: true,
                      })
                    : "No tracked signups yet"}
                </p>
              </div>
              {newestSignup && (
                <p className="text-xs text-muted-foreground truncate text-right shrink-0 max-w-[45%]">
                  {newestSignup.user.displayName ??
                    newestSignup.user.email ??
                    "—"}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Growth & Monetization link */}
        <button
          onClick={() => router.push("/admin/projection")}
          className="w-full flex items-center gap-3 rounded-card border border-border bg-card px-4 py-3 text-left hover:bg-muted/40 transition-colors group"
        >
          <div className="flex items-center justify-center size-8 rounded-field bg-warning-soft shrink-0">
            <TrendingUpIcon className="size-4 text-warning-strong" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">Growth & Monetization</p>
            <p className="text-xs text-muted-foreground">
              Milestones · pricing model · revenue projection
            </p>
          </div>
          <ChevronRightIcon className="size-4 text-muted-foreground group-hover:text-muted-foreground transition-colors shrink-0" />
        </button>

        {/* Feedback */}
        <div className="rounded-card border border-border overflow-hidden">
          <button
            onClick={() => {
              setFeedbackOpen((v) => !v);
              if (feedback === null && !loadingFeedback) {
                setLoadingFeedback(true);
                getRecentFeedback(100)
                  .then(setFeedback)
                  .catch(() => setFeedback([]))
                  .finally(() => setLoadingFeedback(false));
              }
            }}
            className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors"
          >
            <div className="flex items-center justify-center size-8 rounded-field bg-primary/10 shrink-0">
              <MessageSquareTextIcon className="size-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Feedback</p>
              <p className="text-xs text-muted-foreground">
                {loadingFeedback
                  ? "Loading…"
                  : feedback === null
                    ? "Tap to load"
                    : `${feedback.length} response${feedback.length === 1 ? "" : "s"}`}
              </p>
            </div>
            {feedbackOpen ? (
              <ChevronUpIcon className="size-4 text-muted-foreground shrink-0" />
            ) : (
              <ChevronDownIcon className="size-4 text-muted-foreground shrink-0" />
            )}
          </button>
          {feedbackOpen && (
            <div className="border-t border-border divide-y divide-border max-h-96 overflow-y-auto">
              {!feedback || feedback.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No feedback yet.
                </p>
              ) : (
                (feedback ?? []).map((f) => {
                  const when = f.createdAt
                    ? typeof f.createdAt === "string"
                      ? new Date(f.createdAt)
                      : (f.createdAt as Timestamp).toDate()
                    : null;
                  return (
                    <div key={f.id} className="px-4 py-3 flex gap-3">
                      <div className="shrink-0 mt-0.5">
                        {f.sentiment === "up" ? (
                          <ThumbsUpIcon className="size-4 text-success" />
                        ) : (
                          <ThumbsDownIcon className="size-4 text-danger" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        {f.message ? (
                          <p className="text-sm whitespace-pre-wrap break-words">
                            {f.message}
                          </p>
                        ) : (
                          <p className="text-sm text-muted-foreground italic">
                            No comment
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground/70 mt-1 truncate">
                          {f.displayName || f.email || f.userId}
                          {when && (
                            <>
                              {" "}
                              · {formatDistanceToNow(when, { addSuffix: true })}
                            </>
                          )}
                          {f.appVersion && (
                            <>
                              {" "}
                              ·{" "}
                              <span title={`v${f.appVersion}`}>
                                v{releaseLabel(f.appVersion)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* User list */}
        <div className="rounded-card border border-border overflow-hidden">
          {/* Toolbar */}
          <div className="flex items-center gap-2 px-3 pt-3 pb-2 border-b border-border bg-muted/20">
            <div className="relative flex-1">
              <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) =>
                  narrowUsers(() => setSearch(e.target.value))
                }
                placeholder="Search users…"
                className="h-8 rounded-full pl-8 text-xs bg-background"
              />
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 pointer-coarse:h-11 text-xs gap-1 text-muted-foreground shrink-0"
              onClick={() => narrowUsers(() => setSortAsc((v) => !v))}
            >
              {sortAsc ? "Oldest" : "Recent"} {sortAsc ? "↑" : "↓"}
            </Button>
          </div>

          {/* Segments. Held back until the activity log lands rather than
              rendered with zeroes, which would read as a finding. pt-3
              matches the toolbar above: without it the chips sat flush
              against that row's bottom border and read as a rendering fault
              rather than as a group. */}
          {segmentOf && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-3 pt-3 pb-3">
              {SEGMENTS.map((seg) => (
                <button
                  key={seg.key}
                  type="button"
                  aria-pressed={segment === seg.key}
                  onClick={() => narrowUsers(() => setSegment(seg.key))}
                  className={cn(
                    "tap-target inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    segment === seg.key
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {seg.label}
                  <span className="tabular-nums opacity-70">
                    {segmentCounts[seg.key]}
                  </span>
                </button>
              ))}
              {engagement?.capped && (
                <p className="w-full pt-1 text-xs text-warning-strong">
                  Activity log hit the scan cap, so anyone whose last
                  transaction fell outside it reads as Never logged.
                </p>
              )}
              {cameBackCount > 0 && (
                <p className="w-full pt-1 text-xs text-info-strong">
                  {cameBackCount} opened the app in the last 30 days without
                  logging anything. Logging in is not an activity, so they do
                  not show as active.
                </p>
              )}
              {stoppedAt && stoppedAt.length > 0 && (
                <div className="w-full space-y-1 pt-2">
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    Where they stopped
                  </p>
                  {stoppedAt.map(([key, n]) => (
                    <div
                      key={key}
                      className="flex items-baseline justify-between gap-3 text-xs"
                    >
                      <span
                        className={
                          key === "__gone"
                            ? "text-muted-foreground/60"
                            : "text-foreground"
                        }
                      >
                        {key === "__gone"
                          ? "Last action older than the scan"
                          : (ACTION_LABEL[key] ?? key)}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {n}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* List */}
          {loading ? (
            <div className="divide-y divide-border">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <div className="relative shrink-0">
                    <Skeleton className="size-9 rounded-full" />
                    <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-background bg-muted" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <Skeleton
                      className={`h-3 ${["w-28", "w-36", "w-24", "w-32"][i]}`}
                    />
                    <Skeleton
                      className={`h-2.5 ${["w-40", "w-48", "w-36", "w-44"][i]}`}
                    />
                    <Skeleton className="h-2 w-16" />
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Skeleton className="size-7 rounded-full" />
                    <Skeleton className="h-7 w-12 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : sortedUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground p-4 text-center">
              No users found.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {sortedUsers.slice(0, visibleUsers).map((u) => {
                const isExpanded = expandedUid === u.uid;
                const acts = userActivities[u.uid];
                const stats = userStats[u.uid];
                const isLoadingActs = loadingActivity === u.uid;
                const active = isActive(u.lastLogin);

                return (
                  <div key={u.uid}>
                    <div className="flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
                      {/* Avatar with active dot */}
                      <div className="relative shrink-0">
                        {(() => {
                          const photo = u.customPhotoURL ?? u.photoURL;
                          return (
                            <div
                              className={`flex items-center justify-center size-9 rounded-full bg-muted overflow-hidden ${photo ? "cursor-pointer hover:opacity-80 transition-opacity" : ""}`}
                              onClick={() => photo && setLightboxUrl(photo)}
                            >
                              {photo ? (
                                <img
                                  src={photo}
                                  alt=""
                                  className="size-9 object-cover"
                                />
                              ) : (
                                <UserIcon className="size-4 text-muted-foreground" />
                              )}
                            </div>
                          );
                        })()}
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-background ${
                            active ? "bg-success" : "bg-muted-foreground/30"
                          }`}
                        />
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold truncate">
                            {u.displayName ?? "—"}
                          </p>
                          {u.uid === user.uid && (
                            <span className="text-xs font-semibold uppercase tracking-wide text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                              You
                            </span>
                          )}
                          {segmentOf && cameBack(u, segmentOf(u.uid)) && (
                            <span className="shrink-0 rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-info-strong">
                              Came back
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {u.email ?? "—"}
                        </p>
                        {(u.lastLogin || u.lastAppVersion) && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {u.lastLogin && formatTimestamp(u.lastLogin)}
                            {u.lastLogin && u.lastAppVersion && " · "}
                            {u.lastAppVersion && (
                              // Same name as What's new; exact build on hover.
                              <span title={`v${u.lastAppVersion}`}>
                                v{releaseLabel(u.lastAppVersion)}
                              </span>
                            )}
                          </p>
                        )}
                        {/* Counters, never content. Says someone has been
                            talking to the assistant, not what about. */}
                        {(() => {
                          const usage = aiUsage[u.uid];
                          const tokens = usage?.tokensMonth ?? 0;
                          if (!usage?.date && tokens === 0) return null;
                          return (
                            <p className="text-xs text-primary mt-0.5">
                              Assistant
                              {usage?.date
                                ? ` · last used ${usage.date}${
                                    usage.count
                                      ? `, ${usage.count} message${usage.count === 1 ? "" : "s"} that day`
                                      : ""
                                  }`
                                : ""}
                              {tokens > 0
                                ? ` · ${tokens.toLocaleString()} tokens this month`
                                : ""}
                            </p>
                          );
                        })()}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 pointer-coarse:h-10 pointer-coarse:w-10 p-0"
                          onClick={() =>
                            toggleExpand(u.uid, u.salaryDay ?? null)
                          }
                        >
                          {isExpanded ? (
                            <ChevronUpIcon className="text-muted-foreground" />
                          ) : (
                            <ChevronDownIcon className="text-muted-foreground" />
                          )}
                        </Button>
                        {u.uid !== user.uid && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 pointer-coarse:h-10 text-xs px-3"
                            onClick={() => handleImpersonate(u.uid)}
                          >
                            View
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Expanded panel */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-2 border-t border-border bg-muted/20 space-y-3">
                        {/* UID */}
                        <p
                          className="text-xs font-mono text-muted-foreground cursor-pointer hover:text-muted-foreground/70 transition-colors break-all"
                          title="Click to copy UID"
                          onClick={() => {
                            navigator.clipboard.writeText(u.uid);
                            toast.success("UID copied");
                          }}
                        >
                          {u.uid}
                        </p>

                        {/* Assistant access. The admin's own access comes
                            from ADMIN_UID, so there is nothing to toggle. */}
                        {u.uid !== ADMIN_UID && (
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-medium">
                                AI assistant
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {!ASSISTANT_ENABLED
                                  ? "Off for everyone. The assistant is switched off app-wide; this grant resumes when it is back."
                                  : u.assistantAccess
                                    ? `On. ${GUEST_DAILY_LIMIT} messages a day.`
                                    : "Off. This account sees the coming-soon page."}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant={
                                u.assistantAccess ? "outline" : "default"
                              }
                              className="h-7 shrink-0 px-3 text-xs pointer-coarse:h-10"
                              disabled={togglingAccess === u.uid}
                              onClick={() => toggleAssistantAccess(u)}
                            >
                              {togglingAccess === u.uid
                                ? "Saving…"
                                : u.assistantAccess
                                  ? "Turn off"
                                  : "Turn on"}
                            </Button>
                          </div>
                        )}

                        {/* Demo seed button */}
                        {u.uid === DEMO_UID && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 pointer-coarse:h-10 text-xs px-3 border-warning/40 text-warning-strong hover:bg-warning-soft dark:border-warning/40 dark:text-warning-strong dark:hover:bg-warning-soft"
                            disabled={seedingDemo}
                            onClick={handleSeedDemo}
                          >
                            {seedingDemo ? "Seeding…" : "Reset demo data"}
                          </Button>
                        )}

                        {/* Where they said they came from. On the profile,
                            not in the stats, so it shows straight away and
                            still shows when the stats fail to load. Nothing
                            else in the panel answers "which channel sent me
                            this person", which is the question a signup with
                            no post behind it raises. */}
                        <div className="flex items-baseline gap-2 text-xs">
                          <span className="uppercase tracking-wide text-muted-foreground font-medium">
                            Found us via
                          </span>
                          <span
                            className={cn(
                              "font-medium",
                              u.referralSource
                                ? "text-foreground"
                                : "text-muted-foreground",
                            )}
                          >
                            {u.referralSource ??
                              (u.referralAsked ? "Skipped" : "Not asked")}
                          </span>
                          {/* The one-shot marker behind `transaction_start`.
                              Visible because when that event fails to appear,
                              the first thing worth knowing is whether the
                              marker was already spent. */}
                          <span className="uppercase tracking-wide text-muted-foreground font-medium">
                            · Add form
                          </span>
                          <span
                            className={cn(
                              "font-medium",
                              u.transactionFormSeen
                                ? "text-foreground"
                                : "text-muted-foreground",
                            )}
                          >
                            {u.transactionFormSeen ? "Seen" : "Not yet"}
                          </span>
                        </div>

                        {/* Stats */}
                        {isLoadingActs ? (
                          <div className="flex gap-6">
                            <div className="space-y-2">
                              <Skeleton className="h-2 w-16" />
                              <Skeleton className="h-5 w-8" />
                            </div>
                            <div className="space-y-2">
                              <Skeleton className="h-2 w-12" />
                              <Skeleton className="h-5 w-5" />
                            </div>
                          </div>
                        ) : (
                          stats && (
                            <div className="space-y-3">
                              <div className="flex flex-wrap gap-x-6 gap-y-3">
                                <div>
                                  <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium whitespace-nowrap">
                                    Transactions
                                  </p>
                                  <p className="text-base font-bold">
                                    {stats.transactions}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium whitespace-nowrap">
                                    Accounts
                                  </p>
                                  <p className="text-base font-bold">
                                    {stats.accounts}
                                  </p>
                                </div>
                                {stats.activeCycles != null && (
                                  <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium whitespace-nowrap">
                                      Active cycles
                                    </p>
                                    <p className="text-base font-bold">
                                      {stats.activeCycles}
                                      <span className="text-xs font-normal text-muted-foreground">
                                        /{stats.totalCycles}
                                      </span>
                                    </p>
                                  </div>
                                )}
                                {/* Volume only. What someone asked their money
                                    assistant is never recorded. */}
                                {(stats.aiMessagesToday > 0 ||
                                  stats.aiTokensMonth > 0) && (
                                  <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium whitespace-nowrap">
                                      AI today
                                    </p>
                                    <p className="text-base font-bold">
                                      {stats.aiMessagesToday}
                                    </p>
                                  </div>
                                )}
                              </div>
                              {(stats.memberSince ||
                                stats.totalCycles != null) && (
                                <p className="text-xs text-muted-foreground">
                                  {stats.memberSince && (
                                    <>
                                      Member since{" "}
                                      {formatDistanceToNow(stats.memberSince, {
                                        addSuffix: true,
                                      })}
                                    </>
                                  )}
                                  {stats.memberSince &&
                                    stats.totalCycles != null &&
                                    stats.totalCycles > 0 &&
                                    " · "}
                                  {stats.totalCycles != null &&
                                    stats.totalCycles > 0 && (
                                      <>
                                        logged{" "}
                                        {Math.round(
                                          (stats.activeCycles! /
                                            stats.totalCycles) *
                                            100,
                                        )}
                                        % of cycles
                                      </>
                                    )}
                                  {stats.aiTokensMonth > 0 && (
                                    <>
                                      {" · "}
                                      {stats.aiTokensMonth.toLocaleString()} AI
                                      tokens this month
                                    </>
                                  )}
                                </p>
                              )}
                            </div>
                          )
                        )}

                        {/* Activity */}
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                            Recent activity
                          </p>
                          {isLoadingActs ? (
                            <div className="space-y-3">
                              {(
                                [
                                  "w-full",
                                  "w-4/5",
                                  "w-3/4",
                                  "w-full",
                                  "w-11/12",
                                ] as const
                              ).map((w, i) => (
                                <div
                                  key={i}
                                  className="flex items-center justify-between gap-4"
                                >
                                  <Skeleton className={`h-2.5 ${w}`} />
                                  <Skeleton className="h-2 w-10 shrink-0" />
                                </div>
                              ))}
                            </div>
                          ) : !acts || acts.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No activity recorded.
                            </p>
                          ) : (
                            <div className="divide-y divide-border/50">
                              {acts.map((a) => (
                                <ActivityRow key={a.id} activity={a} />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {visibleUsers < sortedUsers.length && (
                <button
                  type="button"
                  onClick={() => setVisibleUsers((v) => v + USERS_PAGE)}
                  className="tap-target w-full py-2 text-sm text-muted-foreground link-underline active:bg-muted"
                >
                  Load more ({sortedUsers.length - visibleUsers} more)
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
