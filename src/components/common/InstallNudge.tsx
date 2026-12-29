"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { SmartphoneIcon, ChevronRightIcon } from "lucide-react";
import { useApp } from "@/contexts/AppContext";

const standalone = {
  subscribe(onChange: () => void) {
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  },
  get() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true
    );
  },
};

/**
 * A quiet, permanent line at the foot of the home screen pointing at the
 * install card in Settings.
 *
 * Not a prompt card and not dismissible. KiraPoket has installed to the home
 * screen for a long time, and Settings has explained how for just as long,
 * but the card sits well down a long page, so a user wrote in asking for "an
 * app" while using one that installs. The fix for undiscoverable is a
 * signpost, not an interruption: at the bottom it is rarely seen, and that is
 * the point, because the person who goes looking will know where it lives.
 *
 * It ends itself when the job is done. Installing flips `display-mode` and
 * the line disappears, with nothing stored and nothing to dismiss.
 */
export default function InstallNudge() {
  const { isViewingPartner, isImpersonating } = useApp();
  const installed = useSyncExternalStore(
    standalone.subscribe,
    standalone.get,
    () => true,
  );

  if (installed || isViewingPartner || isImpersonating) return null;

  return (
    <Link
      href="/settings#install"
      className="tap-target -mx-2 flex items-center gap-2 rounded-field px-2 text-xs text-muted-foreground transition-colors hover:text-foreground active:bg-muted"
    >
      <SmartphoneIcon className="size-3.5 shrink-0" />
      <span className="flex-1">Add KiraPoket to your home screen</span>
      <ChevronRightIcon className="size-3.5 shrink-0" />
    </Link>
  );
}
