"use client";

import { useSyncExternalStore } from "react";
import { CloudOffIcon } from "lucide-react";
import { quotaStore } from "@/lib/quota";

/**
 * Shown across the top of the app when reads are refused for the rest of the
 * day. Says the two things that actually matter to someone looking at a blank
 * screen where their money used to be: nothing is gone, and when it is back.
 *
 * It does not explain the cause, and it names no hour. The error cannot say
 * whether this is a burst limit clearing in seconds or the day's allowance
 * gone until midnight, and a promise that turns out wrong costs more trust
 * than the blank screen did.
 */
export function QuotaNotice() {
  const out = useSyncExternalStore(
    quotaStore.subscribe,
    quotaStore.get,
    () => false,
  );
  if (!out) return null;

  return (
    <div
      role="status"
      className="border-b border-warning/40 bg-warning-soft px-4 py-3"
    >
      <div className="mx-auto flex max-w-content items-start gap-3">
        <CloudOffIcon className="mt-0.5 size-4 shrink-0 text-warning-strong" />
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-warning-strong">
            KiraPoket can&apos;t load your data right now
          </p>
          <p className="text-xs leading-relaxed text-warning-strong/90">
            Nothing is lost. Every transaction, account and budget is still
            saved. Give it a moment and pull down to refresh. If anything you
            add now does not appear, add it again once this clears.
          </p>
        </div>
      </div>
    </div>
  );
}
