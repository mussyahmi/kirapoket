"use client";

import { useEffect, useRef, useState } from "react";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/contexts/AppContext";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * The sources worth telling apart. Threads leads because it is the only
 * channel the app is actually promoted on, and the whole point of asking is
 * to learn which of those posts did the work. "Somewhere else" takes a short
 * free-text answer: the surprising channels are the ones not on this list,
 * and a list that cannot be surprised teaches nothing.
 */
const SOURCES = [
  "Threads",
  "TikTok",
  "Instagram",
  "Facebook",
  "A friend",
  "Somewhere else",
] as const;

const OTHER = "Somewhere else";

// Asked once there is something to have an opinion about. A brand-new user
// halfway through adding their first account does not need a survey, and a
// question asked at that moment is one more reason to close the tab.
const MIN_TRANSACTIONS = 3;

/**
 * A single question on the home dashboard, asked once per user: where did you
 * first hear about KiraPoket. Answer or skip, either way it never returns.
 */
export default function ReferralPulse() {
  const {
    userProfile,
    activeAccounts,
    transactions,
    loadingProfile,
    loadingAccounts,
    loadingTransactions,
    saveUserProfile,
    isViewingPartner,
    isImpersonating,
  } = useApp();
  const { user } = useAuth();
  const isReadOnly = isViewingPartner || isImpersonating;

  const [open, setOpen] = useState(false);
  const [other, setOther] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decidedRef = useRef(false);

  // Decided once per session, after the data has settled, so the card cannot
  // appear and vanish as profile and transactions arrive at different times.
  useEffect(() => {
    if (decidedRef.current) return;
    if (isReadOnly || !user) return;
    if (loadingProfile || loadingAccounts || loadingTransactions) return;

    decidedRef.current = true;

    if (userProfile?.referralAsked) return;
    if (activeAccounts.length === 0) return;
    if (transactions.length < MIN_TRANSACTIONS) return;

    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingProfile, loadingAccounts, loadingTransactions, isReadOnly, user]);

  if (!open || !user) return null;

  const save = async (source: string) => {
    setBusy(true);
    try {
      await saveUserProfile({ referralSource: source, referralAsked: true });
      toast.success("Thank you, that genuinely helps.");
      setOpen(false);
    } catch {
      toast.error("Couldn't save that. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // A skip is recorded, not ignored. Asking a second time after someone has
  // declined is how a one-question card turns into nagging.
  const skip = async () => {
    setOpen(false);
    try {
      await saveUserProfile({ referralAsked: true });
    } catch {
      /* a lost skip only costs one more ask, no need to interrupt anyone */
    }
  };

  return (
    <div className="relative rounded-card border border-primary/25 bg-gradient-to-br from-primary/[0.06] to-primary/[0.02] p-4">
      <button
        type="button"
        onClick={skip}
        aria-label="Dismiss"
        className="absolute top-2.5 right-2.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <XIcon className="size-4" />
      </button>

      <div className="pr-6">
        <p className="text-sm font-medium">
          Where did you first hear about KiraPoket?
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          One tap. It tells me where to spend my time.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {SOURCES.map((s) => (
            <Button
              key={s}
              type="button"
              variant={asking === s ? "default" : "outline"}
              size="sm"
              disabled={busy}
              onClick={() => (s === OTHER ? setAsking(OTHER) : save(s))}
            >
              {s}
            </Button>
          ))}
        </div>

        {asking === OTHER && (
          <div className="mt-3 flex gap-2">
            <Input
              autoFocus
              value={other}
              onChange={(e) => setOther(e.target.value)}
              placeholder="Where was it?"
              aria-label="Where you heard about KiraPoket"
              maxLength={60}
              onKeyDown={(e) => {
                if (e.key === "Enter" && other.trim()) save(other.trim());
              }}
            />
            <Button
              type="button"
              size="sm"
              disabled={busy || !other.trim()}
              onClick={() => save(other.trim())}
            >
              Send
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
