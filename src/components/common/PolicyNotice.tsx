"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { XIcon, ShieldCheckIcon } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { PRIVACY_EFFECTIVE, PRIVACY_SUMMARY } from "@/lib/policy";

/**
 * Tells existing users when the privacy policy has changed since the version
 * they agreed to.
 *
 * Signing in agrees to the policy as it stood that day. Nothing after it. A
 * policy that changes later has to reach the people who already agreed to
 * the old one, and "significant changes will be noted in the changelog" is
 * not that: it asks someone to go looking for news they do not know exists.
 *
 * Not a gate and not an Agree button. Forcing a scroll and a tick before the
 * app opens would put back the wall the v0.12 onboarding work took down, and
 * it buys nothing: consent was already given at sign-in, and a tick nobody
 * reads is not understanding. This only says something changed, and offers
 * the door.
 */
export default function PolicyNotice() {
  const {
    userProfile,
    loadingProfile,
    saveUserProfile,
    isViewingPartner,
    isImpersonating,
  } = useApp();
  const { user } = useAuth();
  const router = useRouter();
  const isReadOnly = isViewingPartner || isImpersonating;

  const [open, setOpen] = useState(false);
  const decidedRef = useRef(false);

  useEffect(() => {
    if (decidedRef.current) return;
    if (isReadOnly || !user || loadingProfile) return;

    decidedRef.current = true;

    if (userProfile?.privacySeenAt === PRIVACY_EFFECTIVE) return;

    // Someone who signed up on or after the effective date agreed to this
    // version at sign-in, so telling them it changed would be false. A
    // profile with no createdAt predates signup tracking and is therefore
    // old by definition, which is exactly who this is for.
    const created = userProfile?.createdAt;
    if (created) {
      try {
        const createdStr = created.toDate().toISOString().slice(0, 10);
        if (createdStr >= PRIVACY_EFFECTIVE) return;
      } catch {
        /* unreadable timestamp: treat as an older account and show it */
      }
    }

    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingProfile, isReadOnly, user]);

  if (!open || !user) return null;

  const acknowledge = () => {
    setOpen(false);
    // Not awaited and not surfaced on failure. The worst a lost write costs
    // is seeing this card once more, which is not worth an error toast about
    // a notice the user has already read.
    void saveUserProfile({ privacySeenAt: PRIVACY_EFFECTIVE }).catch(() => {});
  };

  return (
    <div className="relative rounded-card border border-border bg-muted/40 p-4">
      <button
        type="button"
        onClick={acknowledge}
        aria-label="Dismiss"
        className="absolute top-2.5 right-2.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <XIcon className="size-4" />
      </button>

      <div className="flex gap-3 pr-6">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="space-y-2">
          <div>
            <p className="text-sm font-medium">Privacy policy updated</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {PRIVACY_SUMMARY}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              acknowledge();
              router.push("/privacy");
            }}
          >
            Read it
          </Button>
        </div>
      </div>
    </div>
  );
}
