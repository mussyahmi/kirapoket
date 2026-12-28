/**
 * The admin funnel, computed from activity-log rows. Pure, so `npm test`
 * covers it; `getEngagementStats` in firestore.ts reads the rows.
 *
 * Activity means the user did something that changed their data; a login is
 * not activity. See the long note on `getEngagementStats` for why.
 */

import type { ActivityType } from "./types";

/** Which client wrote an activity. Entries from before the field existed (28 Dec 2026) have none. */
export const PLATFORMS = ["web", "android", "ios"] as const;
export type Platform = (typeof PLATFORMS)[number];

export type EngagementRow = {
  userId: string;
  type: ActivityType;
  platform?: string;
  /** Milliseconds since the epoch; null when the timestamp is unreadable. */
  ms: number | null;
};

export type EngagementStats = {
  everLogged: Set<string>;
  active: Set<string>;
  lastAction: Record<string, ActivityType>;
  /**
   * Active users by the client they used. Someone on two clients is in both,
   * so these can add up to more than `active`. `unknown` holds activity
   * written before the field existed; it shrinks to nothing as the window
   * moves past the release.
   */
  activeByPlatform: Record<Platform | "unknown", Set<string>>;
  scanned: number;
  capped: boolean;
};

function platformOf(p: string | undefined): Platform | "unknown" {
  return (PLATFORMS as readonly string[]).includes(p ?? "")
    ? (p as Platform)
    : "unknown";
}

/** `rows` newest first, as the log is read. */
export function summariseEngagement(
  rows: EngagementRow[],
  cutoff: number,
  max = Infinity,
): EngagementStats {
  const everLogged = new Set<string>();
  const active = new Set<string>();
  const lastAction: Record<string, ActivityType> = {};
  const activeByPlatform: EngagementStats["activeByPlatform"] = {
    web: new Set(),
    android: new Set(),
    ios: new Set(),
    unknown: new Set(),
  };
  for (const r of rows) {
    if (!r.userId) continue;
    lastAction[r.userId] ??= r.type;
    if (r.type === "transaction_add") everLogged.add(r.userId);
    if (r.ms === null || r.ms < cutoff) continue;
    active.add(r.userId);
    activeByPlatform[platformOf(r.platform)].add(r.userId);
  }
  return {
    everLogged,
    active,
    lastAction,
    activeByPlatform,
    scanned: rows.length,
    capped: rows.length >= max,
  };
}
